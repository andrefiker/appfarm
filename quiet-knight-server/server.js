import {CAPABILITIES,guestName} from './capabilities.js';
import {visibleSeries,carrySeries} from './series-score.js';
import {consentTransition,ConsentError} from './consent.js';
import {AmateurError,amateurView,amateurTransition} from './amateur.js';
import {TeachingError,teachingState,teachingTransition} from './teaching.js';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID, randomInt } from 'node:crypto';
import { Chess } from 'chess.js';
import { createClient } from 'redis';
import { WebSocketServer } from 'ws';
import { StockfishService, EngineError } from './stockfish.js';
import {IdentityStore,IdentityError,publicPlayer,terminal} from './identity.js';
import {AccountDeletionService} from './account-deletion.js';
import {ownsRoomSeat,requireAuthenticated} from './access-control.js';
import {PushService,PushError,movePushPlan,nudgePlan} from './push-notifications.js';
import {frontendPath} from './frontend-delivery.js';
import {resetClock,deadline,flagClock,moveClock,stopClock,timed} from './clock.js';

const PORT = Number(process.env.PORT || 3000);
const FRONTEND_ORIGIN = new URL(process.env.FRONTEND_ORIGIN || 'https://quiet-knight-server-production.up.railway.app').origin;
const RAILWAY_FRONTEND_ORIGIN = 'https://quiet-knight-server-production.up.railway.app';
const PUBLIC_DIR = fileURLToPath(new URL('./public/', import.meta.url));
const BUILD = 'qk-server-2026-10-23-studio-v1';
const log = (event, fields = {}) => console.log(JSON.stringify({event,...fields}));
const identities=new IdentityStore();
await identities.checkSchema().then(async()=>log('identity.storage',{...(await identities.health()),mode:'check'})).catch(()=>log('identity.unavailable',{mode:'check'}));
const pushes=new PushService({pool:identities.ready?identities.pool:null,logger:log});
log('push.storage',pushes.status());
const computer = new StockfishService();
await computer.probe().then(() => log('computer.ready', computer.status())).catch(() => log('computer.unavailable'));
const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
const ROOM_TTL = 60 * 60 * 24 * 7;
const keyPrefix=process.env.NODE_ENV==='test'&&/^qk_verify_[a-f0-9]+$/.test(process.env.QK_TEST_SCHEMA||'')?`qk:verify:${process.env.QK_TEST_SCHEMA}:`:'qk:';
const clockIndex=keyPrefix+'clock-deadlines',updatesChannel=keyPrefix+'updates';
const redis = createClient({ url: REDIS_URL });
redis.on('error', () => console.error('[redis] connection error'));
await redis.connect();

const sockets = new Map();
const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const roomKey = code => `${keyPrefix}room:${code}`;
const normalizeCode = value => String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
const makeCode = () => Array.from({ length: 6 }, () => chars[randomInt(chars.length)]).join('');
const hash = value => createHash('sha256').update(value||'').digest('hex');
const seatFromJoin = joinKey => hash(`qk-seat:${joinKey}`);
const digestJoin = joinKey => hash(joinKey);

function publicRoom(room) {
  const last = room.moves.length ? room.moves[room.moves.length - 1] : null;
  return {
    code: room.code, account_deleted: room.account_deleted === true,
    kind: room.kind||"live", variant:"standard", white_nickname:room.white_nickname||"", black_nickname:room.black_nickname||"",
    teaching_revision:teachingState(room).rev,
    amateur:amateurView(room),
    rematch_proposal:room.rematch_proposal||null,proposal:room.proposal||null, reaction:room.reaction||null,
    fen: room.fen,
    turn: room.turn,
    status: room.status,
    ...(timed(room)?{time_control:room.time_control,white_time_ms:room.white_time_ms,black_time_ms:room.black_time_ms,clock_running_color:room.clock_running_color,turn_started_at:room.turn_started_at,flagged_color:room.flagged_color,clock_paused:room.clock_paused===true,pause_request:room.pause_request||null,pause_id:room.pause_id||null,pause_started_at:room.pause_started_at||null}:{}),
    server_now:Date.now(),
    winner: room.winner,
    version: room.version,
    created_at: room.created_at,
    game_number: room.game_number||1,
    series_score:visibleSeries(room),
    white_player:room.white_player||null,
    black_player:room.black_player||null,
    points_policy:room.points_policy||{eligible:false,remaining:0,reason:'Guests play casually'},
    score_event:room.score_event||null,
    white_joined: Boolean(room.white_token),
    black_joined: Boolean(room.black_token),
    moves: room.moves.map(move => move.san),
    last_move: last ? { from: last.from, to: last.to, san: last.san } : null,
  };
}

async function rawRoom(code) {
  const normalized = normalizeCode(code);
  if (normalized.length !== 6) return null;
  const raw = await redis.get(roomKey(normalized));
  return raw ? JSON.parse(raw) : null;
}

async function expireRoom(room, now=Date.now()) {
  for(let attempt=0;room&&attempt<3;attempt++) {
    const next=structuredClone(room);
    if(!flagClock(next,now))return room;
    next.version++;
    try {await saveRoom(next);log('clock.flag',{room:next.code,game_number:next.game_number,winner:next.winner});return await settleRoom(next);}
    catch(error) {if(error.code!=='QK_CONFLICT')throw error;room=await rawRoom(room.code);}
  }
  return room;
}
async function loadRoom(code) {return await expireRoom(await rawRoom(code));}

