import { test, expect } from '@playwright/test';

const url = process.env.QK_FRONTEND_URL || 'http://127.0.0.1:4173/';
test.skip(!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url), 'Local release candidate only');
const pageUrl = new URL('/delete-account.html', url).href;
const alice = '11111111-1111-4111-8111-111111111111';
const bob = '22222222-2222-4222-8222-222222222222';
const savedReceipt = 'Q'.repeat(43);

test.beforeEach(async ({ context }) => {
  await context.route('**/*', route => {
    const request = new URL(route.request().url());
    if (['http:', 'https:'].includes(request.protocol) && !['localhost', '127.0.0.1'].includes(request.hostname)) return route.abort();
    return route.continue();
  });
});

async function seed(page, { receipt = null, archive = true } = {}) {
  await page.evaluate(async ({ alice, bob, receipt, archive }) => {
    localStorage.setItem('qk-local-save-v1:' + alice, 'alice save');
    localStorage.setItem('qk-recent-games-v1:' + alice, 'alice history');
    localStorage.setItem('qk-local-save-v1:' + bob, 'bob save');
    localStorage.setItem('qk-local-save-v1:guest', 'guest save');
    localStorage.setItem('qk-play-preferences-v1', 'appearance');
    localStorage.setItem('qk-player-profile-v1', JSON.stringify({ id: bob }));
    localStorage.setItem('qk-player-token-v1', 'bob legacy credential');
    if (receipt) localStorage.setItem('qk-deletion-receipt-v1', JSON.stringify({ receipt, playerId: alice }));
    if (!archive) return;
    await new Promise((resolve, reject) => {
      const opening = indexedDB.open('quiet-knight-move-archive-v1', 1);
      opening.onupgradeneeded = () => { const games = opening.result.createObjectStore('games', { keyPath: 'key' }); games.createIndex('owner', 'owner'); };
      opening.onerror = () => reject(opening.error);
      opening.onsuccess = () => {
        const db = opening.result, tx = db.transaction('games', 'readwrite');
        for (const owner of [alice, bob]) tx.objectStore('games').put({ key: JSON.stringify([owner, 'game']), owner, example: 'synthetic' });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      };
    });
  }, { alice, bob, receipt, archive });
}

async function localState(page) {
  return page.evaluate(async ({ alice, bob }) => {
    const owners = await new Promise((resolve, reject) => {
      const opening = indexedDB.open('quiet-knight-move-archive-v1', 1);
      opening.onerror = () => reject(opening.error);
      opening.onsuccess = () => {
        const db = opening.result;
        if (!db.objectStoreNames.contains('games')) { db.close(); resolve(null); return; }
        const request = db.transaction('games', 'readonly').objectStore('games').getAll();
        request.onsuccess = () => { db.close(); resolve(request.result.map(row => row.owner).sort()); };
        request.onerror = () => { db.close(); reject(request.error); };
      };
    });
    return { owners, alice: localStorage.getItem('qk-local-save-v1:' + alice), history: localStorage.getItem('qk-recent-games-v1:' + alice), bob: localStorage.getItem('qk-local-save-v1:' + bob), guest: localStorage.getItem('qk-local-save-v1:guest'), appearance: localStorage.getItem('qk-play-preferences-v1'), activeCredential: localStorage.getItem('qk-player-token-v1'), receipt: JSON.parse(localStorage.getItem('qk-deletion-receipt-v1') || 'null') };
  }, { alice, bob });
}

test('lost deletion response is recovered by confirmed status and the post-unmount sweep', async ({ page }) => {
  let deletionRequests = 0, serverStatus = 'pending';
  await page.route('**/players/login', route => route.fulfill({ json: { player: { id: alice, handle: 'DeleteAlice', registered: true } } }));
  await page.route('**/players/me/delete', route => { deletionRequests++; return route.abort('failed'); });
  await page.route('**/players/deletion-status', route => route.fulfill({ json: { status: serverStatus } }));
  await page.goto(pageUrl);
  await seed(page);
  await page.locator('#handle').fill('DeleteAlice');
  await page.locator('#password').fill('synthetic-password');
  await page.locator('#confirm-handle').fill('DeleteAlice');
  await page.locator('#acknowledge').check();
  await page.locator('#delete-button').click();
  await expect(page.locator('#request-message')).toContainText('Consulte o comprovante');
  expect((await localState(page)).alice).toBe('alice save', 'A lost response must not be treated as a confirmed deletion');
  await page.locator('#status-button').click();
  await expect(page.locator('#request-message')).toContainText('Dados locais deste perfil removidos');
  const recovered = await localState(page);
  expect(recovered.alice).toBeNull(); expect(recovered.history).toBeNull();
  expect(recovered.owners).toEqual([bob]);
  expect(recovered.bob).toBe('bob save'); expect(recovered.guest).toBe('guest save');
  expect(recovered.appearance).toBe('appearance'); expect(recovered.activeCredential).toBe('bob legacy credential');
  expect(recovered.receipt.localCleanupComplete).toBe(true);
  // Model a queued application write that finishes before navigation/unmount.
  await page.evaluate(alice => localStorage.setItem('qk-recent-games-v1:' + alice, 'late local write'), alice);
  serverStatus = 'completed';
  await page.reload();
  await expect(page.locator('#status')).toContainText('Exclusão concluída');
  await expect(page.locator('#request-message')).toContainText('Dados locais deste perfil removidos');
  expect((await localState(page)).history).toBeNull();
  expect(deletionRequests).toBe(1, 'Recovery must query status, not repeat the irreversible request');
});

test('fresh-browser cleanup initializes a usable archive instead of poisoning version one', async ({ page }) => {
  await page.route('**/players/deletion-status', route => route.fulfill({ json: { status: 'completed' } }));
  await page.goto(pageUrl);
  await seed(page, { receipt: savedReceipt, archive: false });
  await page.reload();
  await expect(page.locator('#request-message')).toContainText('Dados locais deste perfil removidos');
  const usable = await page.evaluate(async bob => new Promise((resolve, reject) => {
    const opening = indexedDB.open('quiet-knight-move-archive-v1', 1);
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      if (!db.objectStoreNames.contains('games')) { db.close(); resolve(false); return; }
      const tx = db.transaction('games', 'readwrite'), games = tx.objectStore('games');
      if (!games.indexNames.contains('owner')) { db.close(); resolve(false); return; }
      games.put({ key: 'future-game', owner: bob });
      tx.oncomplete = () => { db.close(); resolve(true); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }), bob);
  expect(usable).toBe(true);
  expect((await localState(page)).owners).toEqual([bob]);
});

test('missing or manually entered different receipt never removes another saved profile', async ({ page }) => {
  await page.route('**/players/deletion-status', route => route.request().postDataJSON().receipt === savedReceipt ? route.fulfill({ status: 404, json: { error: 'not found' } }) : route.fulfill({ json: { status: 'completed' } }));
  await page.goto(pageUrl);
  await seed(page, { receipt: savedReceipt });
  await page.reload();
  await expect(page.locator('#status')).toContainText('Comprovante não encontrado');
  expect((await localState(page)).alice).toBe('alice save');
  await page.locator('#receipt').fill('Z'.repeat(43));
  await page.locator('#status-button').click();
  await expect(page.locator('#status')).toContainText('Exclusão concluída');
  const state = await localState(page);
  expect(state.alice).toBe('alice save'); expect(state.history).toBe('alice history');
  expect(state.owners).toEqual([alice, bob]); expect(state.receipt.receipt).toBe(savedReceipt);
});
