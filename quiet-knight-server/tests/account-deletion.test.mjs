// Integration tests refuse non-local services. Every write is contained within
// one random PostgreSQL schema and its matching Redis prefix, both removed at end.
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createClient } from 'redis';
import WebSocket from 'ws';
import { IdentityStore } from '../identity.js';
import { AccountDeletionService } from '../account-deletion.js';

function localService(name, protocol, database) {
  const raw = process.env[name];
  if (!raw) throw new Error(`${name} is required for isolated deletion tests`);
  const url = new URL(raw);
  if (process.env.NODE_ENV !== 'test' || !protocol.includes(url.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || (database && url.pathname !== '/' + database) || url.search)
    throw new Error(`${name} must reference the dedicated localhost test service, with no URL options`);
  return raw;
}
const databaseUrl = localService('DATABASE_URL', ['postgres:', 'postgresql:'], 'quiet_knight_test');
const redisUrl = localService('REDIS_URL', ['redis:']);
const schema = `qk_verify_${randomUUID().replaceAll('-', '')}`;
const prefix = `qk:verify:${schema}:`;
const admin = new pg.Pool({ connectionString: databaseUrl, max: 1 });
const redis = createClient({ url: redisUrl });
const pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 5 });
const identities = new IdentityStore({ pool });
const base = 'http://127.0.0.1:3998';
let server, created = false, socket;
const digest = value => createHash('sha256').update(value).digest('hex');
const receipt = () => randomBytes(32).toString('base64url');
const cookieOf = result => result.headers.get('set-cookie')?.split(';')[0];
async function request(path, body, cookie, origin = base) {
  const response = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { Origin: origin, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, headers: response.headers, data: await response.json() };
}
async function start() {
  server = spawn(process.execPath, ['server.js'], { cwd: fileURLToPath(new URL('..', import.meta.url)), env: { ...process.env, NODE_ENV: 'test', QK_TEST_SCHEMA: schema, PORT: '3998', FRONTEND_ORIGIN: base, DATABASE_URL: databaseUrl, REDIS_URL: redisUrl, VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '', QK_APPLY_IDENTITY_MIGRATIONS: '' }, stdio: ['ignore', 'ignore', 'pipe'] });
  let errors = ''; server.stderr.on('data', data => { errors = (errors + data).slice(-1500); });
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error(`Synthetic server exited (${server.exitCode}): ${errors}`);
    try { if ((await request('/players/health')).data.available) return; } catch {}
    await delay(100);
  }
  throw new Error('Synthetic server did not become ready');
}
async function stop() {
  if (!server) return;
  const child = server; server = null;
  if (child.exitCode === null) { const exited = new Promise(resolve => child.once('exit', resolve)); child.kill(); await exited; }
}
async function waitCompleted(token) {
  for (let i = 0; i < 100; i++) {
    const result = await request('/players/deletion-status', { receipt: token });
    if (result.data.status === 'completed') return result;
    await delay(100);
  }
  throw new Error('Deletion did not complete');
}

