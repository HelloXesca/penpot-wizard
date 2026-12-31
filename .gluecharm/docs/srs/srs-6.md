# SRS-6: Delegation and handoff guards (no agent loops)

**Document ID:** SRS-6
**Title:** Stop agents from delegating to themselves, back up their call chain, or too deep, and stop conversation handoffs from bouncing between agents
**Version:** 0.1 (implemented 2026-12-19)
**Status:** Implemented. In Penpot, 2026-12-30: V-3 passed; V-1 passed, but no agent tried to delegate, so the `self` refusal was not seen live. Pending: V-2 (§8)
**Last updated:** 2026-12-19

---

## 1. Purpose

A user asked PenpotWizard to "add a page with the details of a hotel". PenpotWizard sent the job to `web-projects-director` with `send-query-to-agent`. The Director then sent the same query to `web-projects-director`, itself, and the nested Director did the same again. The chat showed the same input nested level after level and never finished. The user reported that every request now behaves this way.

Nothing in the code prevented this. `send-query-to-agent` accepted any agent id, there was no depth limit, a sub-agent did not know who called it, and an agent did not know its own id. `pass-conversation-to-agent` had the same weaknesses: an agent could hand the conversation to itself, two agents could hand it back and forth with no user message in between, and a sub-agent inside a nested call could hand over the whole conversation, stopping the top-level stream.

This SRS defines guards, enforced in code, so that no sequence of model choices can loop, and tells each agent who it is and who called it so that it chooses well in the first place.

## 2. Current state (before this SRS)

| Aspect | Before | Evidence |
|---|---|---|
| Delegation target | Any agent id, including the caller and its callers | `src/assets/tools/agentsTools.js` (`sendQueryToAgentTool`) |
| Depth | No limit | `src/utils/agentUtils.js` (`queryAgent`) |
| Sub-agent's message | `JSON.stringify({ query })`: no caller | `agentUtils.js` |
| Agent's own id | Not in its instructions; the tool lists all agents, itself included | `src/stores/agentsStore.js` (`buildAgentRuntime`), `agentsTools.js` (`agentsListDescription`) |
| Handoff | Any target, from any depth, any number per user message; the target starts at once | `agentsTools.js` (`passConversationToAgentTool`), `src/stores/conversationActionsStore.js` |
| Leaf agents | No delegation tools (`delegates: false`), enforced only by the tool list | `agentsStore.js` |
| Specification | Delegation appears only in SRS-3's implementation notes (§16) | `.gluecharm/docs/srs/srs-3.md` |

## 3. Scope

### 3.1 In scope
- Delegation guards for `send-query-to-agent` (FR-1).
- Carrying the delegation chain through nested calls (FR-2).
- Handoff guards for `pass-conversation-to-agent` (FR-3).
- Identity and caller information for agents (FR-4).

### 3.2 Out of scope
- Which agent the orchestrators should pick for a task (prompt design).
- The chat's tool-call tree when a provider reuses tool call ids across nested calls (§7, R-3). It is a possible second cause of the reported symptom and needs its own evidence first (§8, V-2).
- Cancelling a run from the UI (unchanged).

## 4. Definitions

| Term | Meaning |
|---|---|
| **User-facing agent** | The active agent, which receives the user's message. |
| **Delegation chain** | The agents of one nested call path, caller first, e.g. `penpot-wizard → web-projects-director → planner`. The user-facing agent's own turn has the chain `[active]`. |
| **Depth** | Number of delegations in a chain: its length minus 1. |
| **Turn** | Everything from one user message until the agents stop. |
| **Turn holders** | The agents that held the conversation in the current turn, in order: the user-facing agent, then each handoff target. |
| **Leaf agent** | An agent with `delegates: false` (Drawer, ComponentBuilder, Modifier). |

## 5. Functional requirements

### FR-1: Delegation guards (`send-query-to-agent`)
The tool refuses, without starting any agent, and returns `success: false` with a reason and a message that names the agents the caller may use instead (known agents not in the chain):
- **FR-1.1** `self`: the target is the caller.
- **FR-1.2** `cycle`: the target is already in the chain (sending work back up).
- **FR-1.3** `depth`: the chain already has `MAX_DELEGATION_DEPTH` = 3 delegations.
- **FR-1.4** `leaf`: the caller is a leaf agent (defence in depth; leaves do not get the tool).
- **FR-1.5** `unknown`: the target is not a known agent (predefined or user-created).
- **FR-1.6** The checks are in one pure function, `checkDelegation(chain, targetId, { knownIds, leafIds })`, in `src/utils/delegation.js`.

