// SRS-3 hardening model (Option B). Covers FR-4.7 (start-up ordering), FR-4.9/FR-4.14 (sticky
// checker, sync-time cap, late callbacks), FR-4.13 (deny-list, revoked proxy), FR-5.1/5.2
// (undo block vs. shape creation), FR-5.3 (ledger rollback with reported failures);
// FR-5.4 (a second page: the user's layer is kept); AC-11, AC-12, AC-13, AC-15 at the logic level.
// The G_* vals are guards. All are true in the product model. Flipping one to false is the
// non-vacuity "mutant": the matching invariant must then be violated (see SRS-3 section 15).
module srs3_hardening {
  val G_ORDER  = true   // FR-4.7: private refs are kept BEFORE globals are deleted
  val G_GATE   = true   // FR-4.7: no script starts before hardening finished
  val G_STICKY = true   // FR-4.14: tripped checker keeps throwing
  val G_SYNCCAP = true  // FR-4.14: continuous sync time trips the checker at the cap
  val G_LATE   = true   // FR-4.9/4.7: callbacks outside a live, untripped run are rejected
  val G_DENY   = true   // FR-4.13: blocked members never execute
  val G_REVOKE = true   // FR-4.13: proxy revoked when run ends
  val G_LIST = true     // FR-5.4: a page the run opens is listed before the run draws there
  val G_REPORT = true   // FR-5.3: failed deletions are reported as rollbackFailures

  val MAX_RUNS = 2
  val MAX_CALLS = 3
  val SYNC_CAP = 2
  val MAX_TIMERS = 2
  val N_MEMBERS = 5            // members 0..4; 0,1,2 are blocked, 3,4 allowed
  def blocked(m: int): bool = m < 3

  type S = {
    stage: int, refs: bool, globalsPresent: bool,
    phase: str,                 // idle | running | ended
    runs: int, tripped: bool, failed: bool, undoOpen: bool, revoked: bool,
    calls: int, callsAfterTrip: int, syncTime: int, pending: int,
    ledger: int, remaining: int, shapesOutsideUndo: int,
    rollbackDone: bool, rollbackFailures: int,
    blockedExec: int, accessAfterEnd: int,
    otherPage: bool, holdsUser: bool, userLost: bool,   // FR-5.4: a second page with a layer of the user
  }
  var s: S

