/** Best results, kept in localStorage. Storage can be blocked or full, so every access is guarded. */
const KEY = 'cinderwake.best.v1';
const EMPTY = { wave: 0, kills: 0, earned: 0, time: 0 };

export function loadBest() {
  try {
    const b = JSON.parse(localStorage.getItem(KEY));
    if (b && Number.isFinite(b.wave) && Number.isFinite(b.kills)) return { ...EMPTY, ...b };
  } catch { /* unreadable or blocked: start fresh */ }
  return EMPTY;
}

/** Returns the new best if `run` beats `best` (wave first, then kills), otherwise `best` itself. */
export function saveBest(run, best) {
  if (run.wave < best.wave || (run.wave === best.wave && run.kills <= best.kills)) return best;
  const next = { ...run };
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* the run still counts for this session */ }
  return next;
}