### FR-2: The chain travels with each call
- **FR-2.1** A user message starts the user-facing agent with `experimental_context: { delegationChain: [active] }`.
- **FR-2.2** An accepted delegation starts the target with the extended chain, also through `experimental_context`, so parallel tool calls never share state.
- **FR-2.3** A tool call without a chain (no context) uses `[active agent]`.
- **FR-2.4** `ToolLoopAgent.stream` passes `experimental_context` to `streamText`, which gives it to every tool's `execute`. The SDK types do not declare it as a per-call option; an integration test with the real `ToolLoopAgent` guards this (AC-2).

### FR-3: Handoff guards (`pass-conversation-to-agent`)
The tool refuses, without handing over, and returns `success: false` with a reason:
- **FR-3.1** `nested`: the caller is not the user-facing agent (chain longer than 1).
- **FR-3.2** `self`: the target is the current holder.
- **FR-3.3** `pingpong`: the target already held the conversation this turn.
- **FR-3.4** `limit`: this turn already had `MAX_HANDOFFS_PER_TURN` = 2 handoffs.
- **FR-3.5** `unknown`: the target is not a known agent.
- **FR-3.6** A user message resets the turn holders to `[active]`; an accepted handoff appends the target.

### FR-4: Agents know who they are and who called them
- **FR-4.1** Agents that can delegate get an `<identity>` block: their id, "never use send-query-to-agent or pass-conversation-to-agent with your own id", and "never send work to an agent in your delegation chain".
- **FR-4.2** Leaf agents get no identity block (they have no delegation tools).
- **FR-4.3** A delegated call's user message includes `calledBy` and `delegationChain` next to `query`.
- **FR-4.4** Both tool descriptions state the rules and the limits.

**Added by SRS-34 FR-8:** a second tool that delegates, `build-screens` (built, switched off: SRS-34 §10) (the two directors). Each screen's Drawer passes `checkDelegation` and takes one call of the turn's budget.

## 6. Non-functional requirements

- **NFR-1 Termination.** With the guards, the number of agents running at once in one turn is bounded (distinct agents per chain, depth at most 3), and so is the number of handoffs per user message (2). No model behaviour can make delegation or handoffs recurse without end.
- **NFR-2 Compatibility.** Accepted delegations and handoffs behave as before. The only prompt change is the identity block (FR-4.1); SRS-3 AC-10's test now expects it (code mode still adds nothing to classic agents).
- **NFR-3 Cost.** A refused call costs one tool result and no model call.

## 7. Constraints and risks

| ID | Risk | Mitigation |
|---|---|---|
| R-1 | `experimental_context` as a per-call option relies on `ToolLoopAgent` spreading call options into `streamText` (ai 6.0.x) | Integration test with the real `ToolLoopAgent` and a mock model fails if the chain stops reaching tools (AC-2) |
| R-2 | A model may still pick a poor specialist; the guard only prevents loops | Refusal messages list the allowed agents; FR-4 identity |
| R-3 | A second cause can show the same symptom: if a provider reuses tool call ids across nested calls, the chat nests a call inside itself and its spinner never stops (`streamingMessageStore.js`, lookups by id from the top) | Out of scope; check the saved ids (§8, V-2) before changing the chat |
| R-4 | Depth 3 may be too low for a future agent tree | One constant, `MAX_DELEGATION_DEPTH` |

## 8. Checks to do in Penpot

