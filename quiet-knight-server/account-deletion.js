import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { IdentityError, passwordMatches, terminal } from './identity.js';
import { stopClock } from './clock.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const receiptPattern = /^[A-Za-z0-9_-]{43}$/;
const DELETED_NAME = 'Deleted player';
export const deletionBlockKey = (prefix, playerId) => `${prefix}deleted-player:${playerId}`;

// Preserve the opponent's board and results, but revoke every capability owned
// by the deleted account. A closed room can be viewed but cannot be resumed.
export function removeAccountFromRoom(room, playerId) {
  const sides = ['white', 'black'].filter(side => room[`${side}_player`]?.id === playerId);
  if (!sides.length) return null;
  const next = structuredClone(room);
  const seats = sides.map(side => ({ roomCode: room.code, digest: hash(room[`${side}_token`] || '') }));
  for (const side of sides) {
    next[`${side}_player`] = null;
    next[`${side}_nickname`] = DELETED_NAME;
    next[`${side}_token`] = randomUUID();
    next[`${side}_join_digest`] = null;
  }
  if (!terminal(next)) {
    next.status = 'resigned';
    next.winner = sides[0] === 'white' ? 'b' : 'w';
    next.ended_at = Date.now();
    stopClock(next, next.ended_at);
  }
  next.account_deleted = true;
  next.points_policy = { eligible: false, remaining: 0, reason: 'A player deleted their account' };
  next.rematch_proposal = null;
  next.proposal = null;
  next.reaction = null;
  next.pause_request = null;
  next.move_requests = [];
  next.version++;
  return { room: next, seats };
}

export function anonymizePgn(pgn, sides) {
  let result = String(pgn || '');
  for (const side of sides) {
    const tag = side === 'white' ? 'White' : 'Black';
    result = result.replace(new RegExp(`^\\[${tag} "(?:\\\\.|[^"\\\\])*"\\]$`, 'gm'), `[${tag} "${DELETED_NAME}"]`);
  }
  return result;
}

export class AccountDeletionService {
  constructor({ identities, redis, keyPrefix = 'qk:', saveRoom, onDisabled = async () => {}, logger = () => {} }) {
    Object.assign(this, { identities, redis, keyPrefix, saveRoom, onDisabled, logger });
    this.running = false;
  }

  async request(playerId, { password, confirm_handle, receipt } = {}) {
    this.identities.required();
    if (!receiptPattern.test(receipt || '')) throw new IdentityError(400, 'A valid private deletion receipt is required');
    if (typeof password !== 'string' || password.length < 8 || password.length > 128)
      throw new IdentityError(400, 'Enter your current password');
    const c = await this.identities.pool.connect();
    try {
      await c.query('BEGIN');
      const { rows } = await c.query('SELECT id,handle,password_hash FROM qk_players WHERE id=$1 AND registered_at IS NOT NULL AND deletion_requested_at IS NULL FOR UPDATE', [playerId]);
      const player = rows[0];
      if (!player || !await passwordMatches(password, player.password_hash))
        throw new IdentityError(401, 'Your current password could not be verified');
      if (typeof confirm_handle !== 'string' || confirm_handle.trim() !== player.handle)
        throw new IdentityError(400, 'Type your Knight ID exactly to confirm deletion');
      await c.query('INSERT INTO qk_account_deletion_jobs(id,player_id,receipt_hash) VALUES($1,$2,$3)', [randomUUID(), playerId, hash(receipt)]);
      await c.query('UPDATE qk_players SET deletion_requested_at=now(),password_hash=NULL,recovery_code_hash=NULL,credential_hash=$2,updated_at=now() WHERE id=$1', [playerId, hash(randomBytes(32))]);
      await c.query('UPDATE qk_identity_sessions SET revoked_at=now() WHERE player_id=$1', [playerId]);
      await c.query('COMMIT');
    } catch (error) {
      await c.query('ROLLBACK').catch(() => {});
      if (error.code === '23505') throw new IdentityError(409, 'A deletion request already exists. Check your private receipt.');
      throw error;
    } finally { c.release(); }
    // The committed job remains authoritative if Redis is briefly unavailable.
    // Notification failures cannot change an accepted request into an error.
    await this.redis.publish(`${this.keyPrefix}account-disabled`, playerId).catch(() => {});
    await this.onDisabled(playerId).catch(() => {});
    return { status: 'pending', message: 'Deletion accepted. Your account is disabled while its data is removed.' };
  }

  async status(receipt) {
    this.identities.required();
    if (!receiptPattern.test(receipt || '')) throw new IdentityError(400, 'Enter a valid private deletion receipt');
    const { rows } = await this.identities.pool.query('SELECT status,requested_at,completed_at,attempts FROM qk_account_deletion_jobs WHERE receipt_hash=$1', [hash(receipt)]);
    if (!rows[0]) throw new IdentityError(404, 'Deletion receipt not found or expired');
    const { status, requested_at, completed_at, attempts } = rows[0];
    return { status, requested_at, completed_at, retrying: status === 'pending' && attempts > 0 };
  }

