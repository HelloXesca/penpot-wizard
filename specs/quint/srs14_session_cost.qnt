// SRS-14: the cost of each agent and of the session, shown in the panel.
// Sources to be modelled (planned): the usage ledger store (src/stores/usageStore.js), the stream
// handlers that read `finish-step` parts (src/utils/streamingMessageUtils.js, src/utils/agentUtils.js),
// the background calls (titles and summaries in conversationActionsStore.js, images in imageUtils.js)
// and the OpenRouter generation lookup for calls whose stream did not end (FR-4).
//
// State: the calls of one conversation (who called, which agent ran it, whether it is running or
// has ended), the ledger saved with the conversation (one entry per call), and the totals the panel
// shows (per agent, per session, and the "partial" and "estimate" marks). Ghost: how many times each
// call was written to the ledger.
//
// The G_* vals are guards. All are true in the product model. Flipping one to false in a scratch
// copy is the non-vacuity mutant: the matching invariant must then be violated.
//
// Abstractions: four calls (0..3) in one conversation; three agents: 0 the agent the user talks to,
// 1 a specialist it delegates to, 2 "Background" (titles, summaries, images). Costs are whole units
// 0..2 (a unit stands for any amount of money). Tokens, models and prices are not modelled; a call's
// result is a cost, an estimate (OpenAI, from OpenRouter's price list, FR-3) or unknown.
module srs14_session_cost {
  val G_ONCE      = true  // FR-2.3: a call is written once; the stream's final `finish` total is not added again
  val G_ATTR      = true  // FR-5.1: a call counts for the agent that ran it, not the agent that called it
  val G_ABORT     = true  // FR-2.4: a call that ends without usage still gets an entry, marked unknown
  val G_DERIVE    = true  // FR-6.2: after a reload the totals are rebuilt from the saved ledger
  val G_LATE      = true  // FR-4.2: a late cost from the generation lookup updates the totals
  val G_EST_MARK  = true  // FR-3.4: an estimated entry makes the session total an estimate

  pure val CALLS  = 0.to(3)
  pure val AGENTS = 0.to(2)
  pure val COSTS  = 0.to(2)

  // Call phase: 0 not started, 1 running, 2 ended (finished or stopped).
  type Entry = { agent: int, cost: int, known: bool, est: bool }

  var phase: int -> int
  var runner: int -> int           // the agent whose model makes the call
  var caller: int -> int           // the agent that started it (itself, or the delegating agent)
  var ledger: int -> Entry         // saved with the conversation; key = call id
  var agentTotal: int -> int       // shown: known cost per agent
  var sessionTotal: int            // shown: known cost of the session
  var partial: bool                // shown: "some calls have no cost"
  var estimate: bool               // shown: "estimate"
  var writes: int -> int           // ghost: times each call was written to the ledger
  var lateUsed: bool               // ghost: a late cost arrived at least once

  pure def sumAgent(l: int -> Entry, a: int): int =
    l.keys().fold(0, (acc, c) => if (l.get(c).agent == a and l.get(c).known) acc + l.get(c).cost else acc)
  pure def sumAll(l: int -> Entry): int =
    l.keys().fold(0, (acc, c) => if (l.get(c).known) acc + l.get(c).cost else acc)
  pure def anyUnknown(l: int -> Entry): bool = l.keys().exists(c => not(l.get(c).known))
  pure def anyEst(l: int -> Entry): bool = l.keys().exists(c => l.get(c).known and l.get(c).est)

  // Add one entry to the ledger and to the shown totals (the incremental path the panel uses).
  action record(c: int, e: Entry): bool = all {
    ledger' = ledger.put(c, e),
    writes' = writes.setBy(c, n => n + 1),
    agentTotal' = if (e.known) agentTotal.setBy(e.agent, t => t + e.cost) else agentTotal,
    sessionTotal' = if (e.known) sessionTotal + e.cost else sessionTotal,
    partial' = (partial or not(e.known)),
    estimate' = (estimate or (G_EST_MARK and e.known and e.est)),
  }

  action init = all {
    phase' = CALLS.mapBy(_ => 0),
    runner' = CALLS.mapBy(_ => 0),
    caller' = CALLS.mapBy(_ => 0),
    ledger' = Map(),
    agentTotal' = AGENTS.mapBy(_ => 0),
    sessionTotal' = 0,
    partial' = false,
    estimate' = false,
    writes' = CALLS.mapBy(_ => 0),
    lateUsed' = false,
  }

  // A call starts: the user's agent itself, a specialist called by it, or a background call.
  action start(c: int, who: int, by: int): bool = all {
    phase.get(c) == 0,
    or { who == by, who == 1 and by == 0 },
    phase' = phase.set(c, 1),
    runner' = runner.set(c, who),
    caller' = caller.set(c, by),
    ledger' = ledger, agentTotal' = agentTotal, sessionTotal' = sessionTotal,
    partial' = partial, estimate' = estimate, writes' = writes, lateUsed' = lateUsed,
  }

  // The step's `finish-step` part arrives with usage: a provider cost (OpenRouter) or an estimate (OpenAI).
  action finishStep(c: int, k: int, isEst: bool): bool = all {
    phase.get(c) == 1,
    phase' = phase.set(c, 2),
    runner' = runner, caller' = caller, lateUsed' = lateUsed,
    val who = if (G_ATTR) runner.get(c) else caller.get(c)
    record(c, { agent: who, cost: k, known: true, est: isEst }),
  }

