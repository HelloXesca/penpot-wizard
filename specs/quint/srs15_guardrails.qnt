// SRS-15 FR-21 to FR-23: beauty findings given to the agent as suggestions, with Guardrails toggles.
// Planned sources: src/stores/beautyLintStore.js (baseline, delivery, review round, dismissals),
// the check-layout tool result (suggestions mid-turn), src/components/SettingsPanel/Guardrails
// (the toggles), and the dismiss-suggestion tool.
//
// State: the findings present in the design (keys; a key changes when the measured numbers change,
// FR-7.2; each key is about one shape), the findings present when the user's message started the
// turn (baseline, whole page), the shapes the agent created or changed in this turn (touched), the
// toggles (master, per rule, review after the turn), the turn phase, the review rounds used, whether
// the turn was stopped or failed, the findings the agent has dismissed, and a ghost log of every
// suggestion given to the agent with the state at that moment.
//
// The G_* vals are guards. All are true in the product model. Flipping one to false in a scratch
// copy is the non-vacuity mutant: the matching invariant must then be violated.
//
// Abstractions: four finding keys over two rules; the lint itself is instant and exact (its rules
// are the Lean model); agents' text and the content of suggestions are not modelled.
module srs15_guardrails {
  val G_TOGGLES   = true  // FR-21.3, FR-23.2: only rules switched on, and only with the master switch on
  val G_BASELINE  = true  // FR-21.2: only findings that were not there when the turn started
  val G_DISMISSED = true  // FR-22.3: a finding the agent dismissed is not suggested again
  val G_ONE_ROUND = true  // FR-21.5: at most one review round per user message
  val G_NO_CHAIN  = true  // FR-21.5: the review round's own end never starts another round
  val G_TOUCHED   = true  // FR-21.2: only findings about shapes the agent created or changed this turn
  val G_STOPPED   = true  // FR-21.5: no review after Stop or an error
  val G_NO_RESEND = true  // FR-21.4: the review does not resend suggestions given during the turn

  pure val KEYS = 0.to(3)
  pure val SHAPES = 0.to(1)
  pure def rule(k: int): int = k % 2
  pure def shapeOf(k: int): int = k / 2

  type Entry = {
    key: int, master: bool, ruleOn: bool, inBaseline: bool, wasDismissed: bool,
    touchedShape: bool, inReview: bool, givenBefore: bool, afterStop: bool,
  }

  var present: Set[int]
  var baseline: Set[int]
  var phase: str                 // "idle" | "turn" | "review"
  var masterOn: bool
  var rulesOn: Set[int]
  var reviewOn: bool
  var reviews: int               // review rounds for the current user message
  var dismissed: Set[int]
  var log: Set[Entry]            // ghost: every suggestion given, with the state when it was given
  var gave: Set[int]             // ghost: keys suggested during the current user message
  var touched: Set[int]          // shapes the agent created or changed in this turn
  var stopped: bool              // the turn was stopped by the user, or failed

  def eligible(k: int): bool = and {
    not(G_TOGGLES) or (masterOn and rulesOn.contains(rule(k))),
    not(G_BASELINE) or not(baseline.contains(k)),
    not(G_DISMISSED) or not(dismissed.contains(k)),
    not(G_TOUCHED) or touched.contains(shapeOf(k)),
  }
  def suggestions: Set[int] = present.filter(k => eligible(k))
  // channel B: without what channel A already gave in this message
  def reviewSet: Set[int] = if (G_NO_RESEND) suggestions.exclude(gave) else suggestions
  def entries(s: Set[int], review: bool): Set[Entry] = s.map(k => {
    key: k, master: masterOn, ruleOn: rulesOn.contains(rule(k)),
    inBaseline: baseline.contains(k), wasDismissed: dismissed.contains(k),
    touchedShape: touched.contains(shapeOf(k)), inReview: review, givenBefore: gave.contains(k),
    afterStop: stopped,
  })

  action init = all {
    nondet p = KEYS.powerset().oneOf()
    present' = p,
    baseline' = Set(), phase' = "idle",
    masterOn' = true, rulesOn' = Set(0, 1), reviewOn' = true,
    reviews' = 0, dismissed' = Set(), log' = Set(), gave' = Set(), touched' = Set(), stopped' = false,
  }

