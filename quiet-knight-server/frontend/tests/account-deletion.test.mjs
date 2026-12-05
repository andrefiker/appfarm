import assert from 'node:assert/strict';
import { newDeletionReceipt, removeAccountLocalStorage } from '../src/account-deletion.ts';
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
console.log('Deletion local-data tests passed: only the deleted profile is erased; other profiles, guests and preferences remain.');
