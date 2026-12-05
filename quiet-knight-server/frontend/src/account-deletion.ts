export const DELETION_RECEIPT_KEY = 'qk-deletion-receipt-v1';
export type DeletionReceipt = { receipt: string; playerId: string; localCleanupIncomplete?: boolean };

export function newDeletionReceipt(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function readDeletionReceipt(): DeletionReceipt | null {
  try {
    const value = JSON.parse(localStorage.getItem(DELETION_RECEIPT_KEY) || 'null');
    return value && /^[A-Za-z0-9_-]{43}$/.test(value.receipt) && /^[a-f0-9-]{36}$/.test(value.playerId) ? value : null;
  } catch { return null; }
}

// Restrict removal to the deleted profile. Guest saves, other profiles and
// device appearance settings are deliberately outside this list.
export function removeAccountLocalStorage(playerId: string, storage: Storage = localStorage): void {
  if (!/^[a-f0-9-]{36}$/.test(playerId)) throw new Error('Invalid account identity');
  const prefixes = ['qk-local-save-v1:', 'qk-local-table-id-v1:', 'qk-recent-games-v1:', 'qk-study-v2:', 'qk-scoreboard-rival-v1:', 'qk-scoreboard-pin-v1:'];
  const owned = prefixes.map(prefix => prefix + playerId);
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((key): key is string => key !== null);
  for (const key of keys) if (owned.some(base => key === base || key.startsWith(base + ':'))) storage.removeItem(key);
  for (const key of ['qk-player-token-v1', 'qk-player-profile-v1', 'qk-player-active-v1']) storage.removeItem(key);
}