async function saveRoom(room) {
  const saved = await redis.eval(`local current = redis.call('GET',KEYS[1]); if ARGV[1] == '0' then if current then return 0 end else if not current or cjson.decode(current).version ~= tonumber(ARGV[1]) then return 0 end end; local candidate=cjson.decode(ARGV[2]); for _,side in ipairs({'white_player','black_player'}) do local p=candidate[side]; if type(p)=='table' and p.id and redis.call('EXISTS',ARGV[7]..'deleted-player:'..p.id)==1 then return -1 end end; redis.call('SET',KEYS[1],ARGV[2]); if candidate.status=='waiting' and #candidate.moves==0 then redis.call('EXPIRE',KEYS[1],ARGV[3]) end; if ARGV[5] == '' then redis.call('ZREM',KEYS[2],ARGV[6]) else redis.call('ZADD',KEYS[2],ARGV[5],ARGV[6]) end; redis.call('PUBLISH',KEYS[3],ARGV[4]); return 1`, { keys:[roomKey(room.code),clockIndex,updatesChannel], arguments:[String(room.version-1),JSON.stringify(room),String(ROOM_TTL),JSON.stringify(publicRoom(room)),deadline(room)===null?'':String(deadline(room)),room.code,keyPrefix] });
  if (saved === -1) { const error = new Error('This game is closed because a player deleted an account'); error.code = 'QK_ACCOUNT_DELETED'; throw error; }
  if (!saved) { const error = new Error('Room changed; retry from the current position'); error.code = 'QK_CONFLICT'; throw error; }
  log('room.saved',{room:room.code,version:room.version,status:room.status});
}

async function settleRoom(room){
 if(!terminal(room)||room.score_event||!identities.ready)return room;
 try{
  const result=await identities.record(room);
  const next={...room,version:room.version+1,score_event:{id:result.id,game_number:result.game_number,result:result.result,scored:result.scored,reason:result.score_reason,white_points:result.white_points,black_points:result.black_points}};
  if(room.white_player)next.white_player=publicPlayer(await identities.profile(room.white_player.id));
  if(room.black_player)next.black_player=publicPlayer(await identities.profile(room.black_player.id));
  await saveRoom(next);return next;
 }catch(error){if(error.code==='QK_CONFLICT')return await loadRoom(room.code)||room;log('score.pending',{room:room.code,game_number:room.game_number||1});return room;}
}

function gameFromMoves(moves) {
  const game = new Chess();
  for (const move of moves) game.move({ from: move.from, to: move.to, promotion: move.promotion });
  return game;
}

function deriveStatus(game) {
  if (game.isCheckmate()) return { status: 'checkmate', winner: game.turn() === 'w' ? 'b' : 'w' };
  if (game.isDraw() || game.isStalemate() || game.isInsufficientMaterial() || game.isThreefoldRepetition()) return { status: 'draw', winner: null };
  return { status: 'active', winner: null };
}

function broadcast(code, payload) {
  log('room.broadcast',{room:code,version:payload.version});
  const set = sockets.get(code);
  if (!set) return;
  const message = JSON.stringify({ type: 'room.update', room: payload });
  for (const ws of [...set]) {
    if (ws.readyState === 1) {
      try { ws.send(message); } catch {}
    } else set.delete(ws);
  }
  if (!set.size) sockets.delete(code);
  void loadRoom(code).then(room=>{if(room)void resolveSeats(room);}).catch(()=>{});
}

function roleFor(room,digest,playerId){const role=digest&&digest===hash(room.white_token)?'white':digest&&room.black_token&&digest===hash(room.black_token)?'black':'spectator';const owner=role==='white'?room.white_player?.id:role==='black'?room.black_player?.id:null;return owner&&owner!==playerId?'spectator':role;}
function tablePresence(code){const set=sockets.get(code)||[];return{spectators:[...set].filter(ws=>ws.readyState===1&&ws.seatRole==='spectator').length,white:[...set].some(ws=>ws.readyState===1&&ws.seatRole==='white'),black:[...set].some(ws=>ws.readyState===1&&ws.seatRole==='black')};}
function publishPresence(code){const presence=tablePresence(code);const data=JSON.stringify({type:'presence.update',...presence});for(const ws of sockets.get(code)||[])if(ws.readyState===1)ws.send(data);}
async function resolveSeats(room){for(const ws of sockets.get(room.code)||[]){if(ws.readyState!==1||!ws.seatDigest)continue;try{ws.playerId=(await ws.reauthenticate?.())?.id||null;}catch{ws.playerId=null;}if(ws.readyState!==1)continue;ws.seatRole=roleFor(room,ws.seatDigest,ws.playerId);ws.send(JSON.stringify({type:'seat.role',role:ws.seatRole,game_number:room.game_number||1,room_version:room.version}));}publishPresence(room.code);}
function sendToRole(code,role,payload){let delivered=0;const message=JSON.stringify(payload);for(const ws of sockets.get(code)||[])if(ws.readyState===1&&ws.seatRole===role)try{ws.send(message);delivered++;}catch{}return delivered;}

async function rateLimitNudge(room,seatToken){
  const key=`${keyPrefix}nudge:${room.code}:${room.game_number||1}:${hash(seatToken).slice(0,24)}`;
  return Number(await redis.eval(`if redis.call('EXISTS',KEYS[1]..':cooldown')==1 then return -1 end; local count=redis.call('INCR',KEYS[1]..':window'); if count==1 then redis.call('EXPIRE',KEYS[1]..':window',1800) end; if count>3 then return -2 end; redis.call('SET',KEYS[1]..':cooldown','1','EX',120); return count`,{keys:[key],arguments:[]}));
}

const subscriber = redis.duplicate();
subscriber.on('error', () => console.error('[redis] subscription connection error'));
await subscriber.connect();
await subscriber.subscribe(updatesChannel, message => { try { const view=JSON.parse(message); broadcast(view.code,view); } catch {} });

async function disconnectDeletedPlayer(playerId) {
  for (const clients of sockets.values()) for (const ws of clients) {
    if (ws.playerId !== playerId) continue;
    ws.playerId = null; ws.seatDigest = null; ws.seatRole = 'spectator';
    if (ws.readyState === 1) ws.close(1008, 'Account deletion requested');
  }
}
await subscriber.subscribe(keyPrefix+'account-disabled', playerId => { void disconnectDeletedPlayer(playerId); });
const accountDeletion = new AccountDeletionService({identities,redis,keyPrefix,saveRoom,onDisabled:disconnectDeletedPlayer,logger:log});


