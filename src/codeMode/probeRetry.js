// Retry the script-engine probe until it succeeds (SRS-3 FR-7.3, section 16.10).
//
// PUBLIC API
//   PROBE_RETRY_DELAYS_MS   wait before retry 1, 2, ...; the last value repeats
//   createProbeRetry({ probe, setTimer?, clearTimer?, delays? })
//     -> { start(), stop(), isRunning(), attempts() }
//       probe()   async; resolves to { ok } (a throw or a missing result counts as a failure).
//                 It must not serve a cached failure: the caller invalidates its cache first.
//       start()   runs a probe now unless a loop is already running; after a failure, schedules
//                 the next probe. Stops after the first success.
//       stop()    cancels a scheduled retry (the probe in flight, if any, finishes but does not reschedule).
//
// Before this, a failed first probe was never repeated: agents stayed on the classic tools and the
// "Code mode is unavailable" notice stayed until the model changed or the plugin was reopened.

import { PROBE_RETRY_MS } from './config.js';

/** A quick first retry for a plugin that is still loading, then one probe per PROBE_RETRY_MS. */
export const PROBE_RETRY_DELAYS_MS = Object.freeze([5_000, 15_000, PROBE_RETRY_MS]);

export function createProbeRetry({
  probe,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (t) => clearTimeout(t),
  delays = PROBE_RETRY_DELAYS_MS,
} = {}) {
  if (typeof probe !== 'function') throw new TypeError('createProbeRetry: probe must be a function');
  let running = false;
  let timer = null;
  let failures = 0;
  let count = 0;
  let generation = 0;

  const delayFor = (n) => delays[Math.min(n, delays.length - 1)];

  async function attempt(gen) {
    timer = null;
    count += 1;
    let ok = false;
    try {
      const r = await probe();
      ok = r?.ok === true;
    } catch {
      ok = false;
    }
    if (gen !== generation) return; // stopped (or restarted) while the probe was in flight
    if (ok) {
      running = false;
      failures = 0;
      return;
    }
    timer = setTimer(() => attempt(gen), delayFor(failures));
    failures += 1;
  }

  return {
    start() {
      if (running) return;
      running = true;
      generation += 1;
      failures = 0;
      attempt(generation);
    },
    stop() {
      generation += 1;
      running = false;
      if (timer !== null) clearTimer(timer);
      timer = null;
    },
    isRunning: () => running,
    attempts: () => count,
  };
}
