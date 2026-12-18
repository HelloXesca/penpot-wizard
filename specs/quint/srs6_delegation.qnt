// SRS-6: delegation and handoff guards.
// Sources modelled: src/utils/delegation.js (checkDelegation, checkHandoff),
// src/assets/tools/agentsTools.js (send-query-to-agent, pass-conversation-to-agent),
// src/utils/agentUtils.js (queryAgent carries the chain), src/stores/conversationActionsStore.js
// (a user message starts a turn with the chain [active] and holders [active]).
//
// State: the call chains running now (a set: parallel tool calls give sibling chains), the agent
// the user talks to, and the agents that held the conversation this turn.
// A refused call changes nothing in the product (the tool returns an error to the model), so it
// is not an action here: actions are only the calls the guards let through.
//
// The G_* vals are guards. All are true in the product model. Flipping one to false in a scratch
// copy is the non-vacuity mutant: the matching invariant must then be violated.
//
// Abstractions: 5 agents (0 penpot-wizard, 1 web-projects-director, 2 planner, 3 drawer = leaf,
// 4 designer). Five are needed for the depth guard to matter: with four, distinct chains ending in
// a leaf cannot exceed MAX_DEPTH anyway (found by the G_DEPTH mutant);
// the model's answer text, tools other than the two agent tools, and abort/cancel are not modelled.
module srs6_delegation {
  val G_SELF    = true   // FR-1.1: no delegation to the caller itself (a special case of G_CYCLE; kept for the message)
  val G_CYCLE   = true   // FR-1.2: no delegation to an agent already in the chain
  val G_DEPTH   = true   // FR-1.3: at most MAX_DEPTH delegations below the user-facing agent
  val G_LEAF    = true   // FR-1.4: leaf agents do not delegate
  val G_NESTED  = true   // FR-3.1: only the user-facing agent (chain of length 1) hands over
  val G_HSELF   = true   // FR-3.2: no handoff to the current holder (a special case of G_PINGPONG; kept for the message)
  val G_PINGPONG = true  // FR-3.3: no handoff to an agent that held the conversation this turn
  val G_HLIMIT  = true   // FR-3.4: at most MAX_HANDOFFS handoffs per user message

  pure val AGENTS = 0.to(4)
  pure val LEAF = Set(3)
  pure val MAX_DEPTH = 3
  pure val MAX_HANDOFFS = 2

  var calls: Set[List[int]]
  var active: int
  var holders: List[int]
  var busy: bool
  var handoffByNonHolder: bool   // ghost: a handoff was made by an agent not talking to the user

  pure def last(l: List[int]): int = l[l.length() - 1]
  pure def has(l: List[int], x: int): bool = l.indices().exists(i => l[i] == x)
  pure def distinct(l: List[int]): bool =
    l.indices().forall(i => l.indices().forall(j => i == j or l[i] != l[j]))
  pure def isPrefix(p: List[int], l: List[int]): bool =
    p.length() < l.length() and p.indices().forall(i => p[i] == l[i])

  // checkDelegation in src/utils/delegation.js
  pure def delegationAllowed(c: List[int], t: int): bool = and {
    not(G_LEAF) or not(LEAF.contains(last(c))),
    not(G_SELF) or t != last(c),
    not(G_CYCLE) or not(has(c, t)),
    not(G_DEPTH) or c.length() <= MAX_DEPTH,
  }

  action init = all {
    calls' = Set(),
    active' = 0,
    holders' = [],
    busy' = false,
    handoffByNonHolder' = false,
  }

  // A user message starts a turn: chain [active], holders [active].
  action userMessage = all {
    not(busy),
    calls' = Set([active]),
    holders' = [active],
    busy' = true,
    active' = active,
    handoffByNonHolder' = handoffByNonHolder,
  }

