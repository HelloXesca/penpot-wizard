// SRS-16 FR-2 to FR-5, FR-9, FR-11: the cascade of requests to one decision model ("the judge")
// that complements the beauty linter's measurements (SRS-15), and the delivery of its
// judgements to the agent.
// Changed by SRS-24 FR-4, 2026-12-26: J-3 also asks how noticeable a lint finding is. SRS-24 FR-4.2, FR-4.3 and
// NFR-1: an impact-only request takes only a slot that no check needs, at most IMPACT_MAX of them, and when it fails
// the run goes on. Such a request runs beside J-3 and J-4, so it can also be sent after the confirm
// request. Not in this model: "no added unit without an Opinion question" (the model always asks the
// breakers; Budget.none_without_opinion and AC-11), which unit is chosen, the 4 questions per unit, the times.
// Changed by SRS-24 FR-9.2, FR-9.4, 2026-12-26: "a breaker fired" (breakerHit) now means a breaker that ends the run
// (hidden content, unreadable text, broken layout) or an almost empty picture that the layers confirm. A colour clash
// and a first-look finding (mildHit) never end a run (G_MILD, inv_goesOn). Not in this model: the layer test of "blank"
// (srs24_follow_up.qnt, G_THIN), which questions are in the first request, and a first request without breakers.
// Changed by SRS-24 FR-1, 2026-12-26: a last stage J-5 follows up the problems, with at most FOLLOW_MAX requests; it
// is the only stage that may follow a stopping breaker (inv_breakerStops, inv_followLast) and a failed request of it
// does not end the run (inv_followSoft). Not in this model: which problems, the marks, the answers and the times (they
// are in srs24_follow_up.qnt, Lean and the unit tests).
// Planned sources: src/utils/judgeCascade.js (stages, budget), src/utils/decisionClient.js (the
// one judge of a run), src/stores/beautyLintStore.js (delivery, dismissals), the beauty-judge
// tool, and the Guardrails switches.
//
// State: the turn phase, the Guardrails switches (master, judge on, which judge), the run in
// progress (its stage, the judge it started with, the screen it looks at, the measurements
// flagged when it started, its requests so far, the checks already asked, whether a breaker
// fired), the runs used for the current user message, the screens the agent touched in the
// turn, the agent's dismissals, a ghost log of every request sent with the state at that
// moment, and a ghost log of every judgement given to the agent.
//
// The G_* vals are guards. All are true in the product model. Flipping one to false in a
// scratch copy is the non-vacuity mutant: the matching invariant must then be violated.
//
// Abstractions: two screens, six measurements (three with a question, contrast, which has
// none, and two lint Warnings without a check question, for the impact), three judgement keys; the answers are nondeterministic (a breaker fires or not, a
// request fails or not); how answers are read and combined is the Lean model; the run that
// channel B starts before the review message is modelled as a run inside the turn.
module srs16_judge_cascade {
  val G_ONE_JUDGE   = true  // FR-2.3: every request of a run goes to the judge the run started with
  val G_SWITCH      = true  // FR-11.2: no request and no judgement with the master or judge switch off
  val G_BREAKER     = true  // FR-3.3: a breaker ends the cascade; no later stage is asked
  val G_MILD        = true  // SRS-24 FR-9.2: a colour clash or a first-look finding never ends the run -> inv_goesOn
  val G_TRIGGERED   = true  // FR-7.1: a check is asked only for a measurement the lint flagged
  val G_NO_CONTRAST = true  // FR-7.3: contrast is never asked
  val G_BUDGET      = true  // FR-3.6: at most CHECK_MAX check requests in a run
  val G_RUNS        = true  // FR-5.4: at most MAX_RUNS runs per user message
  val G_TOUCHED     = true  // FR-5.2: channel B only judges screens the agent created or changed in this turn
  val G_STOPPED     = true  // FR-5.5: no request after Stop or the end of the turn
  val G_FAIL        = true  // FR-4.3: a failed request ends the run
  val G_DISMISSED   = true  // FR-9.5: a dismissed judgement is not given again
  val G_CHECKS_FIRST = true // SRS-24 FR-4.3: an added unit takes only a slot that no check needs
  val G_IMPACT_MAX  = true  // SRS-24 FR-4.3: at most IMPACT_MAX units are added
  val G_SOFT        = true  // SRS-24 NFR-1: a failed impact-only request does not end the run
  val G_FOLLOW_MAX  = true  // SRS-24 FR-1.4: at most FOLLOW_MAX follow-up requests -> inv_followMax
  val G_FOLLOW_LAST = true  // SRS-24 FR-1.1: nothing but a follow-up follows a follow-up -> inv_followLast
  val G_FOLLOW_SOFT = true  // SRS-24 FR-1.6: a failed follow-up does not end the run -> inv_followSoft