function corsHeaders(origin) {
  const allowed = origin === FRONTEND_ORIGIN || origin === RAILWAY_FRONTEND_ORIGIN || origin === 'http://localhost:5173' || origin === 'http://127.0.0.1:5173';
  return {
    'Access-Control-Allow-Origin': allowed ? origin : FRONTEND_ORIGIN,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
  };
}

function send(res, status, data, origin) {
  log('http.response',{status,room:data?.room?.code,role:data?.role,version:data?.room?.version});
  res.writeHead(status, { ...corsHeaders(origin), 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}
function identityCookie(req){const raw=req.headers.cookie||'';const value=raw.split(';').map(x=>x.trim()).find(x=>x.startsWith('qk_session='))?.slice('qk_session='.length)||'';try{return decodeURIComponent(value);}catch{return '';}}
function sessionCookie(token){return `qk_session=${encodeURIComponent(token)}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax`;}
function clearSessionCookie(){return 'qk_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax';}
function sendSession(res,status,data,origin,token){res.writeHead(status,{...corsHeaders(origin),'Content-Type':'application/json; charset=utf-8','Set-Cookie':sessionCookie(token)});res.end(JSON.stringify(data));}
function sendLoggedOut(res,status,data,origin){res.writeHead(status,{...corsHeaders(origin),'Content-Type':'application/json; charset=utf-8','Set-Cookie':clearSessionCookie()});res.end(JSON.stringify(data));}
async function authenticated(req,{registered=true}={}){return requireAuthenticated(identities,req,identityCookie(req),{registered});}
async function optionalPlayer(req){return identities.authenticate(req.headers.authorization,identityCookie(req));}

async function bodyJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 64 * 1024) throw new Error('payload_too_large');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function createRoom(player=null,input={}) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const code = makeCode();
    if (await redis.exists(roomKey(code))) continue;
    const game = new Chess();
    const room = { code, white_token: randomUUID(), black_token: null, white_join_digest:null, black_join_digest: null, white_player:publicPlayer(player),black_player:null,game_number:1, moves: [], fen: game.fen(), turn: 'w', status: 'waiting', winner: null, version: 1, created_at: Date.now() };
    if(input.side==='black'){room.black_token=room.white_token;room.white_token=null;room.black_player=room.white_player;room.white_player=null;}
    room.kind=input.kind==='correspondence'?'correspondence':'live';
    room.white_nickname=input.side==='black'?'':guestName(input.nickname);room.black_nickname=input.side==='black'?guestName(input.nickname):'';
    resetClock(room);
    try { await saveRoom(room); return room; } catch(error) { if(error.code !== 'QK_CONFLICT') throw error; }
  }
  throw new Error('room_create_failed');
}