  action init = s' = {
    stage: 0, refs: false, globalsPresent: true, phase: "idle", runs: 0, tripped: false,
    failed: false, undoOpen: false, revoked: false, calls: 0, callsAfterTrip: 0, syncTime: 0,
    pending: 0, ledger: 0, remaining: 0, shapesOutsideUndo: 0, rollbackDone: false,
    rollbackFailures: 0, blockedExec: 0, accessAfterEnd: 0,
    otherPage: false, holdsUser: false, userLost: false,
  }

  // ---- FR-4.7 start-up phases
  action keepRefs = all { s.stage == 0, s' = { ...s, stage: 1, refs: true } }
  action deleteGlobals = all {
    s.stage == 1 or (not(G_ORDER) and s.stage == 0),
    s' = { ...s, stage: 2, globalsPresent: false },
  }
  action freezeVerify = all { s.stage == 2, s' = { ...s, stage: 3 } }

  action start = all {
    s.phase != "running", s.runs < MAX_RUNS,
    s.stage == 3 or not(G_GATE),
    s' = { ...s, phase: "running", runs: s.runs + 1, undoOpen: true, tripped: false, failed: false,
           revoked: false, calls: 0, callsAfterTrip: 0, syncTime: 0, pending: 0, ledger: 0,
           remaining: 0, shapesOutsideUndo: 0, rollbackDone: false, rollbackFailures: 0,
           blockedExec: 0, accessAfterEnd: 0, otherPage: false, holdsUser: false, userLost: false },
  }

  // host call: the checker runs first; sticky => nothing executes once tripped (FR-4.9/4.14)
  action hostCall = all {
    s.phase == "running", s.calls < MAX_CALLS,
    s.tripped implies not(G_STICKY),
    nondet creates = Set(true, false).oneOf()
    s' = { ...s, calls: s.calls + 1,
           callsAfterTrip: if (s.tripped) s.callsAfterTrip + 1 else s.callsAfterTrip,
           ledger: if (creates) s.ledger + 1 else s.ledger,
           remaining: if (creates) s.remaining + 1 else s.remaining },
  }
  // budget / timeout trips (a script may catch the error and keep going)
  action trip = all { s.phase == "running", not(s.tripped), s' = { ...s, tripped: true } }
  // synchronous work between awaits; the checker trips at the cap
  action syncWork = all {
    s.phase == "running", s.tripped implies not(G_STICKY), s.syncTime < SYNC_CAP + 2,
    s' = { ...s, syncTime: s.syncTime + 1,
           tripped: s.tripped or (G_SYNCCAP and s.syncTime + 1 >= SYNC_CAP) },
  }
  action yieldAwait = all { s.phase == "running", s' = { ...s, syncTime: 0 } }
  action registerTimer = all {
    s.phase == "running", not(s.tripped), s.pending < MAX_TIMERS,
    s' = { ...s, pending: s.pending + 1 },
  }

  // FR-5.4: an api call opens the other page; the script may then move the user's layer there
  // into a shape it made
  action openOther = all { s.phase == "running", not(s.otherPage), s' = { ...s, otherPage: true } }
  action takeUser = all {
    s.phase == "running", s.otherPage, s.ledger > 0, not(s.tripped),
    s' = { ...s, holdsUser: true },
  }

  // every exit path: undo closed, proxy revoked (FR-5.2, FR-4.13)
  action finish(failedNow: bool): bool = all {
    s.phase == "running",
    s' = { ...s, phase: "ended", undoOpen: false, failed: failedNow or s.tripped, revoked: G_REVOKE },
  }
  action finishOk = finish(false)
  action finishFail = finish(true)

  // a timer/callback fires: accepted only inside a live, untripped run
  action callback = all {
    s.pending > 0, s.phase != "idle",
    val live = s.phase == "running" and not(s.tripped)
    val accepted = live or not(G_LATE)
    s' = { ...s, pending: s.pending - 1,
           ledger: if (accepted and s.phase == "running") s.ledger + 1 else s.ledger,
           remaining: if (accepted) s.remaining + 1 else s.remaining,
           shapesOutsideUndo: if (accepted and not(s.undoOpen)) s.shapesOutsideUndo + 1 else s.shapesOutsideUndo,
           callsAfterTrip: if (accepted and s.tripped) s.callsAfterTrip + 1 else s.callsAfterTrip },
  }

  // script touches member m of the penpot proxy (also after the run if it kept a reference)
  action access = all {
    s.phase != "idle",
    nondet m = 0.to(N_MEMBERS - 1).oneOf()
    s' = { ...s,
      blockedExec: if (blocked(m) and not(G_DENY)) s.blockedExec + 1 else s.blockedExec,
      accessAfterEnd: if (not(blocked(m)) and s.phase == "ended" and not(s.revoked)) s.accessAfterEnd + 1 else s.accessAfterEnd },
  }

  // FR-5.3 rollback (onError: 'rollback'): delete ledger shapes after the block is closed
  action rollback = all {
    s.phase == "ended", s.failed, not(s.rollbackDone), s.ledger > 0,
    nondet fails = 0.to(s.remaining).oneOf()
    // the shape that holds the user's layer is kept and reported, unless the layer counts as made
    // by the script, which it does when the opened page was not listed
    val kept = s.holdsUser and G_LIST
    all {
      not(kept) or fails > 0,
      s' = { ...s, rollbackDone: true, remaining: fails,
             rollbackFailures: if (G_REPORT) fails else 0, userLost: s.holdsUser and not(kept) },
    }
  }

  action step = any { keepRefs, deleteGlobals, freezeVerify, start, hostCall, trip, syncWork,
                      yieldAwait, registerTimer, finishOk, finishFail, callback, access, rollback,
                      openOther, takeUser }

  val hardeningFirst   = s.phase != "idle" implies (s.stage == 3 and not(s.globalsPresent))   // FR-4.7, AC-11
  val refsBeforeDelete = not(s.globalsPresent) implies s.refs                                   // FR-4.7
  val noWorkAfterTrip  = s.callsAfterTrip == 0                                                  // FR-4.9/4.14, AC-13
  val syncCapHolds     = s.syncTime <= SYNC_CAP                                                 // FR-4.14, AC-13
  val noLateShapes     = s.shapesOutsideUndo == 0                                               // FR-4.9, FR-5.1/5.2, AC-13/15
  val undoMatchesRun   = (s.phase == "running") == s.undoOpen                                   // FR-5.1/5.2, AC-15
  val denyListHolds    = s.blockedExec == 0                                                     // FR-4.13, AC-12
  val proxyRevoked     = s.accessAfterEnd == 0                                                  // FR-4.13, FR-4.14
  val rollbackSound    = s.rollbackDone implies (s.remaining == s.rollbackFailures and s.failed)  // FR-5.3
  val userLayerKept    = not(s.userLost)                                                        // FR-5.4
  val all_inv = userLayerKept and hardeningFirst and refsBeforeDelete and noWorkAfterTrip and syncCapHolds
                and noLateShapes and undoMatchesRun and denyListHolds and proxyRevoked and rollbackSound

  // witness runs: the guarded paths are actually reachable (liveness-style non-vacuity)
  run lateRejectedReachable = init.then(keepRefs).then(deleteGlobals).then(freezeVerify).then(start)
    .then(registerTimer).then(finishOk).then(callback).then(all { assert(s.shapesOutsideUndo == 0 and s.pending == 0), step })
}
