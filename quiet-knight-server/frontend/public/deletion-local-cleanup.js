// A status receipt can recover a lost deletion response. Never infer the owner
// from a manually entered receipt: only the exact locally saved pair is scoped
// to this device's data. Run every time, including after an earlier successful
// sweep, because the application may have finished a pending write before it
// unmounted and navigated to the status page.
export async function recoverLocalDeletion({ receipt, status, saved, removeLocalProfile, persist }) {
  if (!['pending', 'completed'].includes(status) || !/^[A-Za-z0-9_-]{43}$/.test(receipt || '') ||
      saved?.receipt !== receipt || !/^[a-f0-9-]{36}$/.test(saved?.playerId || ''))
    return { matched: false, saved };
  let incomplete = false;
  try { await removeLocalProfile(saved.playerId); } catch { incomplete = true; }
  const updated = { ...saved, localCleanupComplete: !incomplete, localCleanupIncomplete: incomplete };
  try { await persist(updated); } catch {
    updated.localCleanupComplete = false;
    updated.localCleanupIncomplete = true;
  }
  return { matched: true, saved: updated };
}
