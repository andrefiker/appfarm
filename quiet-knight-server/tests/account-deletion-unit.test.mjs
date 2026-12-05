import assert from 'node:assert/strict';
import { removeAccountFromRoom, anonymizePgn } from '../account-deletion.js';

const original = { code: 'ABCDEF', version: 7, status: 'active', winner: null, turn: 'w', moves: [],
  white_player: { id: 'alice', handle: 'Alice', quiet_points: 7 }, black_player: { id: 'bob', handle: 'Bob' },
  white_token: 'private-alice-seat', black_token: 'private-bob-seat', white_join_digest: 'join-alice', black_join_digest: 'join-bob',
  white_nickname: 'Alice name', black_nickname: 'Bob name', series_score: { white: 2, black: 1, draws: 1 } };
assert.equal(removeAccountFromRoom(original, 'not-here'), null);
const { room, seats } = removeAccountFromRoom(original, 'alice');
assert.equal(room.white_player, null);
assert.equal(room.white_nickname, 'Deleted player');
assert.notEqual(room.white_token, original.white_token);
assert.equal(room.white_join_digest, null);
assert.deepEqual(room.black_player, original.black_player);
assert.equal(room.black_token, original.black_token);
assert.equal(room.black_join_digest, original.black_join_digest);
assert.deepEqual(room.series_score, original.series_score);
assert.equal(room.account_deleted, true);
assert.equal(room.status, 'resigned');
assert.equal(room.winner, 'b');
assert.equal(room.version, 8);
assert.equal(seats.length, 1);
assert.equal(original.white_player.handle, 'Alice', 'The source snapshot is not mutated');
assert.equal(removeAccountFromRoom(room, 'alice'), null, 'Room cleanup is idempotent');
const completed = removeAccountFromRoom({ ...original, status: 'checkmate', winner: 'w' }, 'alice').room;
assert.equal(completed.status, 'checkmate');
assert.equal(completed.winner, 'w', 'A historical result must not change');
const pgn = '[Event "Quiet Knight"]\n[White "Alice"]\n[Black "Bob"]\n\n1. e4 e5 *';
assert.equal(anonymizePgn(pgn, ['white']), '[Event "Quiet Knight"]\n[White "Deleted player"]\n[Black "Bob"]\n\n1. e4 e5 *');
assert.equal(anonymizePgn(anonymizePgn(pgn, ['white']), ['white']), anonymizePgn(pgn, ['white']));
console.log('Deletion pure tests passed: scoped room anonymization, capability rotation, opponent/result preservation and exact PGN header removal.');