  pure val SCREENS = 0.to(1)
  pure val MEASURES = 0.to(5)  // 0..2 have a check question; 4 and 5 are lint Warnings without one (SRS-24)
  pure val CONTRAST = 3
  pure val IMPACT_MAX = 1       // 2 in the product; CHECK_MAX is 2 here
  pure val JKEYS = 0.to(2)
  pure val CHECK_MAX = 2
  pure val FOLLOW_MAX = 2       // SRS-24 FR-1.4: the screen request and one zoom
  pure val MAX_REQ = 7          // 1 breakers + 1 main + CHECK_MAX checks + 1 confirm + FOLLOW_MAX
  pure val MAX_RUNS = 2
  pure val NONE = -1            // "no measurement": the request is not a check

  type Req = {
    rid: int, st: str, judge: str, on: bool, inTurn: bool, afterBreaker: bool, afterFail: bool,
    measure: int, wasFlagged: bool, screenTouched: bool, chan: str, afterConfirm: bool, afterFollow: bool,
  }
  type Given = { key: int, on: bool, wasDismissed: bool }

  var phase: str            // "idle" | "turn"
  var masterOn: bool        // SRS-15 FR-23.2
  var judgeOn: bool         // FR-11.2
  var setting: str          // FR-11.3: "jev" | "luna"
  var stage: str            // "none" | "start" | "breakers" | "main" | "checks" | "confirm" | "done" | "failed" | "aborted" | "delivered"
  var runJudge: str
  var runScreen: int
  var runChan: str          // "A": the agent called beauty-judge (any screen); "B": the review round
  var runFlagged: Set[int]  // the lint taken when the run started (J-0)
  var runId: int
  var runs: int             // runs for the current user message
  var reqs: int             // requests of the current run
  var asked: Set[int]       // measurements already asked in this run
  var impactAsked: Set[int] // warnings asked in a request of their own, for impact only (SRS-24)
  var softFailed: bool      // ghost: an impact-only request failed
  var softKilled: bool      // ghost: such a failure ended the run
  var follows: int          // requests of J-5 in this run (SRS-24)
  var followFailed: bool    // ghost: a request of J-5 failed
  var followKilled: bool    // ghost: such a failure ended the run
  var breakerHit: bool      // a breaker that ends the run fired, or the picture is almost empty (SRS-24 FR-9.2, FR-9.4)
  var mildHit: bool         // a colour clash or a first-look finding question said yes (SRS-24 FR-9.2)
  var endedEarly: bool      // ghost: the run finished right after its first request
  var flagged: Set[int]     // measurements the lint flags now
  var touched: Set[int]     // screens the agent created or changed in this turn
  var dismissed: Set[int]
  var gave: Set[int]
  var log: Set[Req]
  var dlog: Set[Given]

  def switchesOn: bool = masterOn and judgeOn
  def canAsk: bool = and {
    not(G_SWITCH) or switchesOn,
    not(G_STOPPED) or phase == "turn",
  }
  def running: bool = Set("start", "breakers", "main", "checks", "confirm", "follow").contains(stage)
  def req(dst: str, m: int): Req = {
    rid: runId, st: dst, judge: if (G_ONE_JUDGE) runJudge else setting, on: switchesOn,
    inTurn: phase == "turn", afterBreaker: breakerHit, afterFail: stage == "failed",
    measure: m, wasFlagged: runFlagged.contains(m), screenTouched: touched.contains(runScreen), chan: runChan,
    afterConfirm: stage == "confirm", afterFollow: stage == "follow",
  }

  action init = all {
    phase' = "idle", masterOn' = true, judgeOn' = true, setting' = "luna",
    stage' = "none", runJudge' = "luna", runScreen' = 0, runChan' = "A", runFlagged' = Set(), runId' = 0,
    runs' = 0, reqs' = 0, asked' = Set(), impactAsked' = Set(), softFailed' = false, softKilled' = false, follows' = 0, followKilled' = false, followFailed' = false, breakerHit' = false, mildHit' = false, endedEarly' = false, flagged' = Set(), touched' = Set(),
    dismissed' = Set(), gave' = Set(), log' = Set(), dlog' = Set(),
  }