  // The user sends a message: the findings present now are the baseline of this turn.
  action userSend = all {
    phase == "idle",
    phase' = "turn", baseline' = present, reviews' = 0, gave' = Set(), touched' = Set(), stopped' = false,
    present' = present, masterOn' = masterOn, rulesOn' = rulesOn, reviewOn' = reviewOn,
    dismissed' = dismissed, log' = log,
  }

  // The agent creates or changes a shape: findings about that shape may appear or go.
  action agentEdit = all {
    phase != "idle",
    nondet sh = SHAPES.oneOf()
    nondet p = KEYS.powerset().oneOf()
    all {
      present' = present.filter(k => shapeOf(k) != sh).union(p.filter(k => shapeOf(k) == sh)),
      touched' = touched.union(Set(sh)),
    },
    baseline' = baseline, phase' = phase, masterOn' = masterOn, rulesOn' = rulesOn,
    reviewOn' = reviewOn, reviews' = reviews, dismissed' = dismissed, log' = log, gave' = gave,
    stopped' = stopped,
  }

  // The user edits the design at any time, also during a turn: findings about any shape may
  // appear or go, and the shape does not count as touched by the agent.
  action userEdit = all {
    nondet p = KEYS.powerset().oneOf()
    present' = p,
    baseline' = baseline, phase' = phase, masterOn' = masterOn, rulesOn' = rulesOn,
    reviewOn' = reviewOn, reviews' = reviews, dismissed' = dismissed, log' = log, gave' = gave,
    touched' = touched, stopped' = stopped,
  }

  // The user presses Stop, or the turn fails: the turn ends without a review.
  action stopTurn = all {
    phase != "idle",
    phase' = "idle", stopped' = true,
    present' = present, baseline' = baseline, masterOn' = masterOn, rulesOn' = rulesOn,
    reviewOn' = reviewOn, reviews' = reviews, dismissed' = dismissed, log' = log, gave' = gave,
    touched' = touched,
  }

  // Channel A (FR-21.1): the agent runs check-layout; its result carries the suggestions.
  action checkLayout = all {
    phase != "idle",
    log' = log.union(entries(suggestions, false)), gave' = gave.union(suggestions),
    present' = present, baseline' = baseline, phase' = phase, masterOn' = masterOn,
    rulesOn' = rulesOn, reviewOn' = reviewOn, reviews' = reviews, dismissed' = dismissed,
    touched' = touched, stopped' = stopped,
  }

  // FR-22.1: the agent dismisses a suggestion it was given, with a reason.
  action agentDismiss = all {
    phase != "idle",
    gave.size() > 0,
    nondet k = gave.oneOf()
    dismissed' = dismissed.union(Set(k)),
    present' = present, baseline' = baseline, phase' = phase, masterOn' = masterOn,
    rulesOn' = rulesOn, reviewOn' = reviewOn, reviews' = reviews, log' = log, gave' = gave,
    touched' = touched, stopped' = stopped,
  }

  // Channel B (FR-21.4): the turn ends; with new suggestions, one review round starts.
  action turnEnd = all {
    phase == "turn",
    val start = reviewOn and masterOn and reviewSet.size() > 0 and (not(G_ONE_ROUND) or reviews == 0)
    all {
      phase' = if (start) "review" else "idle",
      reviews' = if (start) reviews + 1 else reviews,
      log' = if (start) log.union(entries(reviewSet, true)) else log,
      gave' = if (start) gave.union(reviewSet) else gave,
    },
    present' = present, baseline' = baseline, masterOn' = masterOn, rulesOn' = rulesOn,
    reviewOn' = reviewOn, dismissed' = dismissed, touched' = touched, stopped' = stopped,
  }

  // The end of a stopped or failed turn as the turn code sees it. Without G_STOPPED it would be
  // handled like a normal end and could start a review.
  action stoppedEnd = all {
    phase == "idle", stopped, not(G_STOPPED), reviews == 0,
    reviewOn and masterOn and reviewSet.size() > 0,
    phase' = "review", reviews' = reviews + 1,
    log' = log.union(entries(reviewSet, true)), gave' = gave.union(reviewSet),
    present' = present, baseline' = baseline, masterOn' = masterOn, rulesOn' = rulesOn,
    reviewOn' = reviewOn, dismissed' = dismissed, touched' = touched, stopped' = stopped,
  }