  // send-query-to-agent from any running call (parallel calls allowed).
  action delegate = all {
    busy,
    nondet c = calls.oneOf()
    nondet t = AGENTS.oneOf()
    all {
      delegationAllowed(c, t),
      calls' = calls.union(Set(c.append(t))),
      active' = active,
      holders' = holders,
      busy' = busy,
      handoffByNonHolder' = handoffByNonHolder,
    },
  }

  // A nested call ends once its own sub-calls have ended.
  action finishNested = all {
    busy,
    nondet c = calls.oneOf()
    all {
      c.length() > 1,
      calls.forall(o => not(isPrefix(c, o))),
      calls' = calls.exclude(Set(c)),
      active' = active,
      holders' = holders,
      busy' = busy,
      handoffByNonHolder' = handoffByNonHolder,
    },
  }

  // The turn ends when only the top-level call is left.
  action finishTurn = all {
    busy,
    calls.forall(o => o.length() == 1),
    calls' = Set(),
    busy' = false,
    active' = active,
    holders' = holders,
    handoffByNonHolder' = handoffByNonHolder,
  }

  // pass-conversation-to-agent: the current stream stops and the target starts on the conversation.
  action handoff = all {
    busy,
    nondet c = calls.oneOf()
    nondet t = AGENTS.oneOf()
    all {
      not(G_NESTED) or c.length() == 1,
      not(G_HSELF) or t != last(c),
      not(G_PINGPONG) or not(has(holders, t)),
      not(G_HLIMIT) or holders.length() <= MAX_HANDOFFS,
      calls' = Set([t]),
      active' = t,
      holders' = holders.append(t),
      busy' = busy,
      handoffByNonHolder' = (handoffByNonHolder or last(c) != active),
    },
  }

  action step = any { userMessage, delegate, finishNested, finishTurn, handoff }

  // ---- Invariants (all in all_inv) ----

  // FR-1.1, FR-1.2: no agent appears twice in a call chain (no self-call, no call back up).
  val inv_noRepeat = calls.forall(c => distinct(c))
  // FR-1.3: chains are at most MAX_DEPTH delegations deep, so nesting is bounded.
  val inv_depth = calls.forall(c => c.length() <= MAX_DEPTH + 1)
  // FR-1.4: a leaf agent never has a sub-call.
  val inv_leafNoChildren = calls.forall(c => c.indices().forall(i => i == c.length() - 1 or not(LEAF.contains(c[i]))))
  // Every running chain starts at the agent the user talks to.
  val inv_rootIsActive = calls.forall(c => c.length() >= 1 and c[0] == active)
  // FR-3.1: only the agent talking to the user hands over.
  val inv_handoffByHolder = not(handoffByNonHolder)
  // FR-3.2, FR-3.3: no agent holds the conversation twice in one turn.
  val inv_holdersDistinct = distinct(holders)
  // FR-3.4: at most MAX_HANDOFFS handoffs per user message.
  val inv_handoffLimit = holders.length() <= MAX_HANDOFFS + 1
  // Consequence: the number of running calls is bounded (no unbounded recursion): at most the
  // chains of distinct agents from the root of length <= MAX_DEPTH + 1, 1 + 4 + 12 + 24 = 41.
  val inv_boundedCalls = calls.size() <= 41

  val all_inv = and {
    inv_noRepeat, inv_depth, inv_leafNoChildren, inv_rootIsActive,
    inv_handoffByHolder, inv_holdersDistinct, inv_handoffLimit, inv_boundedCalls,
  }

  // ---- Witnesses: each is expected to be VIOLATED (the state is reachable) ----
  val w_fullDepth = not(calls.exists(c => c.length() == MAX_DEPTH + 1))
  val w_parallel = not(calls.exists(a => calls.exists(b => a != b and a.length() == 2 and b.length() == 2)))
  val w_twoHandoffs = not(holders.length() == MAX_HANDOFFS + 1)
  val w_delegateAfterHandoff = not(holders.length() == 2 and calls.exists(c => c.length() == 2))
}