  action userSend = all {
    phase == "idle", not(running),
    phase' = "turn", runs' = 0, touched' = Set(), gave' = Set(), stage' = "none",
    masterOn' = masterOn, judgeOn' = judgeOn, setting' = setting, runJudge' = runJudge,
    runScreen' = runScreen, runChan' = runChan, runFlagged' = runFlagged, runId' = runId, reqs' = reqs, asked' = asked,
    impactAsked' = impactAsked, softFailed' = softFailed, softKilled' = softKilled, follows' = follows, followKilled' = followKilled, followFailed' = followFailed, mildHit' = mildHit, endedEarly' = endedEarly,
    breakerHit' = breakerHit, flagged' = flagged, dismissed' = dismissed, log' = log, dlog' = dlog,
  }

  // The agent creates or changes a screen; the lint's flags change with it.
  action agentEdit = all {
    phase == "turn",
    nondet sc = SCREENS.oneOf()
    nondet f = MEASURES.powerset().oneOf()
    all { touched' = touched.union(Set(sc)), flagged' = f },
    phase' = phase, masterOn' = masterOn, judgeOn' = judgeOn, setting' = setting, stage' = stage,
    runJudge' = runJudge, runScreen' = runScreen, runChan' = runChan, runFlagged' = runFlagged, runId' = runId,
    runs' = runs, reqs' = reqs, asked' = asked, breakerHit' = breakerHit, dismissed' = dismissed,
    impactAsked' = impactAsked, softFailed' = softFailed, softKilled' = softKilled, follows' = follows, followKilled' = followKilled, followFailed' = followFailed, mildHit' = mildHit, endedEarly' = endedEarly,
    gave' = gave, log' = log, dlog' = dlog,
  }

  // The user edits the design at any time: flags change, nothing counts as touched by the agent.
  action userEdit = all {
    nondet f = MEASURES.powerset().oneOf()
    flagged' = f,
    phase' = phase, masterOn' = masterOn, judgeOn' = judgeOn, setting' = setting, stage' = stage,
    runJudge' = runJudge, runScreen' = runScreen, runChan' = runChan, runFlagged' = runFlagged, runId' = runId,
    runs' = runs, reqs' = reqs, asked' = asked, breakerHit' = breakerHit, touched' = touched,
    impactAsked' = impactAsked, softFailed' = softFailed, softKilled' = softKilled, follows' = follows, followKilled' = followKilled, followFailed' = followFailed, mildHit' = mildHit, endedEarly' = endedEarly,
    dismissed' = dismissed, gave' = gave, log' = log, dlog' = dlog,
  }

  // The user flips any switch, or picks the other judge, at any time (also during a run).
  action toggle = {
    nondet m = Set(true, false).oneOf()
    nondet j = Set(true, false).oneOf()
    nondet s = Set("jev", "luna").oneOf()
    all {
      masterOn' = m, judgeOn' = j, setting' = s,
      phase' = phase, stage' = stage, runJudge' = runJudge, runScreen' = runScreen, runChan' = runChan,
      runFlagged' = runFlagged, runId' = runId, runs' = runs, reqs' = reqs, asked' = asked,
      breakerHit' = breakerHit, flagged' = flagged, touched' = touched, dismissed' = dismissed,
      impactAsked' = impactAsked, softFailed' = softFailed, softKilled' = softKilled, follows' = follows, followKilled' = followKilled, followFailed' = followFailed, mildHit' = mildHit, endedEarly' = endedEarly,
      gave' = gave, log' = log, dlog' = dlog,
    }
  }

  // FR-5.1: the agent calls beauty-judge (or channel B starts a run). The judge and the lint
  // are fixed for the whole run here.
  action startRun = all {
    phase == "turn", not(running),
    not(G_SWITCH) or switchesOn,
    not(G_RUNS) or runs < MAX_RUNS,
    nondet sc = SCREENS.oneOf()
    nondet ch = Set("A", "B").oneOf()
    all {
      // FR-5.2 (as SRS-15 D-14 was updated): on request any screen; the review only touched ones
      ch == "A" or not(G_TOUCHED) or touched.contains(sc),
      runScreen' = sc,
      runChan' = ch,
    },
    stage' = "start", runJudge' = setting, runFlagged' = flagged, runId' = runId + 1,
    runs' = runs + 1, reqs' = 0, asked' = Set(), breakerHit' = false, mildHit' = false, endedEarly' = false,
    impactAsked' = Set(), softFailed' = false, softKilled' = false, follows' = 0, followKilled' = false, followFailed' = false,
    phase' = phase, masterOn' = masterOn, judgeOn' = judgeOn, setting' = setting,
    flagged' = flagged, touched' = touched, dismissed' = dismissed, gave' = gave, log' = log,
    dlog' = dlog,
  }