async function handleApi(req, res, url) {
  const origin = req.headers.origin || '';
  if (req.method === 'OPTIONS') return send(res, 204, {}, origin);
  if(req.method==='GET'&&url.pathname==='/capabilities')return send(res,200,CAPABILITIES,origin);
  if (req.method === 'GET' && url.pathname === '/health') { const identity=await identities.health(); const healthy=redis.isReady&&subscriber.isReady&&identity.available&&identity.migration>=5; return send(res,healthy?200:503,{ok:healthy,service:'quiet-knight-live',build:BUILD,commit:process.env.RAILWAY_GIT_COMMIT_SHA||null,identity,clock:'untimed'},origin); }
  if (req.method === 'GET' && url.pathname === '/computer/health') return send(res, computer.ready ? 200 : 503, computer.status(), origin);
  if(req.method==='GET'&&url.pathname==='/push/public-key')return send(res,pushes.available?200:503,{supported:pushes.available,public_key:pushes.available?pushes.publicKey:null},origin);
  if(req.method==='POST'&&(url.pathname==='/push/subscribe'||url.pathname==='/push/unsubscribe')){
    const player=await optionalPlayer(req);const input=await bodyJson(req);const code=normalizeCode(input.room_code);const room=await loadRoom(code);
    if(!room)return send(res,404,{error:'Room not found'},origin);
    if(room.account_deleted)return send(res,410,{error:'This game is closed because a player deleted an account'},origin);
    const token=typeof input.seat_token==='string'?input.seat_token:'';
    const color=token&&token===room.white_token?'w':token&&token===room.black_token?'b':null;
    if(!color||!ownsRoomSeat(room,token,player?.id))return send(res,403,{error:'This Knight ID does not own that seat'},origin);
    try{return send(res,200,url.pathname.endsWith('/subscribe')?await pushes.subscribe(room,input.seat_token,input.subscription):await pushes.unsubscribe(room,input.seat_token,input.endpoint),origin);}catch(error){if(error instanceof PushError)return send(res,error.status,{error:error.message},origin);throw error;}
  }
  if(req.method==='GET'&&url.pathname==='/players/health')return send(res,200,await identities.health(),origin);
  if(req.method==='POST'&&['/players/register','/players/login','/players/recover','/players/claim'].includes(url.pathname)){
    const forwarded=String(req.headers['x-forwarded-for']||'').split(',').map(value=>value.trim()).filter(Boolean);
    const address=forwarded.at(-1)||req.socket.remoteAddress||'unknown';
    const kind=url.pathname.split('/').at(-1),key=keyPrefix+`identity:${kind}:`+hash(address),count=await redis.incr(key);if(count===1)await redis.expire(key,3600);
    if(count>(kind==='login'||kind==='recover'?15:6))return send(res,429,{error:'Please wait before trying again'},origin);
    const input=await bodyJson(req);let result;
    if(kind==='register')result=await identities.register(input.handle,input.password);
    else if(kind==='login')result=await identities.login(input.handle,input.password);
    else if(kind==='recover')result=await identities.recover(input.handle,input.recovery_code,input.password);
    else result=await identities.claim(req.headers.authorization,identityCookie(req),input.password);
    const{session,...publicResult}=result;return sendSession(res,kind==='register'?201:200,publicResult,origin,session);
  }
  if(req.method==='POST'&&['/players/me/delete','/players/deletion-status'].includes(url.pathname)){
    const permittedOrigins=[FRONTEND_ORIGIN,RAILWAY_FRONTEND_ORIGIN,'http://localhost:5173','http://127.0.0.1:5173'];
    if(!permittedOrigins.includes(origin)||!String(req.headers['content-type']||'').toLowerCase().startsWith('application/json'))
      return send(res,403,{error:'Use the Quiet Knight account page to request deletion'},origin);
    const forwarded=String(req.headers['x-forwarded-for']||'').split(',').map(value=>value.trim()).filter(Boolean);
    const address=forwarded.at(-1)||req.socket.remoteAddress||'unknown';
    const kind=url.pathname.endsWith('/delete')?'delete':'deletion-status';
    const key=keyPrefix+'identity:'+kind+':'+hash(address),count=await redis.incr(key);
    if(count===1)await redis.expire(key,3600);
    if(count>(kind==='delete'?10:120))return send(res,429,{error:'Please wait before trying again'},origin);
    const input=await bodyJson(req);
    if(kind==='deletion-status')return send(res,200,await accountDeletion.status(input.receipt),origin);
    const player=await authenticated(req);
    const result=await accountDeletion.request(player.id,input);
    sendLoggedOut(res,202,result,origin);
    void accountDeletion.processPending();
    return;
  }
  if(req.method==='POST'&&url.pathname==='/players/logout'){await identities.logout(identityCookie(req));return sendLoggedOut(res,200,{ok:true},origin);}
  if(req.method==='GET'&&url.pathname==='/players/me'){
    const player=await identities.authenticate(req.headers.authorization,identityCookie(req));if(!player)return send(res,401,{error:'An authenticated Quiet Knight account is required'},origin);
    return send(res,200,{player,games:await identities.recent(player.id),computer_games:player.registered?await identities.recentComputer(player.id):[]},origin);
  }
  if(req.method==='POST'&&url.pathname==='/players/me/computer-games'){const player=await authenticated(req);const input=await bodyJson(req);const game=await identities.recordComputer(player.id,input.client_game_id,input.moves,input.human_color,input.level);return send(res,201,{game},origin);}
  const pairMatch=url.pathname.match(/^\/players\/([a-f0-9-]{36})\/head-to-head\/([a-f0-9-]{36})$/);
  if(req.method==='GET'&&pairMatch){const player=await authenticated(req);if(![pairMatch[1],pairMatch[2]].includes(player.id))return send(res,403,{error:'You cannot view another account’s records'},origin);return send(res,200,await identities.headToHead(pairMatch[1],pairMatch[2]),origin);}
  if (req.method === 'POST' && url.pathname === '/computer/move') {
    const controller = new AbortController();
    const closed = () => { if (!res.writableEnded) controller.abort(); };
    res.once('close', closed);
    try {
      let input;
      try { input = await bodyJson(req); } catch { return send(res, 400, { error: 'Invalid computer request' }, origin); }
      const result = await computer.move(input, controller.signal);
      if (res.destroyed) return;
      log('computer.move', { engine: result.engine, app_level: result.level, skill: result.skill, elapsed_ms: result.elapsed_ms });
      return send(res, 200, result, origin);
    } catch (error) {
      if (res.destroyed) return;
      const status = error instanceof EngineError ? error.status : 503;
      if (status === 429) res.setHeader('Retry-After', '1');
      return send(res, status, { error: error instanceof EngineError ? error.message : 'Stockfish unavailable' }, origin);
    } finally { res.off('close', closed); }
  }
  if (req.method === 'POST' && url.pathname === '/rooms') {
    const player=await optionalPlayer(req);
    const forwarded=String(req.headers['x-forwarded-for']||'').split(',').map(x=>x.trim()).filter(Boolean);
    const peer=forwarded.at(-1)||req.socket.remoteAddress||'unknown';
    const throttle=keyPrefix+'room-create:'+hash(peer),count=await redis.incr(throttle);if(count===1)await redis.expire(throttle,3600);
    if(count>120)return send(res,429,{error:'Please wait before creating more rooms'},origin);
    const input=await bodyJson(req);
    if(input.variant&&input.variant!=='standard')return send(res,400,{error:'Online variant unsupported; use local Chess960'},origin);
    const room = await createRoom(player,input);
    return send(res, 200, { room: publicRoom(room), seat_token: input.side==='black'?room.black_token:room.white_token, role: input.side==='black'?'black':'white' }, origin);
  }
  const match = url.pathname.match(/^\/rooms\/([A-Z0-9]{6})(?:\/(join|move|resign|rematch|nudge|pause|consent|reaction|teaching|amateur))?$/i);
  if (!match) return send(res, 404, { error: 'Not found' }, origin);
  const code = normalizeCode(match[1]);
  const action = match[2] || '';
  let room = await loadRoom(code);
  if (!room) return send(res, 404, { error: 'Room not found' }, origin);
  if (room.account_deleted && req.method !== 'GET') return send(res,410,{error:'This game is closed because a player deleted an account'},origin);
  if (req.method === 'GET' && !action) {return send(res, 200, { room: publicRoom(await settleRoom(room)) }, origin);}
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' }, origin);
  const input = await bodyJson(req);
  room=await expireRoom(room);
  if(!room)return send(res,404,{error:'Room not found'},origin);

  if (action === 'join') {
    const joiningPlayer=await optionalPlayer(req);
    const seatToken = typeof input.seat_token === 'string' ? input.seat_token : '';
    const joinKey = typeof input.join_key === 'string' && /^[a-f0-9]{48}$/.test(input.join_key) ? input.join_key : '';
    const joinDigest = joinKey ? digestJoin(joinKey) : null;
    if(joinDigest&&room.white_join_digest===joinDigest)return ownsRoomSeat(room,room.white_token,joiningPlayer?.id)?send(res,200,{room:publicRoom(room),seat_token:room.white_token,role:'white'},origin):send(res,403,{error:'This Knight ID does not own that seat'},origin);
    if (seatToken && seatToken === room.white_token) return ownsRoomSeat(room,seatToken,joiningPlayer?.id)?send(res, 200, { room: publicRoom(room), seat_token: room.white_token, role: 'white' }, origin):send(res,403,{error:'This Knight ID does not own that seat'},origin);
    if (seatToken && room.black_token && seatToken === room.black_token) return ownsRoomSeat(room,seatToken,joiningPlayer?.id)?send(res, 200, { room: publicRoom(room), seat_token: room.black_token, role: 'black' }, origin):send(res,403,{error:'This Knight ID does not own that seat'},origin);
    if (joinDigest && room.black_token && room.black_join_digest === joinDigest) return ownsRoomSeat(room,room.black_token,joiningPlayer?.id)?send(res,200,{room:publicRoom(room),seat_token:room.black_token,role:'black'},origin):send(res,403,{error:'This Knight ID does not own that seat'},origin);
    if (!room.black_token || !room.white_token) {
      const side=!room.white_token?'white':'black';
      room[side+'_token']=joinKey?seatFromJoin(joinKey):randomUUID();room[side+'_join_digest']=joinDigest;
      room[side+'_player']=publicPlayer(joiningPlayer);room[side+'_nickname']=guestName(input.nickname);
      room.started_at=Date.now();room.points_policy=await identities.pairStatus(room.white_player,room.black_player);room.status='active';
      if(timed(room)){room.clock_running_color='w';room.turn_started_at=Date.now();}
      room.version++;await saveRoom(room);
      return send(res,200,{room:publicRoom(room),seat_token:room[side+'_token'],role:side},origin);
    }
    return send(res, 200, { room: publicRoom(room), seat_token: null, role: 'spectator' }, origin);
  }

  const player=await optionalPlayer(req);

  const seatToken = typeof input.seat_token === 'string' ? input.seat_token : '';
  const color = seatToken === room.white_token ? 'w' : seatToken && seatToken === room.black_token ? 'b' : null;
  if (!color) return send(res, 403, { error: 'You do not own a seat in this game' }, origin);
  if (!ownsRoomSeat(room,seatToken,player?.id)) return send(res,403,{error:'This Knight ID does not own that seat'},origin);

  if(action==='amateur'){
    if(amateurTransition(room,color,input)){room.version++;await saveRoom(room);}
    return send(res,200,{room:publicRoom(room)},origin);
  }
  if(action==='teaching'){
    const next=teachingTransition(room,color,input);
    if(next.changed){room.version++;await saveRoom(room);return send(res,200,{room:publicRoom(room)},origin);}
    if(next.fen){
      const allowed=await redis.set(keyPrefix+'teaching-tip:'+code+':'+hash(seatToken),'1',{NX:true,EX:2});
      if(!allowed)return send(res,429,{error:'Please wait a moment before asking for another tip'},origin);
      const latest=await rawRoom(code);
      if(!latest||latest.version!==room.version)return send(res,409,{error:'The position or teaching consent changed'},origin);
    }
    return send(res,200,{teaching:next.view,fen:next.fen,position_version:next.position_version},origin);
  }
  if(action==='consent'){
    const now=Date.now();if(deadline(room)!==null&&now>=deadline(room)){room=await expireRoom(room,now);return send(res,409,{error:'Time expired',room:publicRoom(room)},origin);}
    consentTransition(room,color,input);room.version++;await saveRoom(room);room=await settleRoom(room);
    return send(res,200,{room:publicRoom(room)},origin);
  }
  if(action==='reaction'){
    if(!['hello','well-played','thanks','fox','owl','tortoise'].includes(input.kind)||input.game_number!==(room.game_number||1))return send(res,400,{error:'Invalid reaction'},origin);
    const allowed=await redis.set(keyPrefix+'reaction:'+code+':'+hash(seatToken),'1',{NX:true,EX:10});
    if(!allowed)return send(res,429,{error:'Give the table a quiet moment'},origin);
    room.reaction={id:randomUUID(),kind:input.kind,by:color,at:Date.now()};room.version++;await saveRoom(room);return send(res,200,{room:publicRoom(room)},origin);
  }
  if(action==='move'&&input.request_id){
    if(typeof input.request_id!=='string'||!/^[-a-f0-9]{36}$/.test(input.request_id))return send(res,400,{error:'Invalid request ID'},origin);
    const old=room.move_requests?.find(r=>r.id===input.request_id);
    if(old){if(old.color!==color||old.game!==(room.game_number||1)||old.move!==input.from+input.to+(input.promotion||'q'))return send(res,409,{error:'Request ID already used'},origin);
      return send(res,200,{room:publicRoom(room),duplicate:true},origin);}
  }
  if (action === 'pause') {
    const now=Date.now();
    room=await expireRoom(room,now);
    if(room.status!=='active'||!timed(room)||!room.black_token)return send(res,409,{error:'Only an active timed game can be paused',room:publicRoom(room)},origin);
    if(input.game_number!==(room.game_number||1)||input.expected_version!==room.version)return send(res,409,{error:'The table changed. Please try again.',room:publicRoom(room)},origin);
    const choice=input.action;
    if(choice==='request'){
      if(room.clock_paused||room.pause_request)return send(res,409,{error:'A pause is already active or requested',room:publicRoom(room)},origin);
      room.pause_request={id:randomUUID(),by:color,at:now};
    }else if(choice==='resume'){
      if(!room.clock_paused||input.pause_id!==room.pause_id)return send(res,409,{error:'That pause is no longer active',room:publicRoom(room)},origin);
      room.clock_paused=false;room.pause_id=null;room.pause_started_at=null;room.pause_request=null;
      room.clock_running_color=room.turn;room.turn_started_at=now;
    }else if(['accept','decline','cancel'].includes(choice)){
      const pending=room.pause_request;
      if(!pending||input.request_id!==pending.id)return send(res,409,{error:'That pause request is no longer pending',room:publicRoom(room)},origin);
      if((choice==='cancel')!==(pending.by===color))return send(res,403,{error:'Only the other player can answer this request'},origin);
      if(choice==='accept'){
        stopClock(room,now);
        room.clock_paused=true;room.pause_id=pending.id;room.pause_started_at=now;
      }
      room.pause_request=null;
    }else return send(res,400,{error:'Choose request, accept, decline, cancel or resume'},origin);
    room.version++;
    await saveRoom(room);
    log('clock.pause',{room:room.code,action:choice,game_number:room.game_number||1});
    return send(res,200,{room:publicRoom(room)},origin);
  }

  if(action==='nudge'){
    if(room.clock_paused)return send(res,409,{error:'The game is paused'},origin);
    let plan;try{plan=nudgePlan(room,color,input.request_id);}catch(error){if(error instanceof PushError)return send(res,error.status,{error:error.message},origin);throw error;}
    const limited=await rateLimitNudge(room,seatToken);if(limited<0)return send(res,429,{error:'Give them a minute.'},origin);
    const targetRole=plan.targetColor==='w'?'white':'black';
    const liveConnections=sendToRole(room.code,targetRole,{type:'opponent.nudge',event_id:plan.eventId,room_code:room.code,message:'Your opponent nudged you.'});
    if(liveConnections>0){let pushAvailable=false;try{pushAvailable=(await pushes.subscriptionCount(room,plan.targetColor))>0;}catch{log('push.failure',{kind:'nudge-capability',status:'internal'});}return send(res,200,{ok:true,recipient_live:true,push_available:pushAvailable,delivered:true,delivery:'table',message:'Delivered at table.'},origin);}
    let delivery;try{delivery=await pushes.deliver(room,plan,'nudge');}catch{log('push.failure',{kind:'nudge',status:'internal'});delivery={status:'failed',subscriptions:0,sent:0};}
    const pushAvailable=delivery.subscriptions>0;const delivered=delivery.sent>0;
    return send(res,200,{ok:true,recipient_live:false,push_available:pushAvailable,delivered,delivery:delivered?'push':pushAvailable?'failed':'unavailable',message:delivered?'Notification sent.':pushAvailable?'Notification unavailable right now.':"They haven't enabled notifications."},origin);
  }

  if (action === 'move') {
    if(input.game_number!==undefined&&input.game_number!==(room.game_number||1))return send(res,409,{error:'Game changed; reload the table'},origin);
    if(input.expected_version!==undefined&&input.expected_version!==room.version)return send(res,409,{error:'Board version changed; reload the table'},origin);
    if (room.status !== 'active') return send(res, 409, { error: 'Game is not active' }, origin);
    if (room.clock_paused) return send(res,409,{error:'The game is paused. Resume before moving.',room:publicRoom(room)},origin);
    if (room.turn !== color) return send(res, 409, { error: 'Not your turn' }, origin);
    if (input.expected_fen && input.expected_fen !== room.fen) return send(res, 409, { error: 'Board changed; refresh and try again' }, origin);
    const game = gameFromMoves(room.moves);
    let move;
    try { move = game.move({ from: input.from, to: input.to, promotion: input.promotion || 'q' }); } catch { move = null; }
    if (!move) return send(res, 400, { error: 'Illegal move' }, origin);
    const moveTime=Date.now();
    if(deadline(room)!==null&&moveTime>=deadline(room)){room=await expireRoom(room,moveTime);return send(res,409,{error:'Time expired',room:publicRoom(room)},origin);}
    room.proposal=null;
    if(input.request_id)room.move_requests=[...(room.move_requests||[]).slice(-31),{id:input.request_id,color,game:room.game_number||1,move:input.from+input.to+(input.promotion||'q')}];
    room.moves.push({ from: move.from, to: move.to, promotion: move.promotion, san: move.san });
    room.fen = game.fen();
    room.turn = game.turn();
    Object.assign(room, deriveStatus(game));
    moveClock(room,moveTime);
    if(terminal(room))room.ended_at=Date.now();
    room.version += 1;
    await saveRoom(room);
    const pushPlan=movePushPlan(room,color);if(pushPlan)void pushes.deliver(room,pushPlan,'move').catch(()=>log('push.failure',{kind:'move',status:'internal'}));
    room=await settleRoom(room);
    const view = publicRoom(room);
    return send(res, 200, { room: view }, origin);
  }

  if (action === 'resign') {
    if (room.status !== 'active') return send(res, 409, { error: 'Game is not active' }, origin);
    const resignTime=Date.now();
    if(deadline(room)!==null&&resignTime>=deadline(room)){room=await expireRoom(room,resignTime);return send(res,409,{error:'Time expired',room:publicRoom(room)},origin);}
    room.status = 'resigned';
    room.winner = color === 'w' ? 'b' : 'w';
    room.ended_at=resignTime;
    stopClock(room,room.ended_at);
    room.version += 1;
    await saveRoom(room);
    room=await settleRoom(room);
    const view = publicRoom(room);
    return send(res, 200, { room: view }, origin);
  }

  if (action === 'rematch') {
    if (room.status === 'active' || room.status === 'waiting') return send(res, 409, { error: 'Finish the current game first' }, origin);
    if(input.game_number!==undefined&&input.game_number!==(room.game_number||1))return send(res,409,{error:'The table has already changed games'},origin);
    const previousNumber=room.game_number||1;
    room=await settleRoom(room);
    if((room.game_number||1)!==previousNumber||!terminal(room))return send(res,409,{error:'The rematch has already started'},origin);
    if(room.white_player&&room.black_player&&!room.score_event)return send(res,503,{error:'The result is saved at the table. Please wait for Quiet Points to be recorded before rematching.'},origin);
    if(input.action==='request'){
      if(room.rematch_proposal)return send(res,409,{error:'Answer the existing rematch request first'},origin);
      if(!['same','swap'].includes(input.colors))return send(res,400,{error:'Choose same or swap colors'},origin);
      room.rematch_proposal={id:randomUUID(),by:color,colors:input.colors,game_number:previousNumber};room.version++;await saveRoom(room);return send(res,200,{room:publicRoom(room)},origin);
    }
    if(input.action!==undefined){
      const proposal=room.rematch_proposal;
      if(!proposal||proposal.id!==input.proposal_id||proposal.game_number!==previousNumber)return send(res,409,{error:'That rematch proposal is no longer pending'},origin);
      if(!['accept','decline','cancel'].includes(input.action))return send(res,400,{error:'Choose accept, decline or cancel'},origin);
      if((input.action==='cancel')!==(proposal.by===color))return send(res,403,{error:'Only the other player can answer'},origin);
      if(input.action!=='accept'){room.rematch_proposal=null;room.version++;await saveRoom(room);return send(res,200,{room:publicRoom(room)},origin);}
      input.colors=proposal.colors;
    }
    if(input.colors!==undefined&&!['same','swap'].includes(input.colors))return send(res,400,{error:'Choose same or swap colors'},origin);
    room.series_score=carrySeries(room,input.colors==='swap'&&Boolean(room.black_token));
    if(input.colors==='swap'&&room.black_token){
      [room.white_token,room.black_token]=[room.black_token,room.white_token];
      [room.white_player,room.black_player]=[room.black_player||null,room.white_player||null];
      [room.white_nickname,room.black_nickname]=[room.black_nickname||"",room.white_nickname||""];
      [room.white_join_digest,room.black_join_digest]=[room.black_join_digest||null,room.white_join_digest||null];
    }
    room.rematch_proposal=null;room.proposal=null;room.reaction=null;room.draw_agreement=null;room.move_requests=[];delete room.teaching;delete room.amateur;
    room.game_number=previousNumber+1;room.started_at=Date.now();room.ended_at=null;room.score_event=null;
    room.points_policy=await identities.pairStatus(room.white_player,room.black_player);
    const game = new Chess();
    room.moves = [];
    room.fen = game.fen();
    room.turn = 'w';
    room.status = room.black_token ? 'active' : 'waiting';
    room.winner = null;
    resetClock(room);
    room.version += 1;
    await saveRoom(room);
    const view = publicRoom(room);
    return send(res, 200, { room: view }, origin);
  }

  return send(res, 404, { error: 'Not found' }, origin);
}