| ID | Check | Status |
|---|---|---|
| V-1 | Repeat "add a page with the details of a hotel": no self-delegation; if the Director tries, the nested row shows the `self` refusal and the turn ends | **Pass, 2 conversations** (2026-12-30, build 17:23:20Z of `c9e1867`, Luna, Penpot Wizard). The first only asked for details; the second made the page and the screen itself. No delegation at all, and the turns ended. The Director was not given this request, so the refusal row was not seen |
| V-2 | Read the saved tool call ids of an affected conversation (snippet in the session notes): different ids per level means FR-1 was the cause; equal ids means R-3 | Not run (waiting for the user's output) |
| V-3 | A handoff to Designer and a handoff back in the same turn: the second is refused | **Pass, 3 of 3** (2026-12-30, build 17:23:20Z of `c9e1867`, Luna). The handoff back never happened. In one run the agent called it and got the error `pingpong`; in two it did not call. Remark: the refused call shows as "success" in its chat row |

## 9. Acceptance criteria

| ID | Criterion | Covers | Status |
|---|---|---|---|
| **AC-1** | Reported scenario with the real `ToolLoopAgent` and a mock model that always delegates to itself: the Director runs once, gets a `self` refusal naming specialists, and the turn ends. With the guard removed, the same test runs until it times out. | FR-1.1, NFR-1 | Met (integration test; mutant run) |
| **AC-2** | Each tool receives `{ delegationChain }` through `experimental_context`: `[penpot-wizard]` at the top, `[penpot-wizard, web-projects-director]` one level down. | FR-2 | Met (integration test) |
| **AC-3** | A → B → A is refused as `cycle`; depth beyond 3 as `depth`; unknown and leaf callers refused. | FR-1.2 to FR-1.5 | Met (unit tests, model-based test) |
| **AC-4** | Handoff refused when nested, to self, back to an earlier holder, and after 2 handoffs; accepted handoffs update the turn holders. | FR-3 | Met (unit tests, tool wiring test) |
| **AC-5** | Delegating agents get the identity block, leaves do not; the sub-agent's message has `calledBy` and `delegationChain`. | FR-4 | Met (unit and integration tests) |
| **AC-6** | The Quint model's `all_inv` holds, each guard is shown to be needed (mutants), and the model-based test runs the real guards against the same invariants. | FR-1, FR-3, NFR-1 | Met (§10) |

## 10. Formal verification

Model: [`specs/quint/srs6_delegation.qnt`](../../../specs/quint/srs6_delegation.qnt) (Quint 0.33.1). State: the set of running call chains (a set, so parallel tool calls give sibling chains), the user-facing agent, the turn holders, whether a turn is running, and a ghost flag for handoffs made by an agent not talking to the user. Actions: user message, delegate (from any running chain), finish a nested call (once its own sub-calls ended), finish the turn, hand off. A refused call changes nothing in the product, so actions are only the calls the guards let through. Five agents, one of them a leaf.

### 10.1 Requirements covered

| Requirement | Invariant (all in `all_inv`) | Guard |
|---|---|---|
| FR-1.1, FR-1.2 | `inv_noRepeat`: no agent twice in a chain | `G_SELF`, `G_CYCLE` |
| FR-1.3 | `inv_depth`: chain length <= 4 | `G_DEPTH` |
| FR-1.4 | `inv_leafNoChildren` | `G_LEAF` |
| FR-2.1, FR-2.2 | `inv_rootIsActive`: every chain starts at the user-facing agent | (structure of the actions) |
| FR-3.1 | `inv_handoffByHolder` | `G_NESTED` |
| FR-3.2, FR-3.3 | `inv_holdersDistinct` | `G_HSELF`, `G_PINGPONG` |
| FR-3.4 | `inv_handoffLimit`: at most 3 holders per turn | `G_HLIMIT` |
| NFR-1 | `inv_boundedCalls`: at most 41 running calls (all distinct chains from the root of length <= 4 over 5 agents) | consequence of the above |

### 10.2 Not covered (not formalized)

- FR-1.5, FR-3.5 (unknown ids) and FR-1.6 (one pure function): unit tests only.
- FR-2.3, FR-2.4 (fallback chain, SDK plumbing): integration tests only (AC-2); the model assumes the chain reaches the tool.
- FR-3.6 reset on a user message: modelled by `userMessage`, but the wiring in `conversationActionsStore.js` is not covered by an automated test (reviewed only).
- FR-4 (prompt text and message fields): unit and integration tests; wording is not formalizable.
- Model choices, answer text, other tools, abort and cancel are not modelled.
- Liveness ("every turn ends") is not checked as a temporal property; NFR-1 is shown as bounded state (`inv_depth`, `inv_holdersDistinct`, `inv_handoffLimit`, `inv_boundedCalls`), not as termination under fairness.
- R-3 (tool call id reuse in the chat) is outside the model.

### 10.3 Checks (run from the repo root, 2026-12-19)

| Check | Command | Bounds | Result |
|---|---|---|---|
| Typecheck | `quint typecheck specs/quint/srs6_delegation.qnt` | none | Pass |
| Simulation | `quint run specs/quint/srs6_delegation.qnt --invariant=all_inv --max-samples=5000 --max-steps=25` (also `npm run test:formal:srs6`, part of `npm run test:formal`) | 5000 traces, 25 steps | No violation |
| Apalache | `quint verify specs/quint/srs6_delegation.qnt --invariant=all_inv --max-steps=10` | 10 steps, 5 agents (about 46 s) | No violation |
| Witnesses | `quint run ... --invariant=<w> --max-samples=20000 --max-steps=25` for `w_fullDepth`, `w_parallel`, `w_twoHandoffs`, `w_delegateAfterHandoff` | as shown | Each `w_*` is violated, so each state is reachable: a chain at the depth limit; two parallel sub-calls; two handoffs in one turn; a delegation after a handoff |
| Non-vacuity (mutants) | `sed "s/val G_x = true/val G_x = false/"` into a scratch copy, then `quint run <copy> --invariant=<inv> --max-samples=5000 --max-steps=25` and `quint verify <copy> --invariant=<inv> --max-steps=10` | as above | See table: every independent guard is needed |
| Model-based test | `npx vitest run src/utils/__tests__/srs6.model.test.js` | seed 6; 2000 random sequences of 40 steps over 6 agents | Pass; all 7 refusal reasons exercised; depth limit reached |

| Guard(s) removed | Invariant | Simulation | Apalache |
|---|---|---|---|
| `G_CYCLE` | `inv_noRepeat` | violation | violation |
| `G_DEPTH` | `inv_depth` | violation | violation |
| `G_LEAF` | `inv_leafNoChildren` | violation | violation |
| `G_NESTED` | `inv_handoffByHolder` | violation | violation |
| `G_PINGPONG` | `inv_holdersDistinct` | violation | violation |
| `G_HLIMIT` | `inv_handoffLimit` | violation | violation |
| `G_SELF` alone | `inv_noRepeat` | no violation | no violation |
| `G_SELF` + `G_CYCLE` | `inv_noRepeat` | violation | violation |
| `G_HSELF` alone | `inv_holdersDistinct` | no violation | no violation |
| `G_HSELF` + `G_PINGPONG` | `inv_holdersDistinct` | violation | violation |

The two "no violation" rows are expected and recorded on purpose: a self-call is a special case of a cycle (the caller is the last agent of the chain), and a handoff to oneself is a special case of ping-pong (the holder is in the holders list). The code has the same overlap; the separate checks give the model a clearer refusal message.

The first model had 4 agents, and the `G_DEPTH` mutant was not detected: with 4 agents, distinct chains that end in a leaf cannot exceed the limit anyway. The model now has 5 agents, and the mutant is detected. The product has 9 agents.

A passing bounded check is evidence, not proof. The bounds are those in the table: 10 steps for Apalache, 5000 traces of 25 steps for simulation, 5 agents; the model-based test is 2000 sequences of 40 steps.

### 10.4 Code and model

`src/utils/__tests__/srs6.model.test.js` simulates the model's actions with the real `checkDelegation` and `checkHandoff` as guards and asserts the model's invariants after every step. `src/assets/__tests__/delegationLoop.test.js` runs the reported scenario through the real `ToolLoopAgent`, the real tools and `queryAgent`, with a mock model (AC-1, AC-2). With the delegation guard removed from the tool, both loop tests run until the 8 s timeout, which reproduces the loop; with the guard they pass.

## 11. Implementation notes

| Part | Where |
|---|---|
| Guards (pure) | `src/utils/delegation.js` (`checkDelegation`, `checkHandoff`, `chainFromContext`, limits) |
| Tools | `src/assets/tools/agentsTools.js` (both tools check first; descriptions state the rules) |
| Chain in nested calls, caller in the message | `src/utils/agentUtils.js` (`queryAgent`, `streamAgentWithMessages`) |
| Top-level chain and turn reset | `src/stores/conversationActionsStore.js` |
| Turn holders | `src/stores/streamingMessageStore.js` (`getTurnHolders`, `setTurnHolders`) |
| Identity block | `src/stores/agentsStore.js` (`identityInstructions`, added in `buildAgentRuntime` for delegating agents) |
| Tests | `src/utils/__tests__/delegation.test.js`, `src/utils/__tests__/srs6.model.test.js`, `src/assets/__tests__/delegationLoop.test.js`, `src/assets/__tests__/agentRuntime.test.js` (AC-10 expectation updated, FR-4 test added) |
| Formal model | `specs/quint/srs6_delegation.qnt`; `test:formal:srs6` in `package.json`, run by `test:formal` |