  // One request of a run: `src` are the stages it may follow, `dst` the stage it reaches,
  // `m` the measurement it is about (NONE unless it is a check).
  action ask(src: Set[str], dst: str, m: int): bool = all {
    src.contains(stage), canAsk,
    nondet fails = Set(true, false).oneOf()
    nondet hit = Set(true, false).oneOf()
    nondet mild = Set(true, false).oneOf()
    all {
      stage' = if (fails) "failed" else dst,
      breakerHit' = if (dst == "breakers" and not(fails)) hit else breakerHit,
      mildHit' = if (dst == "breakers" and not(fails)) mild else mildHit,
    },
    endedEarly' = endedEarly,
    log' = log.union(Set(req(dst, m))), reqs' = reqs + 1,
    asked' = if (m == NONE) asked else asked.union(Set(m)),
    impactAsked' = impactAsked, softFailed' = softFailed, softKilled' = softKilled, follows' = follows, followKilled' = followKilled, followFailed' = followFailed,
    phase' = phase, masterOn' = masterOn, judgeOn' = judgeOn, setting' = setting,
    runJudge' = runJudge, runScreen' = runScreen, runChan' = runChan, runFlagged' = runFlagged, runId' = runId,
    runs' = runs, flagged' = flagged, touched' = touched, dismissed' = dismissed, gave' = gave,
    dlog' = dlog,
  }

  // J-1: the breakers.
  action askBreakers = ask(Set("start"), "breakers", NONE)
  // J-2: first impression, facets and Gestalt, only when no breaker fired.
  action askMain = all { not(G_BREAKER) or not(breakerHit), ask(Set("breakers"), "main", NONE) }
  // J-3: one check for a flagged measurement.
  action askCheck = {
    nondet m = MEASURES.oneOf()
    all {
      not(G_TRIGGERED) or runFlagged.contains(m),
      not(G_NO_CONTRAST) or m != CONTRAST,
      m <= CONTRAST,
      not(asked.contains(m)),
      not(G_BUDGET) or asked.size() + impactAsked.size() < CHECK_MAX,
      ask(Set("main", "checks"), "checks", m),
    }
  }
  // SRS-24 FR-4.3: the check units that J-3 pictures first
  pure def wanted(f: Set[int]): int = f.filter(m => m < CONTRAST).size()
  def slots: int = if (wanted(runFlagged) < CHECK_MAX) wanted(runFlagged) else CHECK_MAX

