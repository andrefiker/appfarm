import { recoverLocalDeletion } from './deletion-local-cleanup.js';
const RECEIPT_KEY = 'qk-deletion-receipt-v1';
const element = id => document.getElementById(id);
const value = id => element(id).value;
const tell = (id, message) => { element(id).textContent = message; };
let saved;
try { saved = JSON.parse(localStorage.getItem(RECEIPT_KEY) || 'null'); } catch {}
if (saved && /^[A-Za-z0-9_-]{43}$/.test(saved.receipt)) element('receipt').value = saved.receipt;

async function request(path, body) {
  const response = await fetch(path, { method: 'POST', credentials: 'include', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(response.status === 401 ? 'Não foi possível confirmar as credenciais. Confira o Knight ID e a senha.' : response.status === 429 ? 'Muitas tentativas. Aguarde antes de tentar novamente.' : response.status === 404 ? 'Comprovante não encontrado ou expirado. Não presuma que a exclusão foi concluída.' : response.status >= 500 ? 'Serviço indisponível. Consulte o andamento antes de tentar novamente.' : data?.error || 'A solicitação não foi aceita.');
    error.status = response.status;
    throw error;
  }
  if (!data) throw new Error('Não foi possível confirmar a resposta do servidor.');
  return data;
}

function newReceipt() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function removeLocalProfile(playerId) {
  const prefixes = ['qk-local-save-v1:', 'qk-local-table-id-v1:', 'qk-recent-games-v1:', 'qk-study-v2:', 'qk-scoreboard-rival-v1:', 'qk-scoreboard-pin-v1:'].map(prefix => prefix + playerId);
  for (const key of Object.keys(localStorage)) if (prefixes.some(base => key === base || key.startsWith(base + ':'))) localStorage.removeItem(key);
  // A different profile may have signed in since the deletion request. Its
  // legacy credential must not be erased by this receipt's recovery sweep.
  let activeProfile;
  try { activeProfile = JSON.parse(localStorage.getItem('qk-player-profile-v1') || 'null'); } catch {}
  if (activeProfile?.id === playerId)
    for (const key of ['qk-player-token-v1','qk-player-profile-v1','qk-player-active-v1']) localStorage.removeItem(key);
  await new Promise((resolve, reject) => {
    const opening = indexedDB.open('quiet-knight-move-archive-v1', 1);
    opening.onupgradeneeded = () => {
      const games = opening.result.createObjectStore('games', { keyPath: 'key' });
      games.createIndex('owner', 'owner');
    };
    opening.onerror = () => reject(new Error('Arquivo local indisponível.'));
    opening.onblocked = () => reject(new Error('Feche outras abas do Quiet Knight.'));
    opening.onsuccess = () => {
      const db = opening.result;
      if (!db.objectStoreNames.contains('games')) { db.close(); reject(new Error('Arquivo local não reconhecido.')); return; }
      const tx = db.transaction('games', 'readwrite');
      const cursor = tx.objectStore('games').index('owner').openCursor(IDBKeyRange.only(playerId));
      cursor.onsuccess = () => { if (cursor.result) { cursor.result.delete(); cursor.result.continue(); } };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = tx.onabort = () => { db.close(); reject(new Error('Arquivo local não removido.')); };
    };
  });
}

async function status() {
  element('status-button').disabled = true;
  try {
    const checkedReceipt = value('receipt').trim();
    const data = await request('/players/deletion-status', { receipt: checkedReceipt });
    if (data.status === 'completed') tell('status', 'Exclusão concluída no serviço ativo. O cadastro, as credenciais e os dados vinculados descritos acima foram removidos. Cópias em outros dispositivos e arquivos exportados precisam ser removidos lá.');
    else if (data.status === 'pending') tell('status', data.retrying ? 'Solicitação aceita; a conta está desativada. Houve uma interrupção no processamento e o servidor tentará novamente. A exclusão ainda não foi concluída.' : 'Solicitação aceita; a conta está desativada. A remoção dos dados está pendente. Consulte novamente para confirmar a conclusão.');
    else throw new Error('Estado de exclusão não reconhecido.');
    // This runs only after a confirmed response. A 404, failed request, or a
    // manually entered receipt for another account never removes local data.
    let currentSaved;
    try { currentSaved = JSON.parse(localStorage.getItem(RECEIPT_KEY) || 'null'); } catch {}
    const recovery = await recoverLocalDeletion({ receipt: checkedReceipt, status: data.status, saved: currentSaved, removeLocalProfile,
      persist: updated => {
        const latest = JSON.parse(localStorage.getItem(RECEIPT_KEY) || 'null');
        if (latest?.receipt === checkedReceipt && latest.playerId === updated.playerId)
          localStorage.setItem(RECEIPT_KEY, JSON.stringify(updated));
      } });
    if (recovery.matched) {
      saved = recovery.saved;
      if (saved.localCleanupIncomplete) tell('request-message', 'A solicitação foi aceita, mas não foi possível confirmar a limpeza dos dados locais. Feche outras abas e consulte novamente para tentar a limpeza, ou remova os dados do Quiet Knight neste dispositivo depois de guardar seu comprovante.');
      else tell('request-message', 'Dados locais deste perfil removidos deste navegador. Os dados de outros perfis foram preservados.');
    }
  } catch (error) { tell('status', error.message || 'Falha de conexão. Consulte novamente; não repita a exclusão sem verificar o andamento.'); }
  finally { element('status-button').disabled = false; }
}

element('delete-form').addEventListener('submit', async event => {
  event.preventDefault();
  element('delete-button').disabled = true;
  tell('request-message', 'Confirmando sua identidade…');
  let accepted = false;
  try {
    const login = await request('/players/login', { handle: value('handle').trim(), password: value('password') });
    if (!login.player?.registered || value('confirm-handle') !== login.player.handle) throw new Error('Digite o Knight ID exatamente como cadastrado para confirmar.');
    const receipt = newReceipt();
    saved = { receipt, playerId: login.player.id };
    // Persist first, so a lost response never forces a blind repeat.
    localStorage.setItem(RECEIPT_KEY, JSON.stringify(saved));
    element('receipt').value = receipt;
    const data = await request('/players/me/delete', { password: value('password'), confirm_handle: value('confirm-handle'), receipt });
    if (data.status !== 'pending') throw new Error('Consulte o comprovante para verificar se a solicitação foi aceita.');
    accepted = true;
    try { await removeLocalProfile(saved.playerId); } catch { saved.localCleanupIncomplete = true; }
    try { localStorage.setItem(RECEIPT_KEY, JSON.stringify(saved)); } catch {}
    tell('request-message', 'Solicitação aceita. A conta foi desativada. Guarde o comprovante e consulte o andamento até aparecer a confirmação de conclusão.');
    await status();
  } catch (error) { tell('request-message', (error.message || 'Falha de conexão.') + (element('receipt').value ? ' Consulte o comprovante antes de tentar novamente.' : '')); }
  finally { element('password').value = ''; element('delete-button').disabled = accepted; }
});

element('status-form').addEventListener('submit', event => { event.preventDefault(); void status(); });
element('recover-form').addEventListener('submit', async event => {
  event.preventDefault(); element('recover-button').disabled = true;
  try {
    const data = await request('/players/recover', { handle: value('recover-handle'), recovery_code: value('recover-code'), password: value('recover-password') });
    tell('recover-message', 'Acesso recuperado. Use a nova senha no formulário de exclusão. Se decidir manter a conta, guarde este novo código de recuperação: ' + data.recovery_code);
  } catch (error) { tell('recover-message', error.message || 'Não foi possível recuperar o acesso.'); }
  finally { element('recover-code').value = ''; element('recover-password').value = ''; element('recover-button').disabled = false; }
});
if (element('receipt').value) void status();
