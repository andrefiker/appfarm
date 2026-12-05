import assert from 'node:assert/strict';
import { newDeletionReceipt, removeAccountLocalStorage } from '../src/account-deletion.ts';
import { recoverLocalDeletion } from '../public/deletion-local-cleanup.js';
const alice = '11111111-1111-4111-8111-111111111111';
const bob = '22222222-2222-4222-8222-222222222222';
const values = new Map([
  [`qk-local-save-v1:${alice}`, 'private game'], [`qk-local-save-v1:${alice}:backup`, 'backup'],
  [`qk-study-v2:${alice}:recovery`, 'recovery'], [`qk-recent-games-v1:${alice}`, 'history'],
  [`qk-local-save-v1:${bob}`, 'other account'], ['qk-local-save-v1:guest', 'guest game'],
  ['qk-play-preferences-v1', 'appearance'], ['qk-player-token-v1', 'old credential'],
]);
const storage = { get length() { return values.size; }, key: index => [...values.keys()][index] ?? null, removeItem: key => values.delete(key) };
removeAccountLocalStorage(alice, storage);
assert.equal([...values.keys()].some(key => key.includes(alice)), false);
assert.equal(values.get(`qk-local-save-v1:${bob}`), 'other account');
assert.equal(values.get('qk-local-save-v1:guest'), 'guest game');
assert.equal(values.get('qk-play-preferences-v1'), 'appearance');
assert.equal(values.has('qk-player-token-v1'), false);
assert.throws(() => removeAccountLocalStorage('', storage));
const receipt = newDeletionReceipt();
assert.match(receipt, /^[A-Za-z0-9_-]{43}$/);
assert.notEqual(newDeletionReceipt(), receipt);
// A lost HTTP response leaves a saved receipt but no local cleanup result.
// Only a later confirmed matching receipt may finish that cleanup.
let saves = [], cleaned = [];
const saved = { receipt, playerId: alice };
const recovery = (status, checked = receipt, existing = saved, remove = async id => { cleaned.push(id); }) => recoverLocalDeletion({
  receipt: checked, status, saved: existing, removeLocalProfile: remove, persist: item => { saves.push(item); },
});
assert.equal((await recovery('not-found')).matched, false);
assert.equal((await recovery('completed', 'Z'.repeat(43))).matched, false);
assert.equal((await recovery('completed', receipt, { receipt, playerId: 'invalid' })).matched, false);
assert.deepEqual(cleaned, [], 'Unknown status, another receipt or an invalid owner cannot erase data');
assert.deepEqual(saves, []);
const pending = await recovery('pending');
assert.deepEqual(cleaned, [alice]);
assert.equal(pending.saved.localCleanupComplete, true);
assert.equal(pending.saved.localCleanupIncomplete, false);
const completed = await recovery('completed', receipt, pending.saved);
assert.deepEqual(cleaned, [alice, alice], 'A successful earlier sweep cannot skip the page-load sweep after React unmount');
const failed = await recovery('completed', receipt, completed.saved, async () => { throw new Error('Synthetic storage failure'); });
assert.equal(failed.saved.localCleanupComplete, false);
assert.equal(failed.saved.localCleanupIncomplete, true);
const retried = await recovery('completed', receipt, failed.saved);
assert.equal(retried.saved.localCleanupComplete, true);
assert.equal(retried.saved.localCleanupIncomplete, false, 'A later successful sweep clears the incomplete warning');
console.log('Deletion local-data tests passed: only the deleted profile is erased; other profiles, guests and preferences remain.');
console.log('Deletion recovery tests passed: lost-response recovery, exact receipt/owner scope, post-unmount sweep, failure warning and retry.');