  // SRS-24 FR-4.2, FR-4.3: one impact-only request, for a unit with a lint Warning and no check.
  action askImpact = {
    nondet m = MEASURES.filter(x => x >= CONTRAST).oneOf()   // the measurements without a check question
    nondet fails = Set(true, false).oneOf()
    all {
      Set("main", "checks", "confirm").contains(stage), canAsk,
      not(G_TRIGGERED) or runFlagged.contains(m),
      not(G_NO_CONTRAST) or m != CONTRAST,
      not(impactAsked.contains(m)),
      not(G_IMPACT_MAX) or impactAsked.size() < IMPACT_MAX,
      not(G_CHECKS_FIRST) or impactAsked.size() + slots < CHECK_MAX,
      not(G_BUDGET) or asked.size() + impactAsked.size() < CHECK_MAX,
      stage' = if (fails and not(G_SOFT)) "failed" else if (stage == "main") "checks" else stage,
      softFailed' = (softFailed or fails),
      softKilled' = (softKilled or (fails and not(G_SOFT))),
      follows' = follows, followKilled' = followKilled, followFailed' = followFailed,
      mildHit' = mildHit, endedEarly' = endedEarly,
      impactAsked' = impactAsked.union(Set(m)),
      log' = log.union(Set(req("impact", m))), reqs' = reqs + 1,
      phase' = phase, masterOn' = masterOn, judgeOn' = judgeOn, setting' = setting, runJudge' = runJudge,
      runScreen' = runScreen, runChan' = runChan, runFlagged' = runFlagged, runId' = runId, runs' = runs,
      asked' = asked, breakerHit' = breakerHit, flagged' = flagged, touched' = touched, dismissed' = dismissed,
      gave' = gave, dlog' = dlog,
    }
  }
  // J-4: one confirm request for the unsure and contradictory answers.
  action askConfirm = ask(Set("main", "checks"), "confirm", NONE)
  // SRS-24 FR-1.1 to FR-1.4: J-5, after the SRS-16 stages or directly after a breaker
  action askFollow = {
    nondet fails = Set(true, false).oneOf()
    all {
      or { stage == "breakers" and breakerHit, Set("main", "checks", "confirm", "follow").contains(stage) }, canAsk,
      not(G_FOLLOW_MAX) or follows < FOLLOW_MAX,
      stage' = if (fails and not(G_FOLLOW_SOFT)) "failed" else "follow",
      followFailed' = (followFailed or fails),
      followKilled' = (followKilled or (fails and not(G_FOLLOW_SOFT))),
      endedEarly' = (endedEarly or stage == "breakers"), mildHit' = mildHit,
      log' = log.union(Set(req("follow", NONE))), reqs' = reqs + 1, follows' = follows + 1,
      impactAsked' = impactAsked, softFailed' = softFailed, softKilled' = softKilled,
      phase' = phase, masterOn' = masterOn, judgeOn' = judgeOn, setting' = setting, runJudge' = runJudge,
      runScreen' = runScreen, runChan' = runChan, runFlagged' = runFlagged, runId' = runId, runs' = runs,
      asked' = asked, breakerHit' = breakerHit, flagged' = flagged, touched' = touched, dismissed' = dismissed,
      gave' = gave, dlog' = dlog,
    }
  }
  // Without G_FOLLOW_LAST an SRS-16 stage could follow J-5.
  action afterFollow = all { not(G_FOLLOW_LAST), ask(Set("follow"), "main", NONE) }
  // Without G_FAIL the cascade would go on after a failed request.
  action failedContinue = all { not(G_FAIL), ask(Set("failed"), "main", NONE) }

  // The run ends: after a breaker, or when the later stages have nothing (more) to ask.
  action finish = all {
    or { stage == "breakers" and (breakerHit or (not(G_MILD) and mildHit)), Set("main", "checks", "confirm", "follow").contains(stage) },
    stage' = "done",
    endedEarly' = (endedEarly or stage == "breakers"), mildHit' = mildHit,
    phase' = phase, masterOn' = masterOn, judgeOn' = judgeOn, setting' = setting,
    runJudge' = runJudge, runScreen' = runScreen, runChan' = runChan, runFlagged' = runFlagged, runId' = runId,
    runs' = runs, reqs' = reqs, asked' = asked, breakerHit' = breakerHit, flagged' = flagged,
    impactAsked' = impactAsked, softFailed' = softFailed, softKilled' = softKilled, follows' = follows, followKilled' = followKilled, followFailed' = followFailed,
    touched' = touched, dismissed' = dismissed, gave' = gave, log' = log, dlog' = dlog,
  }

  // FR-5.5, FR-11.2: a run that may not ask any more (switch off, Stop) is dropped.
  action abort = all {
    running, not(canAsk),
    stage' = "aborted",
    phase' = phase, masterOn' = masterOn, judgeOn' = judgeOn, setting' = setting,
    runJudge' = runJudge, runScreen' = runScreen, runChan' = runChan, runFlagged' = runFlagged, runId' = runId,
    runs' = runs, reqs' = reqs, asked' = asked, breakerHit' = breakerHit, flagged' = flagged,
    impactAsked' = impactAsked, softFailed' = softFailed, softKilled' = softKilled, follows' = follows, followKilled' = followKilled, followFailed' = followFailed, mildHit' = mildHit, endedEarly' = endedEarly,
    touched' = touched, dismissed' = dismissed, gave' = gave, log' = log, dlog' = dlog,
  }