const STATIC_TYPES = new Map([
  ['.html','text/html; charset=utf-8'],
  ['.js','text/javascript; charset=utf-8'],
  ['.css','text/css; charset=utf-8'],
  ['.json','application/json; charset=utf-8'],
  ['.webmanifest','application/manifest+json; charset=utf-8'],
  ['.svg','image/svg+xml'],
  ['.png','image/png'],
  ['.ico','image/x-icon'],
  ['.txt','text/plain; charset=utf-8'],
  ['.wasm','application/wasm'],
]);
function isApiPath(pathname){
  return /^(?:\/capabilities$|\/health$|\/computer(?:\/|$)|\/push(?:\/|$)|\/players(?:\/|$)|\/rooms(?:\/|$))/.test(pathname);
}
function staticHeaders(filePath,fallback=false){
  const name=path.basename(filePath);
  const ext=path.extname(filePath).toLowerCase();
  const headers={'Content-Type':STATIC_TYPES.get(ext)||'application/octet-stream','X-Content-Type-Options':'nosniff'};
  if(name==='delete-account.html'||name==='delete-account.js'){headers['Cache-Control']='no-store';headers['Referrer-Policy']='no-referrer';headers['X-Frame-Options']='DENY';}
  else if(fallback||name==='index.html') headers['Cache-Control']='no-cache';
  else if(name==='sw.js'){headers['Cache-Control']='no-cache';headers['Service-Worker-Allowed']='/';}
  else if(name==='manifest.webmanifest') headers['Cache-Control']='no-cache';
  else if(filePath.includes(path.sep+'assets'+path.sep)) headers['Cache-Control']='public, max-age=31536000, immutable';
  else headers['Cache-Control']='public, max-age=3600';
  return headers;
}
async function serveFrontend(req,res,url){
  const routePath=frontendPath(url.pathname,identities.ready);
  if(!routePath){
    res.writeHead(503,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','Retry-After':'60'});
    return res.end('Quiet Knight account service is not ready');
  }
  const pathname=decodeURIComponent(routePath);
  const rel=pathname.replace(/^\/+/, '');
  const root=path.resolve(PUBLIC_DIR);
  const exact=path.resolve(PUBLIC_DIR,rel||'index.html');
  if(exact!==path.resolve(PUBLIC_DIR,'index.html')&&!exact.startsWith(root+path.sep)){
    res.writeHead(400,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});
    return res.end('Bad request');
  }
  let filePath=exact,fallback=false,body;
  try{body=await readFile(filePath);}
  catch(error){
    const looksLikeAsset=/\.[A-Za-z0-9]+$/.test(pathname)||pathname.startsWith('/assets/');
    if(error?.code!=='ENOENT'||looksLikeAsset){
      res.writeHead(error?.code==='ENOENT'?404:500,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});
      return res.end(error?.code==='ENOENT'?'Not found':'Server error');
    }
    filePath=path.resolve(PUBLIC_DIR,'index.html');fallback=true;body=await readFile(filePath);
  }
  const headers=staticHeaders(filePath,fallback);
  headers['Content-Length']=String(body.length);
  res.writeHead(200,headers);
  if(req.method==='HEAD') return res.end();
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  log('http.request',{method:req.method,path:url.pathname.replace(/[A-Za-z0-9_-]{24,}/g,'[redacted]')});
  const method=req.method||'GET';
  const task=(method==='GET'||method==='HEAD')&&!isApiPath(url.pathname)?serveFrontend(req,res,url):handleApi(req,res,url);
  task.catch(err => {
    if(err instanceof ConsentError||err instanceof TeachingError||err instanceof AmateurError)return send(res,err.status,{error:err.message},req.headers.origin||'');
    if(err instanceof IdentityError)return send(res,err.status,{error:err.message},req.headers.origin||'');
    if(err instanceof PushError)return send(res,err.status,{error:err.message},req.headers.origin||'');
    if (err?.code === 'QK_ACCOUNT_DELETED') return send(res,410,{error:err.message},req.headers.origin||'');
    if (err?.code === 'QK_CONFLICT') return send(res,409,{error:'Room changed; retry from the current position'},req.headers.origin||'');
    log('http.error',{name:err?.name||'Error'});
    if(!res.headersSent)send(res,500,{error:'Server error'},req.headers.origin||'');else res.end();
  });
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 2048 });
server.on('upgrade', async (req, socket, head) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname !== '/ws') return socket.destroy();
    const origin=req.headers.origin;
    if(origin&&![FRONTEND_ORIGIN,RAILWAY_FRONTEND_ORIGIN,'http://127.0.0.1:3000','http://localhost:5173','http://127.0.0.1:5173'].includes(origin))return socket.destroy();
    const player=await optionalPlayer(req);
    const code = normalizeCode(url.searchParams.get('room'));
    const room = await loadRoom(code);
    if (!room) return socket.destroy();
    wss.handleUpgrade(req, socket, head, ws => {
      ws.roomCode = code;
      ws.playerId=player?.id||null;
      ws.reauthenticate=()=>optionalPlayer(req);
      log('ws.connected',{room:code,version:room.version});
      const set = sockets.get(code) || new Set();
      set.add(ws);
      sockets.set(code, set);
      ws.alive=true;ws.seatRole='spectator';ws.on('pong',()=>{ws.alive=true;});
      ws.send(JSON.stringify({ type: 'room.update', room: publicRoom(room) }));
      ws.send(JSON.stringify({type:'presence.update',...tablePresence(code)}));
      ws.on('message', async raw => {
        try {
          const now=Date.now();if(now-(ws.messageWindow||0)>5000){ws.messageWindow=now;ws.messageCount=0;}ws.messageCount=(ws.messageCount||0)+1;if(ws.messageCount>20){ws.close(1008,'Too many messages');return;}
          const message=JSON.parse(String(raw));
          if(message.type==='presence.hello'){
            if(Date.now()-(ws.lastHello||0)<1000)return;ws.lastHello=Date.now();
            const token=typeof message.seat_token==='string'&&message.seat_token.length<=128?message.seat_token:'';
            const latest=await loadRoom(code);if(!latest||ws.readyState!==1)return;
            ws.seatDigest=token?hash(token):null;ws.seatRole=roleFor(latest,ws.seatDigest,ws.playerId);
            ws.send(JSON.stringify({type:'seat.role',role:ws.seatRole,game_number:latest.game_number||1,room_version:latest.version}));publishPresence(code);return;
          }
          if(message.type!=='room.sync')return;
          const latest=await loadRoom(code);if(latest&&ws.readyState===1){ws.send(JSON.stringify({type:'room.update',room:publicRoom(await settleRoom(latest))}));void resolveSeats(latest);}
        }catch{}
      });
      ws.on('close', () => {
        log('ws.disconnected',{room:code});
        set.delete(ws);
        if (!set.size) sockets.delete(code);
        else publishPresence(code);
      });
      ws.on('error', () => {});
    });
  } catch {
    socket.destroy();
  }
});

