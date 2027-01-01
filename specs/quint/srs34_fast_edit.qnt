// SRS-34 FR-9 to FR-11: fixes and small edits planned by code on a copy, with at most one decision request.
// FR-9 and FR-10 are built (src/utils/fixRun.js, fixPlan.js, goalEdits.js, src/plugin/planWrite.js). FR-11 is built and
// switched off (src/utils/fastEditRun.js, fastEdit.js, decisionClient.js, fastEditSwitch.js); the turn does not call it
// yet. Three ways in:
//   "fix"   the user or an agent asks to fix the findings (FR-9)
//   "goal"  an agent asks for an edit by goal (FR-10)
//   "edit"  the user's message goes to the decision model first (FR-11)
//
// State: the plan made on a copy of the page, the real page, the decision request, Stop, and who ends up with the work.
//
// The G_* vals are guards, all true in the design. Setting one to false in a scratch copy must violate the invariant
// named beside it. A w_* value must be violated in the unchanged model: the state it denies is reached.
//
// Abstractions: a design is one number, its score (0 is best; FR-9.4 compares layout errors, then warnings, then hints).
// The score after a write is any number, because Penpot may move things the copy does not model. Time, the content of
// questions, and the edits themselves are not modelled. `userRev` counts changes the user makes meanwhile.
module srs34_fast_edit {
  val G_CONSENT = true  // FR-11.9: nothing is sent when the setting is off -> inv_consent
  val G_ONCE    = true  // FR-11.8: at most one decision request per message -> inv_one_request
  val G_SURE    = true  // FR-11.4: an unclear or unsuitable answer is not carried out -> inv_sure
  val G_LATE    = true  // FR-11.6: an answer that comes after the agent took over is ignored -> inv_one_path
  val G_BETTER  = true  // FR-9.4: a step is kept only if the copy gets a better score -> inv_better
  val G_BOUND   = true  // FR-9.4: at most MAX_STEPS changes in a plan -> inv_bounded
  val G_PROTECT = true  // FR-9.3: ignored findings and protected shapes are left alone -> inv_protected
  val G_FRESH   = true  // FR-9.5: nothing is written when the page changed since it was read -> inv_fresh
  val G_REAL    = true  // FR-9.6: a write that did not help on the real page is put back -> inv_real
  val G_MINE    = true  // FR-9.6: but never over a change the user made meanwhile -> inv_mine
  val G_SAFE    = true  // FR-9.4, FR-9.6: no shape is harmed, on the copy and on the real page -> inv_safe
  val G_UNDO    = true  // FR-9.5: all of it is one undo step, closed at the end -> inv_undo
  val G_STOP    = true  // FR-9.8, FR-11.6: after Stop nothing is written -> inv_stop
  val G_BUILT   = true  // FR-11 as built: nothing is sent while fast edits are not built in -> inv_consent
  val G_QUIET   = true  // FR-11.6: after Stop the agent does not get the message, also after a put-back -> inv_stop_quiet

  pure val MAX_SCORE = 6
  pure val MAX_STEPS = 2
  pure val MAX_USER = 2
  pure val KINDS = Set("fix", "goal", "edit")

  var kind: str
  var setting: bool        // "Fast edits" is on
  var built: bool          // the build switch of fast edits is on
  var phase: str           // "idle", "deciding", "planning", "checking", "ended"
  var outcome: str         // "", "applied", "unchanged", "agent", "stopped", "kept" (the user changed it, nothing put back)
  var requests: int
  var pending: bool        // an answer is still on its way
  var good: bool           // the answer is sure and suitable
  var base: int            // score of the copy when it was read
  var sim: int             // score of the copy now
  var steps: int
  var planRev: int         // userRev when the page was read
  var retried: bool
  var score: int           // score of the real page
  var before: int          // score of the real page just before the write
  var writeRev: int        // userRev at the write
  var changed: bool        // our change is on the page
  var undoOpen: bool
  var undoSteps: int
  var stopped: bool
  var userRev: int
  var badWrite: bool       // ghosts: what must never happen
  var protectedHit: bool
  var staleWrite: bool
  var overwrote: bool
  var lateWrite: bool
  var harmKept: bool       // ghost: a step that harms a shape on the copy was kept
  var harmed: bool         // the write left a shape of the real page harmed (brought to an edge, off centre)

  action initWith(k: str, on: bool, b: bool, s: int): bool = all {
    kind' = k, setting' = on, built' = b, phase' = "idle", outcome' = "", requests' = 0, pending' = false, good' = false,
    base' = s, sim' = s, steps' = 0, planRev' = 0, retried' = false, score' = s, before' = s, writeRev' = 0,
    changed' = false, undoOpen' = false, undoSteps' = 0, stopped' = false, userRev' = 0,
    badWrite' = false, protectedHit' = false, staleWrite' = false, overwrote' = false, lateWrite' = false,
    harmKept' = false, harmed' = false,
  }