  // FR-9: the judgements of a finished run (or of the stages that ran before a failure) go to
  // the agent in the tool result or the review message.
  action deliver = all {
    Set("done", "failed").contains(stage), phase == "turn",
    not(G_SWITCH) or switchesOn,
    nondet ks = JKEYS.powerset().oneOf()
    val out = if (G_DISMISSED) ks.exclude(dismissed) else ks
    all {
      impactAsked' = impactAsked, softFailed' = softFailed, softKilled' = softKilled, follows' = follows, followKilled' = followKilled, followFailed' = followFailed, mildHit' = mildHit, endedEarly' = endedEarly,
      dlog' = dlog.union(out.map(k => { key: k, on: switchesOn, wasDismissed: dismissed.contains(k) })),
      gave' = gave.union(out),
    },
    stage' = "delivered",
    phase' = phase, masterOn' = masterOn, judgeOn' = judgeOn, setting' = setting,
    runJudge' = runJudge, runScreen' = runScreen, runChan' = runChan, runFlagged' = runFlagged, runId' = runId,
    runs' = runs, reqs' = reqs, asked' = asked, breakerHit' = breakerHit, flagged' = flagged,
    touched' = touched, dismissed' = dismissed, log' = log,
  }

  // SRS-15 FR-22.1: the agent dismisses a judgement it was given.
  action agentDismiss = all {
    phase == "turn", gave.size() > 0,
    nondet k = gave.oneOf()
    dismissed' = dismissed.union(Set(k)),
    phase' = phase, masterOn' = masterOn, judgeOn' = judgeOn, setting' = setting, stage' = stage,
    runJudge' = runJudge, runScreen' = runScreen, runChan' = runChan, runFlagged' = runFlagged, runId' = runId,
    runs' = runs, reqs' = reqs, asked' = asked, breakerHit' = breakerHit, flagged' = flagged,
    impactAsked' = impactAsked, softFailed' = softFailed, softKilled' = softKilled, follows' = follows, followKilled' = followKilled, followFailed' = followFailed, mildHit' = mildHit, endedEarly' = endedEarly,
    touched' = touched, gave' = gave, log' = log, dlog' = dlog,
  }

  // The turn ends by itself only when no run is in progress (a tool call is awaited).
  action turnEnd = all {
    phase == "turn", not(running),
    phase' = "idle",
    masterOn' = masterOn, judgeOn' = judgeOn, setting' = setting, stage' = stage,
    runJudge' = runJudge, runScreen' = runScreen, runChan' = runChan, runFlagged' = runFlagged, runId' = runId,
    runs' = runs, reqs' = reqs, asked' = asked, breakerHit' = breakerHit, flagged' = flagged,
    impactAsked' = impactAsked, softFailed' = softFailed, softKilled' = softKilled, follows' = follows, followKilled' = followKilled, followFailed' = followFailed, mildHit' = mildHit, endedEarly' = endedEarly,
    touched' = touched, dismissed' = dismissed, gave' = gave, log' = log, dlog' = dlog,
  }

  // The user presses Stop, or the turn fails, at any moment of the turn (also during a run).
  action stopTurn = all {
    phase == "turn",
    phase' = "idle",
    masterOn' = masterOn, judgeOn' = judgeOn, setting' = setting, stage' = stage,
    runJudge' = runJudge, runScreen' = runScreen, runChan' = runChan, runFlagged' = runFlagged, runId' = runId,
    runs' = runs, reqs' = reqs, asked' = asked, breakerHit' = breakerHit, flagged' = flagged,
    impactAsked' = impactAsked, softFailed' = softFailed, softKilled' = softKilled, follows' = follows, followKilled' = followKilled, followFailed' = followFailed, mildHit' = mildHit, endedEarly' = endedEarly,
    touched' = touched, dismissed' = dismissed, gave' = gave, log' = log, dlog' = dlog,
  }

  action step = any {
    userSend, agentEdit, userEdit, toggle, startRun, askBreakers, askMain, askCheck, askImpact, askConfirm,
    askFollow, afterFollow, failedContinue, finish, abort, deliver, agentDismiss, turnEnd, stopTurn,
  }

