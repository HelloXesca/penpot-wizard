// Code-mode engine status for the UI and agent wiring (SRS-3 FR-7.3, AC-9).
//
// $codeModeStatus = {
//   engines: { [engineId]: { ok, reason?, caps?, checkedAt } },   last probe result per engine
//   lastFallback: { from, to, reason?, at } | null,                 last engine fallback
//                                                                  (to: 'classic' when no engine is usable)
//   available: boolean,                                             some engine probed ok
// }
// WP-1.8 re-initialises agents when this changes.

import { atom } from 'nanostores';

const initial = () => ({ engines: {}, lastFallback: null, available: false });

export const $codeModeStatus = atom(initial());

const anyOk = (engines) => Object.values(engines).some((e) => e && e.ok === true);

/** Record a probe result. Only publishes when something changed (avoids agent re-init churn). */
export function recordProbe(engineId, result, at = Date.now()) {
  const prev = $codeModeStatus.get();
  const old = prev.engines[engineId];
  const entry = { ok: result?.ok === true, checkedAt: at };
  if (result?.reason) entry.reason = String(result.reason);
  if (result?.caps && typeof result.caps === 'object') entry.caps = result.caps;
  if (old && old.ok === entry.ok && old.reason === entry.reason) return;
  const engines = { ...prev.engines, [engineId]: entry };
  $codeModeStatus.set({ ...prev, engines, available: anyOk(engines) });
}

export function recordFallback(fallback, at = Date.now()) {
  if (!fallback) return;
  const prev = $codeModeStatus.get();
  const old = prev.lastFallback;
  if (old && old.from === fallback.from && old.to === fallback.to && old.reason === fallback.reason) return;
  $codeModeStatus.set({ ...prev, lastFallback: { ...fallback, at } });
}

export function resetCodeModeStatus() {
  $codeModeStatus.set(initial());
}