  action init = {
    nondet k = KINDS.oneOf()
    nondet on = Set(true, false).oneOf()
    nondet b = Set(true, false).oneOf()
    nondet s = 1.to(MAX_SCORE).oneOf()
    initWith(k, on, b, s)
  }

  action keepGhosts = all {
    badWrite' = badWrite, protectedHit' = protectedHit, staleWrite' = staleWrite, overwrote' = overwrote,
    lateWrite' = lateWrite, harmKept' = harmKept,
  }
  action keepPage = all {
    score' = score, before' = before, writeRev' = writeRev, changed' = changed, undoOpen' = undoOpen,
    undoSteps' = undoSteps, harmed' = harmed,
  }
  action keepPlan = all { base' = base, sim' = sim, steps' = steps, planRev' = planRev, retried' = retried }
  action keepAsk = all { requests' = requests, pending' = pending, good' = good }
  action keepRest = all { kind' = kind, setting' = setting, built' = built, stopped' = stopped, userRev' = userRev }

  // The page is read again: a new copy.
  action readPage = all { base' = score, sim' = score, steps' = 0, planRev' = userRev }

  // Who has the work when the fast way does not do it.
  pure def handOver(k: str): str = if (k == "edit") "agent" else "unchanged"

  action startPlan = all {
    phase == "idle", kind != "edit",
    phase' = "planning", outcome' = outcome, readPage, retried' = retried,
    keepAsk, keepPage, keepRest, keepGhosts,
  }

  action ask = all {
    kind == "edit",
    phase == "idle" or (not(G_ONCE) and phase == "deciding" and requests < 3),
    if ((setting or not(G_CONSENT)) and (built or not(G_BUILT))) all { phase' = "deciding", outcome' = outcome, requests' = requests + 1, pending' = true }
    else all { phase' = "ended", outcome' = "agent", requests' = requests, pending' = pending },
    good' = good, keepPlan, keepPage, keepRest, keepGhosts,
  }

  // The answer is sure, needs no new words, deletes nothing and is one change, or it is not good (FR-11.4).
  action answer = {
    nondet g = Set(true, false).oneOf()
    val go = g or not(G_SURE)
    all {
      phase == "deciding", pending,
      good' = g, pending' = false, requests' = requests,
      phase' = if (go) "planning" else "ended",
      outcome' = if (go) outcome else "agent",
      if (go) readPage else all { base' = base, sim' = sim, steps' = steps, planRev' = planRev },
      retried' = retried, keepPage, keepRest, keepGhosts,
    }
  }

  // The time limit of FR-11.6. The answer may still come.
  action timeOut = all {
    phase == "deciding",
    phase' = "ended", outcome' = "agent",
    keepAsk, keepPlan, keepPage, keepRest, keepGhosts,
  }

  action lateAnswer = all {
    phase == "ended", pending,
    pending' = false, requests' = requests, good' = true,
    phase' = if (G_LATE or stopped) "ended" else "planning",
    outcome' = outcome,
    if (G_LATE or stopped) all { base' = base, sim' = sim, steps' = steps, planRev' = planRev } else readPage,
    retried' = retried, keepPage, keepRest, keepGhosts,
  }

  // One more change on the copy.
  action improve = {
    nondet s = 0.to(MAX_SCORE).oneOf()
    nondet prot = Set(true, false).oneOf()
    nondet harm = Set(true, false).oneOf()
    all {
      phase == "planning",
      not(G_BETTER) or s < sim,
      steps < (if (G_BOUND) MAX_STEPS else MAX_STEPS + 1),
      not(G_PROTECT) or not(prot),
      not(G_SAFE) or not(harm),
      harmKept' = (harmKept or harm),
      sim' = s, steps' = steps + 1, base' = base, planRev' = planRev, retried' = retried,
      protectedHit' = (protectedHit or prot),
      badWrite' = badWrite, staleWrite' = staleWrite, overwrote' = overwrote, lateWrite' = lateWrite,
      phase' = phase, outcome' = outcome, keepAsk, keepPage, keepRest,
    }
  }

  action write = {
    nondet real = 0.to(MAX_SCORE).oneOf()
    nondet harm = Set(true, false).oneOf()
    val stale = planRev != userRev
    all {
      phase == "planning", steps > 0,
      if (stale and G_FRESH) all {
        // Read again once; a page that keeps changing is left to the agent or the user.
        if (retried) all { phase' = "ended", outcome' = handOver(kind), retried' = retried, base' = base, sim' = sim,
                           steps' = steps, planRev' = planRev }
        else all { phase' = phase, outcome' = outcome, retried' = true, readPage },
        keepPage, keepGhosts,
      } else all {
        phase' = "checking", outcome' = outcome, keepPlan,
        before' = score, score' = real, writeRev' = userRev, changed' = true, undoOpen' = true,
        undoSteps' = if (G_UNDO) 1 else steps,
        harmed' = harm, harmKept' = harmKept,
        badWrite' = (badWrite or (kind == "edit" and not(good))),
        staleWrite' = (staleWrite or stale),
        lateWrite' = (lateWrite or stopped),
        protectedHit' = protectedHit, overwrote' = overwrote,
      },
      keepAsk, keepRest,
    }
  }

  // No change on the copy helps.
  action nothingHelps = all {
    phase == "planning", steps == 0,
    phase' = "ended", outcome' = handOver(kind),
    keepAsk, keepPlan, keepPage, keepRest, keepGhosts,
  }

  // The real page is read and checked.
  action check = {
    val helped = score < before and (not(G_SAFE) or not(harmed))
    val mine = writeRev == userRev
    val putBack = G_REAL and not(helped) and (mine or not(G_MINE))
    all {
      phase == "checking",
      phase' = "ended",
      outcome' = if (putBack) (if (stopped and kind == "edit" and G_QUIET) "stopped" else handOver(kind)) else if (helped or not(G_REAL)) "applied" else "kept",
      score' = if (putBack) before else score,
      changed' = not(putBack),
      harmed' = (harmed and not(putBack)), harmKept' = harmKept,
      overwrote' = (overwrote or (putBack and not(mine))),
      undoOpen' = false, undoSteps' = undoSteps, before' = before, writeRev' = writeRev,
      badWrite' = badWrite, protectedHit' = protectedHit, staleWrite' = staleWrite, lateWrite' = lateWrite,
      keepAsk, keepPlan, keepRest,
    }
  }

  action userEdits = {
    nondet s = 0.to(MAX_SCORE).oneOf()
    all {
      phase != "ended", userRev < MAX_USER,
      userRev' = userRev + 1, score' = s,
      before' = before, writeRev' = writeRev, changed' = changed, undoOpen' = undoOpen, undoSteps' = undoSteps,
      harmed' = harmed,
      kind' = kind, setting' = setting, built' = built, stopped' = stopped, phase' = phase, outcome' = outcome,
      keepAsk, keepPlan, keepGhosts,
    }
  }

  // A write that has begun is checked to its end, so the page is never left half done.
  action pressStop = {
    val now = G_STOP and phase != "checking"
    all {
      phase != "ended", not(stopped),
      stopped' = true,
      phase' = if (now) "ended" else phase,
      outcome' = if (now) "stopped" else outcome,
      kind' = kind, setting' = setting, built' = built, userRev' = userRev,
      keepAsk, keepPlan, keepPage, keepGhosts,
    }
  }

  action step = any {
    startPlan, ask, answer, timeOut, lateAnswer, improve, write, nothingHelps, check, userEdits, pressStop,
  }

  val inv_consent = requests > 0 implies (setting and built)
  val inv_one_request = requests <= 1
  val inv_sure = not(badWrite)
  val inv_one_path = outcome == "agent" implies not(changed)
  val inv_better = steps > 0 implies sim < base
  val inv_bounded = steps <= MAX_STEPS
  val inv_protected = not(protectedHit)
  val inv_fresh = not(staleWrite)
  val inv_real = (phase == "ended" and changed and writeRev == userRev) implies score < before
  val inv_mine = not(overwrote)
  val inv_undo = and { undoSteps <= 1, phase == "ended" implies not(undoOpen) }
  val inv_stop = not(lateWrite)
  val inv_stop_quiet = stopped implies outcome != "agent"
  val inv_safe = and {
    not(harmKept),
    (phase == "ended" and changed and writeRev == userRev) implies not(harmed),
  }

  val all_inv = and {
    inv_consent, inv_one_request, inv_sure, inv_one_path, inv_better, inv_bounded, inv_protected, inv_fresh, inv_real,
    inv_mine, inv_undo, inv_stop, inv_stop_quiet, inv_safe,
  }

  // Witnesses: each must be violated.
  val w_fix_applied = not(kind == "fix" and outcome == "applied")
  val w_edit_applied = not(kind == "edit" and outcome == "applied")
  val w_put_back = not(phase == "ended" and undoSteps == 1 and not(changed))
  val w_read_again = not(retried and outcome == "applied")
  val w_agent_after_timeout = not(outcome == "agent" and pending)
  val w_late_ignored = not(outcome == "agent" and requests == 1 and not(pending) and good)
  val w_user_change_kept = outcome != "kept"
  val w_harm_left_by_user = not(phase == "ended" and changed and harmed)
  val w_full_plan = steps < MAX_STEPS
  val w_stopped_while_deciding = not(outcome == "stopped" and pending)
  val w_built_off = not(not(built) and setting and outcome == "agent" and requests == 0)

  // With the setting off the message goes straight to the agent and nothing is sent.
  run offGoesToAgentTest = initWith("edit", false, true, 3)
    .then(ask)
    .expect(and { outcome == "agent", requests == 0, not(changed) })

  run notBuiltGoesToAgentTest = initWith("edit", true, false, 3)
    .then(ask)
    .expect(and { outcome == "agent", requests == 0, not(changed) })
}