  // ---- invariants ----
  // FR-2.3: one judge per run, also when the user picks the other judge during the run.
  val inv_oneJudge = log.forall(a => log.forall(b => a.rid == b.rid implies a.judge == b.judge))
  // FR-11.2: nothing is asked and nothing is given with the master or the judge switch off.
  val inv_respectSwitch = log.forall(e => e.on) and dlog.forall(d => d.on)
  // FR-3.3, SRS-24 FR-1.3: after a breaker fires, only the follow-up is asked in that run.
  val inv_breakerStops = log.forall(e => e.afterBreaker implies e.st == "follow")
  // SRS-24 FR-1.1, FR-1.4, FR-1.6, §12
  val inv_followLast = log.forall(e => e.afterFollow implies e.st == "follow")
  val inv_followMax = follows <= FOLLOW_MAX
  val inv_followSoft = not(followKilled)
  val inv_breakerBudget = breakerHit implies reqs <= 1 + FOLLOW_MAX
  // SRS-24 FR-9.2: only what ends a run ends it: a run that finished after its first request had such a hit.
  val inv_goesOn = endedEarly implies breakerHit
  // FR-7.1: a check is only about a measurement that was flagged when the run started.
  val inv_onlyFlagged = log.forall(e => Set("checks", "impact").contains(e.st) implies e.wasFlagged)
  // FR-7.3: contrast is never put to the judge.
  val inv_noContrast = log.forall(e => e.measure != CONTRAST)
  // FR-3.6: the requests of a run stay within the budget.
  val inv_budget = reqs <= MAX_REQ
  // FR-5.4: runs per user message.
  val inv_runs = runs <= MAX_RUNS
  // FR-5.2: the review round (channel B) only sends screens the agent created or changed in this turn.
  val inv_onlyTouched = log.forall(e => e.chan == "B" implies e.screenTouched)
  // FR-5.5: no request outside a turn (after Stop, an error, or the end of the turn).
  val inv_inTurn = log.forall(e => e.inTurn)
  // FR-4.3: no request after a failed one in the same run.
  val inv_failStops = log.forall(e => not(e.afterFail))
  // FR-9.5: a dismissed judgement is never given again.
  val inv_notDismissed = dlog.forall(d => not(d.wasDismissed))
  // SRS-24 FR-4.3, AC-11: the added units never take a slot that a check needs, and stay within their cap.
  val inv_checksFirst = impactAsked.size() + slots <= CHECK_MAX
  val inv_impactMax = impactAsked.size() <= IMPACT_MAX
  // SRS-24 NFR-1: a failed impact-only request does not end the run.
  val inv_softImpact = not(softKilled)
  val all_inv = inv_goesOn and inv_checksFirst and inv_impactMax and inv_softImpact and inv_oneJudge and inv_respectSwitch and inv_breakerStops and inv_onlyFlagged
    and inv_noContrast and inv_budget and inv_runs and inv_onlyTouched and inv_inTurn
    and inv_failStops and inv_notDismissed
    and inv_followLast and inv_followMax and inv_followSoft and inv_breakerBudget

  // ---- witnesses (each must be violated, so the state is reachable) ----
  val w_done = stage != "done"
  // a breaker ends a run after one request
  val w_breaker = not(stage == "done" and breakerHit and reqs == 1)
  // SRS-24 FR-9.2: a colour clash or a finding fires and the run goes on to more requests
  val w_mild = not(stage == "done" and mildHit and not(breakerHit) and reqs >= 2)
  // a run uses its whole budget
  val w_fullBudget = not(stage == "done" and reqs == MAX_REQ)
  // the user picks the other judge while a run is in progress
  val w_flipMidRun = not(running and reqs > 0 and setting != runJudge)
  // a request fails and the turn still ends normally
  val w_failThenIdle = not(stage == "failed" and phase == "idle")
  // the judge is switched off during a run and the run is dropped
  val w_aborted = stage != "aborted"
  // judgements reach the agent
  val w_given = dlog.size() == 0
  // a check is asked
  val w_check = log.forall(e => e.st != "checks")
  // contrast is flagged during a run that asks checks (and is still never asked)
  // on request (channel A) the agent has a screen it did not touch judged
  val w_untouchedOnRequest = not(log.exists(e => e.chan == "A" and not(e.screenTouched)))
  // SRS-24: an impact-only request is made; one fails and the run still finishes
  val w_impact = log.forall(e => e.st != "impact")
  val w_impactAfterConfirm = log.forall(e => not(e.st == "impact" and e.afterConfirm))
  val w_softFail = not(softFailed and stage == "done")
  // SRS-24: a follow-up after a breaker; a failed follow-up and a finished run; two follow-ups
  val w_followAfterBreaker = not(stage == "done" and breakerHit and follows == 1)
  val w_followFailed = not(stage == "done" and followFailed)
  val w_twoFollows = not(stage == "done" and follows == 2)
  val w_contrastFlagged = not(stage == "checks" and runFlagged.contains(CONTRAST))
}