  // The review round ends. Without G_NO_CHAIN it would be treated as a turn end again.
  action reviewEnd = all {
    phase == "review",
    val again = not(G_NO_CHAIN) and reviewOn and masterOn and reviewSet.size() > 0
    all {
      phase' = if (again) "review" else "idle",
      reviews' = if (again) reviews + 1 else reviews,
      log' = if (again) log.union(entries(reviewSet, true)) else log,
      gave' = if (again) gave.union(reviewSet) else gave,
    },
    present' = present, baseline' = baseline, masterOn' = masterOn, rulesOn' = rulesOn,
    reviewOn' = reviewOn, dismissed' = dismissed, touched' = touched, stopped' = stopped,
  }

  // The user changes the Guardrails toggles, at any time (also during a turn).
  action toggle = {
    nondet m = Set(true, false).oneOf()
    nondet rs = Set(0, 1).powerset().oneOf()
    nondet rv = Set(true, false).oneOf()
    all {
      masterOn' = m, rulesOn' = rs, reviewOn' = rv,
      present' = present, baseline' = baseline, phase' = phase, reviews' = reviews,
      dismissed' = dismissed, log' = log, gave' = gave, touched' = touched, stopped' = stopped,
    }
  }

  // The user restores a dismissed suggestion (FR-22.2), between turns.
  action userRestore = all {
    phase == "idle",
    dismissed.size() > 0,
    nondet k = dismissed.oneOf()
    dismissed' = dismissed.exclude(Set(k)),
    present' = present, baseline' = baseline, phase' = phase, masterOn' = masterOn,
    rulesOn' = rulesOn, reviewOn' = reviewOn, reviews' = reviews, log' = log, gave' = gave,
    touched' = touched, stopped' = stopped,
  }

  action step = any {
    userSend, agentEdit, userEdit, stopTurn, checkLayout, agentDismiss, turnEnd, stoppedEnd,
    reviewEnd, toggle, userRestore,
  }

  // ---- invariants ----
  // FR-21.3, FR-23.2: nothing is suggested with the master switch off or its rule off.
  val inv_respectToggles = log.forall(e => e.master and e.ruleOn)
  // FR-21.2: only findings that appeared during the turn are suggested.
  val inv_onlyNew = log.forall(e => not(e.inBaseline))
  // FR-22.3: a dismissed finding is never suggested again (until the user restores it).
  val inv_notDismissed = log.forall(e => not(e.wasDismissed))
  // FR-21.5: at most one review round per user message, and never a chain.
  val inv_oneRound = reviews <= 1
  // FR-21.2: only findings about shapes the agent created or changed in this turn (never a
  // finding about the user's own work, also when the user edits during the turn).
  val inv_onlyTouched = log.forall(e => e.touchedShape)
  // FR-21.5: no review after Stop or an error.
  val inv_noReviewAfterStop = log.forall(e => not(e.inReview and e.afterStop))
  // FR-21.4: the review only carries suggestions not given during the turn.
  val inv_noResend = log.forall(e => not(e.inReview and e.givenBefore))
  val all_inv = inv_respectToggles and inv_onlyNew and inv_notDismissed and inv_oneRound
    and inv_onlyTouched and inv_noReviewAfterStop and inv_noResend

  // ---- witnesses (each must be violated, so the state is reachable) ----
  val w_review = phase != "review"
  val w_dismissed = dismissed.size() == 0
  val w_suggested = log.size() == 0
  // a finding stays in the design and is not suggested, because it was there at the start
  val w_baselineKept = not(phase == "review" and present.exists(k => baseline.contains(k)))
  // the user switches suggestions off during a turn
  val w_offMidTurn = not(phase == "turn" and not(masterOn))
  // the user edits during a turn and a new finding appears on a shape the agent did not touch
  val w_userEditMidTurn = not(phase == "turn" and present.exists(k => not(baseline.contains(k)) and not(touched.contains(shapeOf(k)))))
  // a turn is stopped
  val w_stopped = not(stopped)
}
