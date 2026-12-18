// SRS-3 section 16.10: the script-engine probe is retried until it succeeds.
// Models src/codeMode/probeRetry.js (createProbeRetry) as used by src/stores/agentsStore.js.
// Covers FR-7.3 (classic fallback while no engine is reachable, and leaving it once one is).
//
// Simplifications: timer delays are abstract (a scheduled retry fires at some later step);
// the plugin's readiness flips nondeterministically; once available, the engine stays available
// (agentsStore only probes while $codeModeStatus.available is false).
//
// Check: npm run test:formal:srs3-probe
//   quint typecheck specs/quint/srs3_probe_retry.qnt
//   quint run specs/quint/srs3_probe_retry.qnt --invariant=all_inv --max-samples=5000 --max-steps=30
//   quint verify specs/quint/srs3_probe_retry.qnt --invariant=all_inv --max-steps=12
// Witness (expected to be VIOLATED, showing recovery after a failed probe is reachable):
//   quint run specs/quint/srs3_probe_retry.qnt --invariant=w_recover --max-samples=5000 --max-steps=30
// Mutant: set RETRY = false (the old behaviour) and all_inv is violated (inv_noStuckLoop).
module srs3_probe_retry {
  // false = the pre-fix code: a failed probe schedules nothing
  pure val RETRY = true
  pure val MAX_STALE = 2

  var running: bool      // createProbeRetry loop active
  var timer: bool        // a retry is scheduled
  var live: int          // probes in flight whose result the loop will act on (0..1)
  var stale: int         // probes in flight after stop(); their result is ignored by the loop
  var available: bool    // $codeModeStatus.available
  var ready: bool        // the plugin would answer SCRIPT_CAPS ok right now
  var failedOnce: bool   // some probe has failed (for the witness)

  action init = all {
    running' = false, timer' = false, live' = 0, stale' = 0,
    available' = false, failedOnce' = false,
    nondet r = Set(true, false).oneOf()
    ready' = r,
  }

  // agentsStore.triggerEngineProbe: only while unavailable; start() is a no-op while running.
  action start = all {
    not(available), not(running),
    running' = true, live' = live + 1,
    timer' = timer, stale' = stale, available' = available, ready' = ready, failedOnce' = failedOnce,
  }

  // The loop's own probe returns.
  action probeReturns = all {
    live == 1,
    live' = 0,
    stale' = stale,
    ready' = ready,
    if (ready) all {
      available' = true, running' = false, timer' = timer, failedOnce' = failedOnce,
    } else all {
      available' = available, running' = running, timer' = RETRY, failedOnce' = true,
    },
  }

  // A probe started before stop() returns: the registry still records it, the loop ignores it.
  action staleReturns = all {
    stale > 0,
    stale' = stale - 1,
    available' = (available or ready),
    failedOnce' = (failedOnce or not(ready)),
    running' = running, timer' = timer, live' = live, ready' = ready,
  }

  // The scheduled retry fires.
  action timerFires = all {
    timer,
    timer' = false, live' = 1,
    running' = running, stale' = stale, available' = available, ready' = ready, failedOnce' = failedOnce,
  }

  action stop = all {
    stale + live <= MAX_STALE,
    running' = false, timer' = false, live' = 0, stale' = stale + live,
    available' = available, ready' = ready, failedOnce' = failedOnce,
  }

  action pluginChanges = all {
    ready' = not(ready),
    running' = running, timer' = timer, live' = live, stale' = stale,
    available' = available, failedOnce' = failedOnce,
  }

  action step = any { start, probeReturns, staleReturns, timerFires, stop, pluginChanges }

  // At most one probe the loop acts on (no parallel loops).
  val inv_singleLive = live >= 0 and live <= 1
  // A retry is only scheduled by a running loop, and never while its probe is in flight.
  val inv_timerOnlyWhenRunning = timer implies running
  val inv_noDoubleActivity = not(timer and live == 1)
  // The bug: a running loop with nothing in flight and nothing scheduled never probes again.
  val inv_noStuckLoop = running implies (timer or live == 1)
  // Success ends the loop: nothing is scheduled once the engine is available and the loop stopped.
  val inv_doneIsQuiet = (available and not(running)) implies not(timer)
  val inv_staleBounded = stale >= 0 and stale <= MAX_STALE

  val all_inv = and {
    inv_singleLive, inv_timerOnlyWhenRunning, inv_noDoubleActivity,
    inv_noStuckLoop, inv_doneIsQuiet, inv_staleBounded,
  }

  // Witness: a failed probe followed by availability (expected violated = reachable).
  val w_recover = not(failedOnce and available)
}
