// SRS-3 orchestration model. Covers FR-1.3 (UI mutex, queue, Busy after the wait), FR-6.1 and
// FR-7.3 (engine selection matrix auto/plugin/quickjs, probe status, fallback record), FR-5.1 to
// FR-5.3 for engine A (QuickJS: SCRIPT_BEGIN/SCRIPT_END, watchdog, rollback after close, newest
// first), AC-5, AC-6, AC-8 (undo and cancel), AC-9 (engine fallback).
// Sources modelled: src/codeMode/runScript.js (runScript, createMutex),
// src/codeMode/engines/selectEngine.js, src/codeMode/status.js,
// src/plugin/script/undoSession.js, src/codeMode/engines/quickjsEngine.js,
// src/codeMode/engines/pluginEngine.js (SCRIPT_ABORT at most once).
// The G_* vals are guards. All are true in the product model. Flipping one to false in a scratch
// copy is the non-vacuity "mutant": the matching invariant must then be violated.
//
// Abstractions: 2 runs, 3 shape ids, wait of 2 abstract ticks (stand-in for MUTEX_WAIT_MS = 5 s),
// the probe cache is not modelled (every select reads the current probe result), a failed
// SCRIPT_BEGIN is one nondeterministic branch, shape deletion never fails (failures are covered
// in srs3_hardening.qnt), the plugin engine's own undo block is not modelled (scriptRunner.js).
module srs3_orchestration {
  val G_MUTEX    = true   // FR-1.3: a run is granted only when the mutex is free
  val G_BUSY     = true   // FR-1.3: Busy only after the full wait
  val G_RELEASE  = true   // FR-1.3: the mutex is released when no engine is available
  val G_PROBE    = true   // FR-7.3: an engine is chosen only if its probe is ok
  val G_NOFALL   = true   // FR-7.3: an explicit engine preference never falls back
  val G_ORDER    = true   // FR-7.3: auto prefers the plugin engine
  val G_AVAIL    = true   // status.available == some probed engine ok
  val G_RECFB    = true   // FR-7.3/AC-9: a fallback is recorded in the status store
  val G_ABORT1   = true   // pluginEngine: at most one SCRIPT_ABORT per run
  val G_ABORTPLG = true   // SCRIPT_ABORT only from the plugin engine
  val G_SECOND   = true   // a second SCRIPT_BEGIN closes the first open block
  val G_ENDONCE  = true   // SCRIPT_END closes only a block that is still open
  val G_WDONCE   = true   // the watchdog closes only a block that is still open
  val G_CLOSEFIRST = true // rollback deletes only after the block is closed
  val G_ENDCLOSE = true   // SCRIPT_END closes the run block (FR-5.2)
  val G_REV      = true   // rollback deletes in reverse creation order
  val G_RBONLY   = true   // rollback only after a failed run with onError=rollback

  val WAIT = 2
  val RUNS = Set(0, 1)
  val SHAPES = Set(0, 1, 2)
  val ENGINES = Set("plugin", "quickjs")

  // ph: new | waiting | busy | aborted | sel | unavail | running | rolling | done | lost
  var ph: int -> str
  var pref: int -> str          // auto | plugin | quickjs
  var onErr: int -> str         // keep | rollback
  var holder: int               // -1 = mutex free
  var queue: List[int]
  var waited: int -> int
  var pOk: str -> bool          // current probe truth per engine
  var rec: str -> bool          // status.engines[id].ok as last recorded
  var avail: bool               // status.available
  var lastFB: str               // none | plugin>quickjs | plugin>classic
  var eng: int -> str           // selected engine or none
  var selOk: int -> bool        // probe truth for the chosen engine at selection time
  var plAtSel: int -> bool      // plugin probe at selection time
  var fb: int -> str            // none | quickjs | classic
  var fbSeen: int -> str        // lastFB right after the selection
  var aborted: int -> bool
  var abortSent: int -> int
  var started: int -> bool      // SCRIPT_BEGIN attempted (quickjs)
  var begun: int -> int         // blocks opened for the run
  var finished: int -> int      // undoBlockFinish calls for the run
  var openB: int -> bool        // the plugin session map holds the run's block
  var failed: int -> bool
  var ledger: int -> List[int]  // created ids in creation order
  var present: Set[int]
  var used: Set[int]
  var delIdx: int -> int
  var delLog: int -> List[int]
  var delWhileOpen: bool
  var rolledBack: int -> bool