const pingTimer=setInterval(()=>{for(const ws of wss.clients){if(ws.alive===false){ws.terminate();continue;}ws.alive=false;try{ws.ping();}catch{ws.terminate();}}},20000);
pingTimer.unref();

// The index is only a wake-up hint. Always re-read canonical room/version so stale
// deadlines, rematches and concurrent requests cannot end the wrong game.
let sweeping=false;
const clockTimer=setInterval(async()=>{
  if(sweeping||!redis.isReady)return;sweeping=true;
  try{
    const codes=await redis.zRangeByScore(clockIndex,0,Date.now(),{LIMIT:{offset:0,count:100}});
    for(const code of codes){
      const room=await loadRoom(code);
      if(!room)await redis.zRem(clockIndex,code);
    }
  }catch{log('clock.retry');}finally{sweeping=false;}
},250);
clockTimer.unref();
// Recover a missing index after restart without creating a second clock authority.
for await (const key of redis.scanIterator({MATCH:keyPrefix+'room:*',COUNT:100})) {
  await redis.eval(`local raw=redis.call('GET',KEYS[1]); if not raw then return 0 end; local r=cjson.decode(raw); if r.status~='waiting' or #r.moves>0 then redis.call('PERSIST',KEYS[1]) end; if r.status=='active' and r.time_control and (r.clock_running_color=='w' or r.clock_running_color=='b') and type(r.turn_started_at)=='number' then local ms=r.white_time_ms; if r.clock_running_color=='b' then ms=r.black_time_ms end; redis.call('ZADD',KEYS[2],r.turn_started_at+ms,r.code) end; return 1`,{keys:[key,clockIndex],arguments:[]});
}

const deletionTimer=setInterval(()=>{void accountDeletion.processPending();},30000);
deletionTimer.unref();
await accountDeletion.processPending();

server.listen(PORT, '0.0.0.0', () => log('server.listening',{port:PORT,build:BUILD,origin:FRONTEND_ORIGIN}));