  // The stream's final `finish` part carries the total usage again. It must not be added twice.
  action finishTotal(c: int): bool = all {
    phase.get(c) == 2,
    ledger.keys().contains(c),
    not(G_ONCE),
    ledger.get(c).known,
    phase' = phase, runner' = runner, caller' = caller, lateUsed' = lateUsed,
    record(c, ledger.get(c)),
  }

  // The user presses Stop, a handoff aborts the stream, or the network fails: no usage arrives.
  action stop(c: int): bool = all {
    phase.get(c) == 1,
    phase' = phase.set(c, 2),
    runner' = runner, caller' = caller, lateUsed' = lateUsed,
    if (G_ABORT)
      record(c, { agent: runner.get(c), cost: 0, known: false, est: false })
    else all {
      ledger' = ledger, agentTotal' = agentTotal, sessionTotal' = sessionTotal,
      partial' = partial, estimate' = estimate, writes' = writes,
    },
  }

  // FR-4.2: the generation lookup returns the cost of a stopped OpenRouter call.
  action lateCost(c: int, k: int): bool = all {
    ledger.keys().contains(c),
    not(ledger.get(c).known),
    val e = ledger.get(c)
    val l2 = ledger.put(c, { ...e, cost: k, known: true })
    all {
      ledger' = l2,
      agentTotal' = if (G_LATE) agentTotal.setBy(e.agent, t => t + k) else agentTotal,
      sessionTotal' = if (G_LATE) sessionTotal + k else sessionTotal,
      partial' = if (G_LATE) anyUnknown(l2) else partial,
      estimate' = estimate,
    },
    phase' = phase, runner' = runner, caller' = caller, writes' = writes,
    lateUsed' = true,
  }

  // The panel reloads (or the user opens the conversation again): running calls are lost, the
  // ledger is read from storage and the totals are rebuilt from it.
  action reload = all {
    phase' = phase.keys().mapBy(c => if (phase.get(c) == 1) 2 else phase.get(c)),
    // A call cut by the reload never wrote its entry; with G_ABORT it is written now as unknown.
    val cut = CALLS.filter(c => phase.get(c) == 1 and not(ledger.keys().contains(c)))
    val l2 = if (G_ABORT) cut.fold(ledger, (l, c) => l.put(c, { agent: runner.get(c), cost: 0, known: false, est: false })) else ledger
    all {
      ledger' = l2,
      writes' = writes.keys().mapBy(c => if (cut.contains(c) and G_ABORT) writes.get(c) + 1 else writes.get(c)),
      agentTotal' = if (G_DERIVE) AGENTS.mapBy(a => sumAgent(l2, a)) else AGENTS.mapBy(_ => 0),
      sessionTotal' = if (G_DERIVE) sumAll(l2) else 0,
      partial' = if (G_DERIVE) anyUnknown(l2) else false,
      estimate' = if (G_DERIVE) anyEst(l2) else false,
    },
    runner' = runner, caller' = caller, lateUsed' = lateUsed,
  }

  action step = any {
    nondet c = CALLS.oneOf()
    nondet who = AGENTS.oneOf()
    nondet by = AGENTS.oneOf()
    nondet k = COSTS.oneOf()
    nondet isEst = Set(true, false).oneOf()
    any {
      start(c, who, by),
      finishStep(c, k, isEst),
      finishTotal(c),
      stop(c),
      lateCost(c, k),
    },
    reload,
  }

  // ---------- invariants ----------

  // FR-5.2: the session total is the sum of the agents' totals.
  val inv_sessionIsSum = sessionTotal == AGENTS.fold(0, (acc, a) => acc + agentTotal.get(a))

  // FR-2.3, FR-6.2: what the panel shows is exactly what the saved ledger adds up to.
  val inv_matchesLedger = and {
    AGENTS.forall(a => agentTotal.get(a) == sumAgent(ledger, a)),
    sessionTotal == sumAll(ledger),
  }

  // FR-2.3: each call is written at most once.
  val inv_once = CALLS.forall(c => writes.get(c) <= 1)

  // FR-5.1: every entry counts for the agent that ran the call.
  val inv_attribution = ledger.keys().forall(c => ledger.get(c).agent == runner.get(c))

  // FR-2.4: every call that has ended has an entry, so nothing is silently left out.
  val inv_noSilentGap = CALLS.forall(c => phase.get(c) == 2 implies ledger.keys().contains(c))

  // FR-7.3: "partial" is shown exactly when some entry has no cost.
  val inv_partialHonest = partial == anyUnknown(ledger)

  // FR-3.4: "estimate" is shown exactly when some known entry is an estimate.
  val inv_estimateHonest = estimate == anyEst(ledger)

  val all_inv = and {
    inv_sessionIsSum, inv_matchesLedger, inv_once, inv_attribution,
    inv_noSilentGap, inv_partialHonest, inv_estimateHonest,
  }

  // ---------- witnesses (each must be violated, so the state is reachable) ----------
  val w_delegated = not(ledger.keys().exists(c => runner.get(c) != caller.get(c)))   // a specialist's call was recorded
  val w_partial   = not(partial and sessionTotal > 0)                                 // a partial total with some cost
  val w_late      = not(lateUsed and not(partial))                                    // a late cost cleared "partial"
  val w_estimate  = not(estimate)                                                     // an estimated total
  val w_allEnded  = not(CALLS.forall(c => phase.get(c) == 2) and sessionTotal >= 3)   // a full session with cost
}