try {
  await admin.query(`CREATE SCHEMA ${schema}`); created = true;
  await redis.connect();
  await identities.migrate();
  await identities.migrate();
  assert.deepEqual(await identities.checkSchema(), { available: true, migration: 5 });
  await start();
  const password = 'synthetic-password';
  const alice = await request('/players/register', { handle: 'DeleteAlice', password });
  const bob = await request('/players/register', { handle: 'KeepBob', password });
  const charlie = await request('/players/register', { handle: 'RetryCharlie', password });
  for (const account of [alice, bob, charlie]) assert.equal(account.status, 201);
  const aliceId = alice.data.player.id, bobId = bob.data.player.id, charlieId = charlie.data.player.id;
  const a = cookieOf(alice), b = cookieOf(bob), ch = cookieOf(charlie);
  const extra = await request('/players/login', { handle: 'DeleteAlice', password });
  const a2 = cookieOf(extra);
  const moves = [{ from: 'f2', to: 'f3' }, { from: 'e7', to: 'e5' }, { from: 'g2', to: 'g4' }, { from: 'd8', to: 'h4' }];
  assert.equal((await request('/players/me/computer-games', { client_game_id: randomUUID(), moves, human_color: 'w', level: 5 }, a)).status, 201);

  const finished = await request('/rooms', {}, a);
  const joined = await request(`/rooms/${finished.data.room.code}/join`, {}, b);
  for (let i = 0; i < moves.length; i++) {
    const turn = i % 2 === 0;
    const result = await request(`/rooms/${finished.data.room.code}/move`, { ...moves[i], seat_token: turn ? finished.data.seat_token : joined.data.seat_token }, turn ? a : b);
    assert.equal(result.status, 200);
  }
  const originalGame = (await pool.query('SELECT * FROM qk_games WHERE room_code=$1', [finished.data.room.code])).rows[0];
  assert.equal(originalGame.white_player_id, aliceId);
  assert.match(originalGame.pgn, /DeleteAlice/);

  const active = await request('/rooms', { nickname: 'DeleteAlice' }, a);
  const opponent = await request(`/rooms/${active.data.room.code}/join`, { nickname: 'KeepBob' }, b);
  const activeBefore = JSON.parse(await redis.get(prefix + 'room:' + active.data.room.code));
  const retryRoom = await request('/rooms', {}, ch);
  for (const [playerId, roomCode, seat, endpoint] of [
    [aliceId, active.data.room.code, active.data.seat_token, 'https://example.invalid/alice'],
    [null, active.data.room.code, active.data.seat_token, 'https://example.invalid/legacy-alice'],
    [bobId, active.data.room.code, opponent.data.seat_token, 'https://example.invalid/bob'],
  ]) await pool.query('INSERT INTO qk_push_subscriptions(id,player_id,room_code,seat_identity_digest,endpoint,p256dh,auth) VALUES($1,$2,$3,$4,$5,$6,$7)', [randomUUID(), playerId, roomCode, digest(seat), endpoint, 'synthetic-key', 'synthetic-auth']);

  socket = new WebSocket(base.replace('http:', 'ws:') + '/ws?room=' + active.data.room.code, { headers: { Cookie: a, Origin: base } });
  await new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
  const socketClosed = new Promise(resolve => socket.once('close', resolve));
  const token = receipt();
  assert.equal((await request('/players/me/delete', { password, confirm_handle: 'DeleteAlice', receipt: token })).status, 401);
  assert.equal((await request('/players/me/delete', { password, confirm_handle: 'DeleteAlice', receipt: token }, a, 'https://untrusted.invalid')).status, 403);
  assert.equal((await request('/players/me/delete', { password: 'wrong-password', confirm_handle: 'DeleteAlice', receipt: token }, a)).status, 401);
  assert.equal((await request('/players/me/delete', { password, confirm_handle: 'OtherAccount', receipt: token }, a)).status, 400);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM qk_account_deletion_jobs')).rows[0].n, 0);
  const accepted = await request('/players/me/delete', { password, confirm_handle: 'DeleteAlice', receipt: token }, a);
  assert.equal(accepted.status, 202);
  assert.equal(accepted.data.status, 'pending', 'Acceptance must not claim deletion is complete');
  assert.match(accepted.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await request('/players/me', undefined, a2)).status, 401, 'All sessions are revoked, not just the current device');
  assert.equal((await request('/players/login', { handle: 'DeleteAlice', password })).status, 401);
  assert.equal((await request('/players/recover', { handle: 'DeleteAlice', recovery_code: alice.data.recovery_code, password })).status, 401);
  await Promise.race([socketClosed, delay(3000).then(() => { throw new Error('Deleted account websocket was not closed'); })]);
  await waitCompleted(token);
  const completedMarkerTtl = await redis.ttl(prefix + 'deleted-player:' + aliceId);
  assert.ok(completedMarkerTtl > 0 && completedMarkerTtl <= 30 * 86400, 'A completed deletion never leaves an unbounded UUID marker');
  for (const table of ['qk_players', 'qk_identity_sessions', 'qk_computer_games', 'qk_push_subscriptions']) {
    const field = table === 'qk_players' ? 'id' : 'player_id';
    assert.equal((await pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE ${field}=$1`, [aliceId])).rows[0].n, 0, table);
  }
  const shared = (await pool.query('SELECT * FROM qk_games WHERE id=$1', [originalGame.id])).rows[0];
  assert.equal(shared.white_player_id, null); assert.equal(shared.white_handle, 'Deleted player');
  assert.equal(shared.black_player_id, bobId); assert.equal(shared.black_handle, 'KeepBob');
  assert.doesNotMatch(shared.pgn, /DeleteAlice/); assert.match(shared.pgn, /KeepBob/);
  assert.deepEqual(shared.moves, originalGame.moves); assert.equal(shared.result, originalGame.result);
  const activeAfter = JSON.parse(await redis.get(prefix + 'room:' + active.data.room.code));
  assert.equal(activeAfter.white_player, null); assert.equal(activeAfter.white_nickname, 'Deleted player');
  assert.notEqual(activeAfter.white_token, activeBefore.white_token);
  assert.equal(activeAfter.black_player.id, bobId); assert.equal(activeAfter.black_token, activeBefore.black_token);
  assert.equal(activeAfter.account_deleted, true); assert.equal(activeAfter.status, 'resigned');
  assert.equal((await request(`/rooms/${active.data.room.code}/join`, {}, b)).status, 410);
  assert.equal((await pool.query('SELECT endpoint FROM qk_push_subscriptions')).rows.map(row => row.endpoint).join(','), 'https://example.invalid/bob');
  const job = (await pool.query('SELECT * FROM qk_account_deletion_jobs WHERE receipt_hash=$1', [digest(token)])).rows[0];
  assert.equal(job.player_id, null); assert.equal(job.status, 'completed');
  assert.equal(JSON.stringify(job).includes(password), false);
  assert.equal((await request('/players/me', undefined, b)).data.player.id, bobId);
  const stale = { ...activeBefore, code: 'STALEA', status: 'resigned', winner: 'b', ended_at: Date.now() };
  const staleRecord = await identities.record(stale);
  assert.equal(staleRecord.white_player_id, null);
  assert.doesNotMatch(staleRecord.pgn, /DeleteAlice/, 'Late settlement cannot restore a deleted name');

  // Force failure after a durable acceptance; verify no completion is reported,
  // then restart a new worker and prove the stored request resumes safely.
  await stop();
  const failing = new AccountDeletionService({ identities, redis, keyPrefix: prefix, saveRoom: async () => { throw new Error('Synthetic Redis interruption'); } });
  const retryToken = receipt();
  await failing.request(charlieId, { password, confirm_handle: 'RetryCharlie', receipt: retryToken });
  const pendingJob = (await pool.query('SELECT id FROM qk_account_deletion_jobs WHERE player_id=$1', [charlieId])).rows[0];
  assert.equal(await failing.processJob(pendingJob.id), false);
  const pendingMarkerTtl = await redis.ttl(prefix + 'deleted-player:' + charlieId);
  assert.ok(pendingMarkerTtl > 0 && pendingMarkerTtl <= 30 * 86400, 'A failed attempt also creates its marker with bounded retention');
  assert.equal((await failing.status(retryToken)).status, 'pending');
  assert.equal((await failing.status(retryToken)).retrying, true);
  assert.equal(await identities.authenticate(null, ch.split('=')[1]), null);
  assert.equal((await pool.query('SELECT password_hash,recovery_code_hash FROM qk_players WHERE id=$1', [charlieId])).rows[0].password_hash, null);
  await pool.query('UPDATE qk_account_deletion_jobs SET next_attempt_at=now() WHERE id=$1', [pendingJob.id]);
  await start();
  await waitCompleted(retryToken);
  assert.equal(await failing.processJob(pendingJob.id), false, 'A completed request is idempotent');
  assert.equal(JSON.parse(await redis.get(prefix + 'room:' + retryRoom.data.room.code)).white_player, null);
  assert.equal((await request('/players/me', undefined, b)).data.player.id, bobId);
  await pool.query("UPDATE qk_account_deletion_jobs SET completed_at=now()-interval '31 days' WHERE id=$1", [pendingJob.id]);
  await failing.processPending();
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM qk_account_deletion_jobs WHERE id=$1', [pendingJob.id])).rows[0].n, 0);
  console.log('Real deletion integration passed: HTTP credential/origin/confirmation gates; durable acceptance; all-session and WebSocket revocation; profile/computer/push deletion; orphan-seat subscriptions; shared PGN anonymization; opponent preservation; room closure; late settlement; failure/restart retry; idempotency; receipt retention.');
} finally {
  socket?.terminate();
  await stop();
  if (redis.isReady) { for await (const key of redis.scanIterator({ MATCH: prefix + '*', COUNT: 100 })) await redis.del(key); await redis.quit(); }
  await pool.end();
  if (created) await admin.query(`DROP SCHEMA ${schema} CASCADE`);
  await admin.end();
}