  pure def choose(p: str, pl: bool, qj: bool): str =
    if (p == "plugin") {
      if (pl or not(G_PROBE)) "plugin" else if (not(G_NOFALL) and qj) "quickjs" else "none"
    } else if (p == "quickjs") {
      if (qj or not(G_PROBE)) "quickjs" else "none"
    } else if (G_ORDER) {
      if (pl) "plugin" else if (qj) "quickjs" else "none"
    } else {
      if (qj) "quickjs" else if (pl) "plugin" else "none"
    }

  // release helpers: hand the mutex to the queue head (FIFO) or free it
  def hasQ: bool = queue.length() > 0
  def relHolder: int = if (hasQ) queue.nth(0) else -1
  def relQueue: List[int] = if (hasQ) queue.tail() else queue
  def relPh(r: int, fin: str): int -> str = {
    val p1 = ph.set(r, fin)
    if (hasQ) p1.set(relHolder, "sel") else p1
  }

  action sameP = all { pref' = pref, onErr' = onErr }
  action sameM = all { holder' = holder, queue' = queue, waited' = waited }
  action sameS = all {
    pOk' = pOk, rec' = rec, avail' = avail, lastFB' = lastFB, eng' = eng, selOk' = selOk,
    plAtSel' = plAtSel, fb' = fb, fbSeen' = fbSeen,
  }
  action sameB = all { aborted' = aborted, abortSent' = abortSent }
  action sameU = all { started' = started, begun' = begun, finished' = finished, openB' = openB }
  action sameR = all {
    failed' = failed, ledger' = ledger, present' = present, used' = used, delIdx' = delIdx,
    delLog' = delLog, delWhileOpen' = delWhileOpen, rolledBack' = rolledBack,
  }

  action init = all {
    ph' = RUNS.mapBy(r => "new"), pref' = RUNS.mapBy(r => "auto"), onErr' = RUNS.mapBy(r => "keep"),
    holder' = -1, queue' = List(), waited' = RUNS.mapBy(r => 0),
    pOk' = Map("plugin" -> true, "quickjs" -> true), rec' = Map("plugin" -> false, "quickjs" -> false),
    avail' = false, lastFB' = "none", eng' = RUNS.mapBy(r => "none"), selOk' = RUNS.mapBy(r => true),
    plAtSel' = RUNS.mapBy(r => true), fb' = RUNS.mapBy(r => "none"), fbSeen' = RUNS.mapBy(r => "none"),
    aborted' = RUNS.mapBy(r => false), abortSent' = RUNS.mapBy(r => 0),
    started' = RUNS.mapBy(r => false), begun' = RUNS.mapBy(r => 0), finished' = RUNS.mapBy(r => 0),
    openB' = RUNS.mapBy(r => false),
    failed' = RUNS.mapBy(r => false), ledger' = RUNS.mapBy(r => List()), present' = Set(), used' = Set(),
    delIdx' = RUNS.mapBy(r => 0), delLog' = RUNS.mapBy(r => List()), delWhileOpen' = false,
    rolledBack' = RUNS.mapBy(r => false),
  }

  // runScript step 2: acquire the UI mutex
  action arrive(r: int): bool = {
    nondet p = Set("auto", "plugin", "quickjs").oneOf()
    nondet e = Set("keep", "rollback").oneOf()
    val free = holder == -1 or not(G_MUTEX)
    all {
      ph.get(r) == "new",
      pref' = pref.set(r, p), onErr' = onErr.set(r, e),
      ph' = if (free) ph.set(r, "sel") else ph.set(r, "waiting"),
      holder' = if (free) r else holder,
      queue' = if (free) queue else queue.append(r),
      waited' = waited,
      sameS, sameB, sameU, sameR,
    }
  }

  action tick(r: int): bool = all {
    ph.get(r) == "waiting", waited.get(r) < WAIT,
    waited' = waited.set(r, waited.get(r) + 1), holder' = holder, queue' = queue,
    ph' = ph, sameP, sameS, sameB, sameU, sameR,
  }

  // createMutex: the waiter gives up with 'busy' after waitMs
  action busy(r: int): bool = all {
    ph.get(r) == "waiting",
    waited.get(r) >= WAIT or not(G_BUSY),
    ph' = ph.set(r, "busy"), queue' = queue.select(x => x != r),
    holder' = holder, waited' = waited, sameP, sameS, sameB, sameU, sameR,
  }

  // signal aborts while queued
  action abortWait(r: int): bool = all {
    ph.get(r) == "waiting",
    ph' = ph.set(r, "aborted"), queue' = queue.select(x => x != r),
    holder' = holder, waited' = waited, sameP, sameS, sameB, sameU, sameR,
  }

  // an engine becomes ok or not ok (probe changes)
  action flip(e: str): bool = all {
    pOk' = pOk.set(e, not(pOk.get(e))), rec' = rec, avail' = avail, lastFB' = lastFB, eng' = eng,
    selOk' = selOk, plAtSel' = plAtSel, fb' = fb, fbSeen' = fbSeen,
    ph' = ph, sameP, sameM, sameB, sameU, sameR,
  }

  // runScript step 3: selectEngine + status store
  action pick(r: int): bool = {
    val p = pref.get(r)
    val pl = pOk.get("plugin")
    val qj = pOk.get("quickjs")
    val e = choose(p, pl, qj)
    val probed = if (p == "plugin") Set("plugin") else if (p == "quickjs") Set("quickjs")
                 else if (pl) Set("plugin") else Set("plugin", "quickjs")
    val rec2 = ENGINES.mapBy(k => if (probed.contains(k)) pOk.get(k) else rec.get(k))
    val fbv = if (p == "auto" and e == "quickjs") "quickjs" else if (p == "auto" and e == "none") "classic" else "none"
    val lfb = if (fbv == "quickjs") (if (G_RECFB) "plugin>quickjs" else lastFB)
              else if (fbv == "classic") "plugin>classic" else lastFB
    all {
      ph.get(r) == "sel",
      eng' = eng.set(r, e),
      selOk' = selOk.set(r, if (e == "none") true else pOk.get(e)),
      plAtSel' = plAtSel.set(r, pl),
      rec' = rec2,
      avail' = if (G_AVAIL) (rec2.get("plugin") or rec2.get("quickjs")) else (e != "none"),
      lastFB' = lfb, fb' = fb.set(r, fbv), fbSeen' = fbSeen.set(r, lfb),
      pOk' = pOk,
      ph' = if (e == "none") (if (G_RELEASE) relPh(r, "unavail") else ph.set(r, "unavail")) else ph.set(r, "running"),
      holder' = if (e == "none" and G_RELEASE) relHolder else holder,
      queue' = if (e == "none" and G_RELEASE) relQueue else queue,
      waited' = waited,
      sameP, sameB, sameU, sameR,
    }
  }

  // plugin engine: the run finishes and releases the mutex
  action pluginEnd(r: int): bool = all {
    ph.get(r) == "running", eng.get(r) == "plugin",
    ph' = relPh(r, "done"), holder' = relHolder, queue' = relQueue, waited' = waited,
    sameP, sameS, sameB, sameU, sameR,
  }

  // abort signal while a run executes (may fire repeatedly in the model)
  action abortFire(r: int): bool = {
    val mayAbort = eng.get(r) == "plugin" or not(G_ABORTPLG)
    val send = mayAbort and (abortSent.get(r) == 0 or not(G_ABORT1))
    all {
      ph.get(r) == "running",
      aborted' = aborted.set(r, true),
      abortSent' = abortSent.set(r, if (send) abortSent.get(r) + 1 else abortSent.get(r)),
      ph' = ph, sameP, sameM, sameS, sameU, sameR,
    }
  }

  // quickjs engine: SCRIPT_BEGIN (succeeds, or fails and the run is not grouped)
  action qBegin(r: int): bool = {
    nondet ok = Set(true, false).oneOf()
    all {
      ph.get(r) == "running", eng.get(r) == "quickjs", not(started.get(r)), not(aborted.get(r)),
      started' = started.set(r, true),
      begun' = if (ok) begun.set(r, begun.get(r) + 1) else begun,
      finished' = if (ok) RUNS.mapBy(q => if (G_SECOND and openB.get(q)) finished.get(q) + 1 else finished.get(q)) else finished,
      openB' = if (ok) RUNS.mapBy(q => if (q == r) true else if (G_SECOND) false else openB.get(q)) else openB,
      ph' = ph, sameP, sameM, sameS, sameB, sameR,
    }
  }

  // an abort before SCRIPT_BEGIN skips it (begin only if not aborted)
  action qSkipBegin(r: int): bool = all {
    ph.get(r) == "running", eng.get(r) == "quickjs", not(started.get(r)), aborted.get(r),
    started' = started.set(r, true), begun' = begun, finished' = finished, openB' = openB,
    ph' = ph, sameP, sameM, sameS, sameB, sameR,
  }

  // the script creates a shape (ledger in creation order)
  action qCreate(r: int, s: int): bool = all {
    ph.get(r) == "running", eng.get(r) == "quickjs", started.get(r),
    not(used.contains(s)), ledger.get(r).length() < 3,
    ledger' = ledger.set(r, ledger.get(r).append(s)),
    present' = present.union(Set(s)), used' = used.union(Set(s)),
    failed' = failed, delIdx' = delIdx, delLog' = delLog, delWhileOpen' = delWhileOpen, rolledBack' = rolledBack,
    ph' = ph, sameP, sameM, sameS, sameB, sameU,
  }

  // SCRIPT_END (+ rollback request). The block is closed first.
  action qEnd(r: int): bool = {
    nondet f = Set(true, false).oneOf()
    val fl = aborted.get(r) or f
    val rb = (fl or not(G_RBONLY)) and onErr.get(r) == "rollback" and ledger.get(r).length() > 0
    val closeNow = G_ENDCLOSE and (not(rb) or G_CLOSEFIRST) and (openB.get(r) or not(G_ENDONCE)) and started.get(r)
    all {
      ph.get(r) == "running", eng.get(r) == "quickjs", started.get(r),
      failed' = failed.set(r, fl),
      finished' = if (closeNow and (begun.get(r) > 0 or not(G_ENDONCE))) finished.set(r, finished.get(r) + 1) else finished,
      openB' = if (closeNow) openB.set(r, false) else openB,
      ph' = if (rb) ph.set(r, "rolling") else relPh(r, "done"),
      holder' = if (rb) holder else relHolder,
      queue' = if (rb) queue else relQueue,
      waited' = waited,
      started' = started, begun' = begun,
      sameP, sameS, sameB,
      ledger' = ledger, present' = present, used' = used, delIdx' = delIdx, delLog' = delLog,
      delWhileOpen' = delWhileOpen, rolledBack' = rolledBack,
    }
  }

  // plugin deleteShapes: one shape per step, newest first
  action delStep(r: int): bool = {
    val l = ledger.get(r)
    val i = delIdx.get(r)
    val s = if (G_REV) l.nth(l.length() - 1 - i) else l.nth(i)
    all {
      ph.get(r) == "rolling", i < l.length(),
      present' = present.exclude(Set(s)),
      delLog' = delLog.set(r, delLog.get(r).append(s)),
      delIdx' = delIdx.set(r, i + 1),
      delWhileOpen' = (delWhileOpen or openB.get(r)),
      failed' = failed, ledger' = ledger, used' = used, rolledBack' = rolledBack,
      ph' = ph, sameP, sameM, sameS, sameB, sameU,
    }
  }

  action rollDone(r: int): bool = all {
    ph.get(r) == "rolling", delIdx.get(r) == ledger.get(r).length(),
    ph' = relPh(r, "done"), holder' = relHolder, queue' = relQueue, waited' = waited,
    rolledBack' = rolledBack.set(r, true),
    finished' = if (openB.get(r)) finished.set(r, finished.get(r) + 1) else finished,
    openB' = openB.set(r, false),
    started' = started, begun' = begun,
    failed' = failed, ledger' = ledger, present' = present, used' = used, delIdx' = delIdx,
    delLog' = delLog, delWhileOpen' = delWhileOpen,
    sameP, sameS, sameB,
  }

  // the UI side dies or SCRIPT_END is lost: the run ends, the block stays open (orphan)
  action lost(r: int): bool = all {
    ph.get(r) == "running", eng.get(r) == "quickjs",
    ph' = relPh(r, "lost"), holder' = relHolder, queue' = relQueue, waited' = waited,
    sameP, sameS, sameB, sameU, sameR,
  }

  // watchdog timer of the plugin session (armed while the block is open)
  action watchdog(r: int): bool = all {
    ph.get(r) == "lost", openB.get(r) or not(G_WDONCE),
    finished' = finished.set(r, finished.get(r) + 1), openB' = openB.set(r, false),
    started' = started, begun' = begun,
    ph' = ph, sameP, sameM, sameS, sameB, sameR,
  }

  action step = {
    nondet r = RUNS.oneOf()
    nondet s = SHAPES.oneOf()
    nondet e = ENGINES.oneOf()
    any {
      arrive(r), tick(r), busy(r), abortWait(r), flip(e), pick(r), pluginEnd(r), abortFire(r),
      qBegin(r), qSkipBegin(r), qCreate(r, s), qEnd(r), delStep(r), rollDone(r), lost(r), watchdog(r),
    }
  }

  // ---- invariants ----
  def isHold(p: str): bool = p == "sel" or p == "running" or p == "rolling"
  def isTerm(p: str): bool = p == "done" or p == "lost" or p == "unavail"

  // FR-1.3: one run holds the mutex at a time, and holder agrees with the phases
  val oneRunAtATime = and {
    RUNS.filter(r => isHold(ph.get(r))).size() <= 1,
    holder == -1 or isHold(ph.get(holder)),
    RUNS.forall(r => isHold(ph.get(r)) implies holder == r),
  }
  // FR-1.3: queued runs are waiting, and a free mutex has no queue
  val queueConsistent = and {
    queue.indices().forall(i => ph.get(queue.nth(i)) == "waiting"),
    holder == -1 implies queue.length() == 0,
  }
  // FR-1.3: Busy only after the full wait, and the busy run never ran
  val busyOnlyAfterWait = RUNS.forall(r =>
    ph.get(r) == "busy" implies (waited.get(r) >= WAIT and begun.get(r) == 0 and not(queue.indices().exists(i => queue.nth(i) == r))))
  // FR-1.3: every end of a run releases the mutex
  val endOfRunReleasesMutex = RUNS.forall(r => isTerm(ph.get(r)) implies holder != r)
  // FR-7.3: no engine is chosen when its probe is not ok
  val noFallbackToUnavailable = RUNS.forall(r => eng.get(r) != "none" implies selOk.get(r))
  // FR-7.3: an explicit preference is respected; auto prefers the plugin engine
  val prefRespected = RUNS.forall(r => (eng.get(r) != "none" and pref.get(r) != "auto") implies eng.get(r) == pref.get(r))
  val autoPrefersPlugin = RUNS.forall(r => (pref.get(r) == "auto" and eng.get(r) == "quickjs") implies not(plAtSel.get(r)))
  // FR-7.3 / AC-9: the status store records the fallback and availability
  val fallbackRecorded = RUNS.forall(r => and {
    fb.get(r) == "quickjs" implies fbSeen.get(r) == "plugin>quickjs",
    fb.get(r) == "classic" implies fbSeen.get(r) == "plugin>classic",
  })
  val statusAvailable = (rec.get("plugin") or rec.get("quickjs")) == avail
  // pluginEngine: at most one SCRIPT_ABORT per run, never from the quickjs engine
  val abortAtMostOnce = RUNS.forall(r => abortSent.get(r) <= 1)
  val abortOnlyPlugin = RUNS.forall(r => abortSent.get(r) > 0 implies eng.get(r) == "plugin")
  // FR-5.1/5.2: every begin has exactly one finish; never two open at once
  val undoBlocksBalanced = and {
    RUNS.forall(r => begun.get(r) - finished.get(r) == (if (openB.get(r)) 1 else 0)),
    RUNS.filter(r => openB.get(r)).size() <= 1,
  }
  // FR-5.2: an orphaned block is closed at most once (watchdog, second begin or end)
  val orphanClosedOnce = RUNS.forall(r => finished.get(r) <= 1 and finished.get(r) <= begun.get(r))
  // FR-5.2: a run that finished normally leaves no open block
  val doneClosesBlock = RUNS.forall(r => ph.get(r) == "done" implies not(openB.get(r)))
  // FR-5.3: deletion only after the block is closed
  val rollbackAfterClose = not(delWhileOpen)
  // FR-5.3: newest first; only after failure with onError=rollback; complete when done
  val rollbackReverse = RUNS.forall(r => and {
    delLog.get(r).length() == delIdx.get(r),
    delIdx.get(r) <= ledger.get(r).length(),
    delLog.get(r).indices().forall(i => delLog.get(r).nth(i) == ledger.get(r).nth(ledger.get(r).length() - 1 - i)),
  })
  val rollbackOnlyOnFailure = RUNS.forall(r => delIdx.get(r) > 0 implies (failed.get(r) and onErr.get(r) == "rollback"))
  val rollbackComplete = RUNS.forall(r => rolledBack.get(r) implies ledger.get(r).indices().forall(i => not(present.contains(ledger.get(r).nth(i)))))

  val all_inv = and {
    oneRunAtATime, queueConsistent, busyOnlyAfterWait, endOfRunReleasesMutex,
    noFallbackToUnavailable, prefRespected, autoPrefersPlugin, fallbackRecorded, statusAvailable,
    abortAtMostOnce, abortOnlyPlugin, undoBlocksBalanced, orphanClosedOnce, doneClosesBlock,
    rollbackAfterClose, rollbackReverse, rollbackOnlyOnFailure, rollbackComplete,
  }

  // ---- witnesses: each negation must be VIOLATED, proving the state is reachable ----
  val w_busy = not(RUNS.exists(r => ph.get(r) == "busy"))
  val w_queuedGranted = not(RUNS.exists(r => ph.get(r) == "done" and waited.get(r) > 0))
  val w_fallback = not(RUNS.exists(r => fb.get(r) == "quickjs" and ph.get(r) == "done"))
  val w_unavail = not(RUNS.exists(r => ph.get(r) == "unavail"))
  val w_abortSent = not(RUNS.exists(r => abortSent.get(r) == 1))
  val w_watchdog = not(RUNS.exists(r => ph.get(r) == "lost" and finished.get(r) == 1))
  val w_secondBegin = not(RUNS.exists(r => ph.get(r) == "lost" and finished.get(r) == 1 and begun.get(1 - r) == 1 and openB.get(1 - r)))
  val w_rollback2 = not(RUNS.exists(r => rolledBack.get(r) and ledger.get(r).length() >= 2))
  val w_rollback3 = not(RUNS.exists(r => rolledBack.get(r) and ledger.get(r).length() == 3))
}