  async processPending() {
    if (this.running || !this.identities.ready || !this.redis.isReady) return;
    this.running = true;
    try {
      const { rows } = await this.identities.pool.query("SELECT id FROM qk_account_deletion_jobs WHERE status='pending' AND next_attempt_at<=now() ORDER BY requested_at LIMIT 10");
      for (const job of rows) await this.processJob(job.id);
      await this.identities.pool.query("DELETE FROM qk_account_deletion_jobs WHERE status='completed' AND completed_at<now()-interval '30 days'");
    } catch { this.logger('account.deletion.retry'); }
    finally { this.running = false; }
  }

  async processJob(jobId) {
    const c = await this.identities.pool.connect();
    let playerId;
    try {
      await c.query('BEGIN');
      const { rows } = await c.query("SELECT player_id FROM qk_account_deletion_jobs WHERE id=$1 AND status='pending' FOR UPDATE SKIP LOCKED", [jobId]);
      if (!rows[0]) { await c.query('COMMIT'); return false; }
      playerId = rows[0].player_id;
      // Lock the account before cleaning dependent data. Concurrent inserts that
      // acquired a foreign-key lock first finish before this snapshot is read.
      await c.query('SELECT id FROM qk_players WHERE id=$1 FOR UPDATE', [playerId]);
      // Bound retention in the same atomic command that creates the marker.
      // Every pending attempt refreshes it; a crash after SQL COMMIT cannot
      // leave a permanent identifier awaiting a best-effort EXPIRE command.
      await this.redis.set(deletionBlockKey(this.keyPrefix, playerId), '1', { EX: 30 * 86400 });
      await this.redis.publish(`${this.keyPrefix}account-disabled`, playerId);
      await this.onDisabled(playerId);
      await this.cleanRooms(playerId, c);

      const games = await c.query('SELECT id,white_player_id,black_player_id,pgn FROM qk_games WHERE white_player_id=$1 OR black_player_id=$1 FOR UPDATE', [playerId]);
      for (const game of games.rows) {
        const sides = ['white', 'black'].filter(side => game[`${side}_player_id`] === playerId);
        await c.query(`UPDATE qk_games SET
          white_player_id=CASE WHEN white_player_id=$2 THEN NULL ELSE white_player_id END,
          black_player_id=CASE WHEN black_player_id=$2 THEN NULL ELSE black_player_id END,
          white_handle=CASE WHEN white_player_id=$2 THEN $3 ELSE white_handle END,
          black_handle=CASE WHEN black_player_id=$2 THEN $3 ELSE black_handle END,
          pgn=$4,review=NULL WHERE id=$1`, [game.id, playerId, DELETED_NAME, anonymizePgn(game.pgn, sides)]);
      }
      await c.query('DELETE FROM qk_computer_games WHERE player_id=$1', [playerId]);
      await c.query('DELETE FROM qk_push_subscriptions WHERE player_id=$1', [playerId]);
      await c.query('DELETE FROM qk_identity_sessions WHERE player_id=$1', [playerId]);
      await c.query('DELETE FROM qk_players WHERE id=$1', [playerId]);
      await c.query("UPDATE qk_account_deletion_jobs SET player_id=NULL,status='completed',completed_at=now(),attempts=attempts+1 WHERE id=$1", [jobId]);
      await c.query('COMMIT');
      // Room versions were advanced, capabilities rotated and all account
      // sessions revoked. The already-expiring marker rejects stale writers.
      this.logger('account.deletion.completed');
      return true;
    } catch {
      await c.query('ROLLBACK').catch(() => {});
      await this.identities.pool.query("UPDATE qk_account_deletion_jobs SET attempts=attempts+1,next_attempt_at=now()+interval '30 seconds' WHERE id=$1 AND status='pending'", [jobId]).catch(() => {});
      this.logger('account.deletion.retry');
      return false;
    } finally { c.release(); }
  }

  async cleanRooms(playerId, c) {
    for await (const key of this.redis.scanIterator({ MATCH: `${this.keyPrefix}room:*`, COUNT: 100 })) {
      for (let attempt = 0; attempt < 10; attempt++) {
        const raw = await this.redis.get(key);
        if (!raw) break;
        const original = JSON.parse(raw);
        let cleaned = removeAccountFromRoom(original, playerId);
        if (!cleaned) break;
        // Two players can request deletion concurrently. Clean any other
        // already-blocked account in the same room instead of deadlocking both
        // jobs on each other's stale-writer guard.
        for (const side of ['white', 'black']) {
          const other = cleaned.room[`${side}_player`]?.id;
          if (other && await this.redis.exists(deletionBlockKey(this.keyPrefix, other))) {
            const extra = removeAccountFromRoom(cleaned.room, other);
            cleaned = { room: extra.room, seats: [...cleaned.seats, ...extra.seats] };
          }
        }
        cleaned.room.version = original.version + 1;
        // Remove subscriptions associated with this seat even if an old row
        // has a null player_id. Do this before rotating its private capability.
        for (const seat of cleaned.seats)
          await this.identities.pool.query('DELETE FROM qk_push_subscriptions WHERE room_code=$1 AND seat_identity_digest=$2', [seat.roomCode, seat.digest]);
        // This independent, idempotent delete commits before Redis rotation:
        // a later rollback cannot resurrect an orphan subscription whose old
        // seat digest is no longer discoverable from the cleaned room.
        try { await this.saveRoom(cleaned.room); break; }
        catch (error) {
          if (!['QK_CONFLICT','QK_ACCOUNT_DELETED'].includes(error.code) || attempt === 9) throw error;
        }
      }
    }
  }
}
