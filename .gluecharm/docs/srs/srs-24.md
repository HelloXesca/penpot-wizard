# SRS-24: Clear findings

**Document ID:** SRS-24
**Title:** The decision model answers follow-up questions about each problem it sees (what causes it, where it is, how noticeable it is), and every guardrail finding, measured or judged, tells the user and the agent what is wrong, where, why it matters and what to do
**Version:** 0.1
**Status:** Draft, for review. Nothing is built. The formal model is written and checked (§10). Decisions in §8 are proposals
**Last updated:** 2026-12-25
**Depends on:** SRS-15 (beauty linter, findings list), SRS-16 (judge cascade), SRS-17 (Q rules), SRS-20 (guardrail table and routing), SRS-21 (surface parent rule, reused for the marks)

## 1. Purpose

A finding today says that something is wrong, but not enough to act on it:

- **The decision model's answers are too coarse.** "The structure is unclear" does not say what makes it unclear or which part of the screen to look at.
- **The user never sees them.** Opinion findings go only to the agent.
- **Lint findings give a measurement, not a consequence.** "Gaps between the 4 cards are 16, 16 and 20 px" is exact, but does not say why anyone would care or how visible it is. The product owner's impression is that the agent ignores small details for this reason.

This SRS adds a follow-up stage to the judge cascade and one common shape for every finding: **what, where, why it matters, impact, fix**.

### 1.1 Example

Today the agent gets, and the user does not see:

> Looks wrong (Warning), Pricing: the structure is unclear (structure 0.8 …)

With this SRS both get:

> **Unclear structure** (Warning) · Pricing › Plans › Pro
> **What:** too many things compete in the same space.
> **Why it matters:** people cannot tell where to start.
> **Impact:** High, one of the first things you see.
> **Try:** remove or merge parts, or give each group more room.

## 2. Current state

| Item | Today | Source |
|---|---|---|
| Cascade | J-0 lint, J-1 breakers, J-2 main questions, J-3 checks of at most 4 flagged units, J-4 confirm (at most 2 requests). At most 8 requests and 30 s per run, 2 runs per user message | `src/utils/judgeCascade.js`, `src/utils/judgeCombine.js` |
| Question types | Yes/no (`noul`), choice, score. No free text and no boxes | `src/utils/decisionClient.js` |
| Opinion findings | Breakers and main questions look at the whole screen, so their finding names the screen only | `src/utils/judgeBlock.js` |
| Lint findings | `message` (the measurement), `fix.text`, `owner.path`, `level`, `excess`. No text on the consequence | `src/plugin/beautyRules/`, `src/components/Chat/Footer/BeautyFinding.jsx` |
| Findings list | Shows lint only. "Show me" is locked off for Opinion rules and for a Warning that an opinion confirmed | `isLocked` in `src/utils/guardrailRules.js`; SRS-20 FR-3.6 |
| Agent's text | The block opens with "They can be wrong", for exact measurements too | `HEADER` in `src/utils/beautySuggestions.js` |
| Tests of the model | SRS-16 S-1 (the API with a real key) and S-2 (are the questions any good) are marked "not run" | SRS-16 §8.1, §8.2 |

## 3. Scope

### 3.1 In scope
- A follow-up stage (J-5) with questions on cause, place and impact.
- An impact question for lint findings, in requests the cascade already makes.
- A plain "why it matters" text for all 22 lint rules and 13 Opinion rules.
- Opinion findings in the list under the message box.
- The new parts in the agent's blocks.

### 3.2 Out of scope (candidates for later SRSs)
- Running the guardrails from the Diagnosis panel, and "probably …" labels there.
- Agree and Disagree buttons, and saving examples as a data set.
- Judging each surface of a screen on its own (questions per card, button or area).
- Changing the SRS-16 questions, thresholds or first screen cut.
- Changing a finding's level because of its impact (D-4).

## 4. Definitions

- **Problem.** A judgement of an Opinion rule with the outcome breaker or perceptual ("Looks wrong"), after the confirm stage. An unsure judgement is not a problem.
- **Cause.** One option of a fixed list per question (Appendix B).
- **Place.** The layer where the problem mostly is, or the whole screen, or unclear.
- **Mark.** A number drawn next to a part on the picture. The model answers with the number, never with a name.
- **Impact.** How noticeable a problem is to someone looking at the design: High, Medium, Low, or Not judged.
- **Effect.** A fixed sentence per rule on why the problem matters (Appendix A).
- **Screen request, zoom request.** The first and the second request of J-5.

## 5. Functional requirements

### FR-1: The follow-up stage (J-5)
- **FR-1.1** J-5 runs after J-4, or directly after J-1 when a breaker fired. It is the last stage.
- **FR-1.2** Only problems (§4) are followed up. With no problem, J-5 makes no request. Lint findings are not followed up: the lint already knows their cause and place, and FR-4 asks their impact.
- **FR-1.3** A breaker still ends the SRS-16 stages (SRS-16 FR-3.3). J-5 is the only stage that may follow it, because a broken screen is where cause and place help most.
- **FR-1.4** J-5 makes at most 2 requests: one screen request about at most 3 problems, then at most one zoom request (FR-3.6). The order of the problems is: breakers in table order, then main questions by how sure the answer was (for a yes/no question the distance of its probability from 0.5, doubled; for a score its confidence), then table order. Problems beyond 3 are given without details.
- **FR-1.5** The run's cap becomes 10 requests (from 8). A request of J-5 starts only when at least 10 s, one request's timeout, are left of the 30 s of the run.
- **FR-1.6** J-5 only adds. If one of its requests fails, times out, has no time left or cannot make its picture, the run is still `done`, every judgement is given as SRS-16 gives it, and what was already known is kept.
- **FR-1.7** J-5 makes no request, and nothing is given, after Stop, after the end of the turn, or when Opinion rules are switched off (SRS-16 FR-5.5, SRS-20 FR-6.1).

### FR-2: What causes it
- **FR-2.1** Each question that can be a problem (4 breakers, 9 main questions) has a cause list: 3 or 4 causes and `other` ("None of these describes it"). The lists are in Appendix B.
- **FR-2.2** The cause is a `choice` question worded with "if", so it does not claim that the problem exists. Example: "If the structure looks unclear, what is the main reason?" The second wording of FR-2.3 is "What would best explain it if the structure looked unclear?" Appendix B has the phrase for each question.
- **FR-2.3** It is asked twice in the same request: a second wording, with the options in the reverse order and `other` last (as SRS-16 FR-8.2).
- **FR-2.4** A cause is known only when both answers are the same option, both have a confidence of at least 0.8, and the option is not `other`. Otherwise the cause is unclear, and the finding says nothing about it.

### FR-3: Where it is
- **FR-3.1** The screen request uses the screen's picture (SRS-16 FR-4.1, with its first screen cut) with 2 to 8 marks. The parts are chosen from the lint tree of J-0:
  1. Start with the visible children of the screen. While there is only one, go down to its children.
  2. Leave out a part that covers the whole picture, lies outside it, or is under 16 px on its longest side in the picture.
  3. Apply SRS-21's surface parent rule (FR-3.1 to FR-3.4, FR-3.8) and keep the top of each surface. A card drawn as a loose rectangle with texts on it is then one part.
  4. Keep the 8 largest, and number them from top to bottom, then left to right.
- **FR-3.2** A mark is a small numbered tag with a thin outline of the part. The tag sits outside the part when there is room, and never covers a text. Marks are drawn only for J-5: every other stage keeps the clean picture, so marks cannot change a judgement.
- **FR-3.3** The run keeps the list of mark and layer id made with the picture. An answer is always read with that list, even if the user edits the design meanwhile.
- **FR-3.4** The place is a `choice` question with the options `1` to `n` ("The part marked 1"), `whole` ("The whole of it") and `other` ("None of these"). It is asked twice as in FR-2.3, and is known only under the rule of FR-2.4.
- **FR-3.5** With fewer than 2 parts, or when the marks cannot be drawn, the place is not asked. Cause and impact are asked on the clean picture.
- **FR-3.6** Zoom. When the screen request found a part, the part with the highest-impact problem is pictured on its own (SRS-16 unit picture) with marks on its own children, chosen as in FR-3.1. The zoom asks about the problems that pointed at that part: the place again, and the cause again where it was unclear. There is no zoom when the part has fewer than 2 parts of its own, or its picture does not fit SRS-16's size limits.
- **FR-3.7** A zoom can make a place more exact or fill in an unclear cause. It never removes something known: with an unclear, `whole` or failed zoom, the place stays the part of the screen request.
- **FR-3.8** An unclear place is shown as the screen, as today.
- **FR-3.9** Only numbers are sent. Layer names, texts and ids are not added to the request (SRS-16 NFR-6).

### FR-4: How noticeable it is
- **FR-4.1** Impact is a `score` question with four levels. Its wording: "How noticeable is this to someone looking at the design for the first time: <the problem>?"

  | Score | Level text |
  |---|---|
  | 0 | Not visible |
  | 1 | Visible only when you look for it |
  | 2 | Noticeable at a normal look |
  | 3 | One of the first things you see |

- **FR-4.2** For a problem of an Opinion rule it is asked in the screen request, about the whole screen. For a lint finding it is asked in J-3, in the request that already pictures the finding's unit: one question per rule flagged on that unit, at most 4, warnings first. J-3 keeps its cap of 4 units.
- **FR-4.3** Units with an SRS-16 check keep their place in J-3. Units that only have impact questions use the slots that are left, warnings first, then the larger excess. B-4 (contrast), Q-9 (small targets and text) and B-10T are never asked: contrast and target size matter to people who cannot see or tap them well, whatever a model finds noticeable. Their impact reads "Not judged".
- **FR-4.4** Reading: with a confidence under 0.8, or no valid answer, the impact is **Not judged**. Otherwise a score from 2.0 is **High**, from 1.0 **Medium**, below 1.0 **Low**. These are provisional until S-2 (§8.2).
- **FR-4.5** Impact never changes a level, removes a finding, or changes where it is sent. A Low impact is not an excuse: a lint Warning stays a Warning.
- **FR-4.6** Within one level, findings are ordered High, Medium, Not judged, Low, then as today (the larger excess first). This holds in the list and in the agent's blocks.
- **FR-4.7** The impact of a finding is kept with its key until the finding changes or the file is closed. It is not saved between sessions.
- **FR-4.8** When no judge has run, no impact is shown at all. The product never makes up an impact from a rule or a measurement.

### FR-5: The question set
- **FR-5.1** The cause lists, the place and impact wordings and the impact levels are part of the versioned question set in `judgeQuestions.js` (SRS-16 FR-13.1). Effects and advice are texts for people and are not part of it.
- **FR-5.2** All questions of a request are answered apart from each other (SRS-16 §1.1). A screen request has at most 15 questions: 3 problems × (2 cause + 2 place + 1 impact). A zoom request has at most 12: 3 problems × (2 place + 2 cause).
- **FR-5.3** The new version changes the key of every stored judgement, so judgements that the agent dismissed before can come back once (SRS-16 R-15). Lint keys do not change.
- **FR-5.4** The cache (SRS-16 FR-14) covers J-5: its key already holds the picture, with its marks, and the question names.

### FR-6: What the user sees
- **FR-6.1** Opinion findings appear in the list under the message box, in the sections Issues, Warnings and Hints. Each finding card has these parts, in this order:

  | Part | Lint | Opinion |
  |---|---|---|
  | Name and level | As today | The rule's name (SRS-20 Appendix A) |
  | Path | As today | Screen, then the place when it is known |
  | What | The measurement, as today | The cause when known, else the rule's summary |
  | Why it matters | The rule's effect | The rule's effect |
  | Impact | "Impact: High, one of the first things you see". Left out when no judge ran; "Impact: not judged" when it ran without a clear answer | The same |
  | Try | The fix, as today | The advice of the cause; left out when the cause is unclear |
  | Source | "Measured" | "Opinion, can be wrong" |

- **FR-6.2** No probabilities, scores or question ids are shown. A model's number looks more exact than it is (SRS-16 R-1).
- **FR-6.3** "Why it matters" is always visible, not in a tooltip. A card stays readable at the panel's smallest width of 320 px.
- **FR-6.4** Impact is written in words. It may have an icon, but never colour alone.
- **FR-6.5** **Show** selects the place when it is known, else the screen. **Ignore** and **Restore** work as for lint, with the judgement's key. **Ask the agent to fix these** includes open Issues and Warnings of both types, with the cause, the place and the impact.
- **FR-6.6** An Opinion finding stays in the list until the same screen is judged again, it is ignored, it is dismissed, or the file is closed. When the screen has changed since the run, it gets the existing tag "May be out of date".
- **FR-6.7** A lint hint that an opinion confirmed is one card with the level Warning, never two cards. The card says "Measured, and visible to the decision model".
- **FR-6.8** The **Show me** switch is no longer locked for Opinion rules and confirmed Warnings (this replaces the lock of SRS-20 FR-3.6 and FR-5.2). Defaults: Issue and Warning on, Hint off. Stored settings hold no value for these switches (`guardrailSettings.js` drops locked ones), so existing users get the defaults.
- **FR-6.9** The list does not start a judge run. **Check again** repeats the lint only, as today, and costs nothing.

### FR-7: What the agent gets
- **FR-7.1** Each line of `<beauty-judgements>` adds the cause, the place (path and layer id), the impact and the advice, when known. The layer id of the place comes first in the line's `ids`.
- **FR-7.2** Each line of `<beauty-suggestions>` and of the `beauty-check` block adds the impact when known. The effect is given once per rule and block, on the first line of that rule.
- **FR-7.3** The opening text of the lint blocks says what can and what cannot be wrong: "These are measured, so the numbers are exact. A difference can still be intended." The text of the judgements block stays: those can be wrong.
- **FR-7.4** Limits: a lint line 480 characters (from 400), the suggestions block 4,000 (from 3,000), a judgement line 420 (from 260), the judgements block 3,000 (from 2,000). When a line is too long, the effect goes first, then the advice, then the message is cut as today. Ids are never cut.
- **FR-7.5** The rules for what is given do not change: routing, dismissals, ages and the number of items stay as in SRS-15, SRS-16 and SRS-20.

### FR-8: Log
- **FR-8.1** The local log (SRS-16 FR-12.3) also counts, per question: followed up, cause known, place known, place made more exact by the zoom; and per rule: impact High, Medium, Low and Not judged. Only counts are kept, in the browser, as today.
- **FR-8.2** With these counts and the existing "fixed by agent" and "dismissed by agent", one can see whether findings with a high impact are fixed more often. This is how the impression in §1 is checked.

## 6. Non-functional requirements

- **NFR-1 Only adds.** Every finding that SRS-15, SRS-16 and SRS-20 give is still given, at the same level, whatever J-5 or the impact questions answer.
- **NFR-2 Bounded cost.** At most 10 requests per run and 20 per user message. With SRS-16's estimate of 2,000 input tokens a request and SRS-20's price of $0.10 per 1M input tokens (Luna), that is at most about $0.002 per run and $0.004 per message. "Less than 1 cent per screen" (SRS-20 FR-2.4) still holds under that estimate. S-1 has to confirm the tokens.
- **NFR-3 Bounded time.** The run limit stays 30 s. A design without problems is not slower. One with problems waits for one or two more requests.
- **NFR-4 Pure reading.** Choosing the parts, reading the answers and merging the zoom are pure functions, tested without a network.
- **NFR-5 Privacy.** The same recipient gets the same kind of data: pictures of the screen and its parts. A zoom may picture a part at a higher resolution than before.
- **NFR-6 Accessible.** The card's parts are text in reading order. Source and impact are read out by a screen reader.
- **NFR-7 Plugin bundle.** All of this runs in the panel. Nothing under `src/plugin/` changes.

## 7. Constraints and risks

| ID | Risk | Mitigation |
|---|---|---|
| R-1 | The model invents a cause or a place because it is asked for one | `other` is always an option; the wording does not claim that there is a problem (FR-2.2); two agreeing, sure answers are needed (FR-2.4, FR-3.4); S-2 includes clean screens |
| R-2 | The two readings share one model and one picture, so they can agree and both be wrong | Accepted. The card says "Opinion, can be wrong". S-2 measures it |
| R-3 | Marks hide or change what is judged | Marks are used only after the judgement stands (FR-3.2) |
| R-4 | The model misreads a small number | At most 8 marks; tags drawn at a fixed size in the picture; S-3 checks it |
| R-5 | More text per finding makes the list longer | One sentence per part; hints stay collapsed; Opinion hints are off by default |
| R-6 | The agent works only on High impact | FR-4.5, and the agent rule stays "fix or dismiss each" |
| R-7 | The questions have never been tested with a real key | S-1 and S-2 come first (§8.2) |
| R-8 | On a flat design, lint findings belong to the screen, so their impact is judged on the whole screen and reads low | Accepted here; judging each surface is a later SRS (§3.2) |
| R-9 | On a tall page, only the first screen is followed up | As SRS-16 R-13 |

## 8. Decisions and spikes

### 8.1 Decisions

| ID | Question | Proposal | Status |
|---|---|---|---|
| D-1 | Show Opinion findings to the user? This changes SRS-16 D-4 and SRS-20's lock | Yes, Issues and Warnings by default (FR-6.8) | Proposed |
| D-2 | Requests per run | 10 (from 8): one screen request and one zoom | Proposed |
| D-3 | Ask the model for the impact, or set it per rule by hand? | Ask. A fixed value per rule would look like a measurement and be wrong for half the cases (FR-4.8) | Proposed |
| D-4 | Should a High impact turn a Hint into a Warning? | Not now. It would make small details harder to ignore, but the impact answers are untested. Decide with the counts of FR-8 | Proposed |
| D-5 | Show the model's probability? | No (FR-6.2) | Proposed |
| D-6 | Order when the impact is not judged | Between Medium and Low, so a missing answer does not bury a finding (FR-4.6) | Proposed |

### 8.2 Spikes, before the code of FR-1 to FR-4
- **S-1 The API.** Run SRS-16 S-1 with a real key and add one marked picture with a cause, a place and an impact question. Check the score scale first (0 to 3, or 1 to 4), the confidence of `choice` answers, tokens and time.
- **S-2 The questions.** On 20 screens labelled by the product owner (10 with a known problem, 5 with a fine page and one bad component, 5 clean): how often are cause, place and impact right, and how often unclear? A question stays only if it is right in at least 7 of 10 known answers. On clean screens, a followed-up problem counts as a false alarm.
- **S-3 The marks.** On 10 marked pictures, desktop and mobile: does the model read the right number when asked "which mark is on <an obvious part>?"

Effects, advice and the new card for lint (Part 1 in §11) do not need the spikes.

## 9. Acceptance criteria

| ID | Criterion | Covers |
|---|---|---|
| AC-1 | With a scripted model: a run without problems makes no J-5 request; with one problem, one screen request and one zoom; with five problems, three are asked about and five are given; after a breaker, J-5 runs and J-2 to J-4 do not | FR-1.1 to FR-1.4 |
| AC-2 | A run never makes more than 10 requests, and J-5 does not start with less than 10 s left | FR-1.5 |
| AC-3 | When the screen request or the zoom fails, times out or has no picture, the same judgements are given as without J-5, with what was known before | FR-1.6, FR-3.7, NFR-1 |
| AC-4 | After Stop, or with Opinion switched off, no J-5 request is made and nothing is given | FR-1.7 |
| AC-5 | Reading table for cause and place: equal and sure is known; different, unsure, `other`, missing or malformed is unclear | FR-2.4, FR-3.4 |
| AC-6 | Every problem question has a cause list with 3 or 4 causes and `other`; every cause has a text and an advice | FR-2.1, FR-5.1 |
| AC-7 | Parts on fixtures: a flat card is one part; a full-bleed background is left out; at most 8; numbering order; fewer than 2 parts asks no place | FR-3.1, FR-3.5 |
| AC-8 | A layer deleted or moved during the request does not change which layer a mark means | FR-3.3 |
| AC-9 | The pictures of J-1 to J-4 have no marks. No layer name, text or id is in a J-5 request | FR-3.2, FR-3.9 |
| AC-10 | Impact reading at 0.99, 1.0, 1.99 and 2.0, and at confidence 0.79 and 0.8. B-4, Q-9 and B-10T are never asked | FR-4.3, FR-4.4 |
| AC-11 | A unit with an SRS-16 check is never pushed out of J-3 by a unit with impact questions only | FR-4.3 |
| AC-12 | For each impact, the level, the routing and the number of findings are the same as without it; only the order changes | FR-4.5, FR-4.6, FR-7.5, NFR-1 |
| AC-13 | All 22 lint rules and 13 Opinion rules have an effect of at most 90 characters | FR-6.1, Appendix A |
| AC-14 | The card shows the parts of FR-6.1 for a lint finding without a run, a lint finding with an impact, and an Opinion finding with known and with unclear details. No number from the model is shown | FR-6.1 to FR-6.4 |
| AC-15 | Show, Ignore, Restore and "Ask the agent to fix these" work for an Opinion finding; it is replaced by the next run of its screen; a confirmed hint is one card | FR-6.5 to FR-6.7 |
| AC-16 | Show me is live for Opinion rules, with the defaults of FR-6.8 for new and existing users | FR-6.8 |
| AC-17 | The agent's blocks hold the new parts, give an effect once per rule, stay in the limits of FR-7.4 and never cut an id | FR-7 |
| AC-18 | The log counts of FR-8.1 | FR-8 |
| AC-19 | `npm run test:formal:srs24` passes | §10 |

## 10. Formal verification

Model: [`specs/quint/srs24_follow_up.qnt`](../../../specs/quint/srs24_follow_up.qnt), checked with Quint 0.33.1. Quint fits because the rules are about the order of requests and about what may change between a request and its answer.

State: the switches (Opinion on, inside a turn), the stage, the requests used, what each of six items settled to (a breaker, three screen questions, a lint warning, a lint hint), the request in progress, the list of marks made with its picture, what a mark would mean now, the details found, and ghost logs. Actions: the SRS-16 stages in short form, the screen request, the zoom, an answer with any content, a failed request, delivery; and at any time an edit by the user during a request, the switch going off, and Stop.

### 10.1 Requirements covered

@@TABLE@@

`quint test` also checks the reading functions and the zoom merge on fixed values (`readingTest`), the largest run of 10 requests with no third follow-up (`fullBudgetTest`), and a failed follow-up after a breaker (`failedFollowUpKeepsBreakerTest`).

### 10.2 Checks run (2026-12-25)

@@CHECKS@@

A passing bounded check is evidence, not proof. The bounds are the ones in the table, with 6 items, 2 marks and one run.

### 10.3 Simplifications
- A request asks about at most 2 judgements in the model and 3 in the product, so that three screen problems can exceed the cap.
- All judgements of one request get the same answers, and "sure" is a yes or no instead of a confidence.
- The two lint items share one impact answer. SRS-16's own stages are only counted; `srs16_judge_cascade.qnt` models them.
- When both the screen's part and a layer inside it are known, the model checks that nothing known is lost, not that the inner layer is really inside the part.

### 10.4 Not covered

| Requirement | Why, and what checks it instead |
|---|---|
| FR-1.4 (order), FR-3.1, FR-3.6 (which part), FR-4.3, FR-4.6 | Sorting and geometry: unit tests (AC-1, AC-7, AC-11, AC-12). The surface rule itself is proved in Lean in SRS-21 |
| FR-1.5 (10 s left) | Time is not modelled: AC-2 with a fake clock |
| FR-4.4 thresholds (1.0, 2.0, 0.8) | The model has "sure" and four whole scores: AC-10 |
| FR-2.1 to FR-2.3, FR-4.1, FR-5, Appendix B | Wording and data: AC-6. Whether the questions are any good: S-2 |
| FR-3.2, FR-3.5, FR-3.9 | Drawing and request contents: AC-7, AC-9, S-3 |
| FR-4.7, FR-4.8, FR-6, Appendix A | Interface, texts and storage: AC-13 to AC-16 |
| FR-7, FR-8 | Text formatting and counting: AC-17, AC-18 |
| NFR-2 (tokens and price), NFR-3 | Depend on the provider: S-1 |

## 11. Implementation

| Part | Content | Needs |
|---|---|---|
| 1. Clear lint | Effects for lint, the new card for lint findings, the agent's lint text (FR-6.1 to FR-6.4 for lint, FR-7.2 to FR-7.4 for lint) | Nothing. Can ship alone |
| 2. Spikes | S-1 to S-3 | A provider key; labels by the product owner |
| 3. Opinion in the list | FR-6.5 to FR-6.9, Opinion effects | D-1 |
| 4. Impact | FR-4 | Part 2, D-3 |
| 5. Follow-up | FR-1 to FR-3, FR-5, FR-7.1, FR-8 | Part 2, D-2 |

| File | Change |
|---|---|
| `src/assets/judgeQuestions.js` | Cause lists, place and impact questions |
| `src/assets/findingTexts.js` (new) | Effects (Appendix A) and advice (Appendix B) |
| `src/utils/judgeFollowUp.js` (new) | Parts, questions, reading, zoom merge. Pure |
| `src/utils/judgeCascade.js`, `judgeCombine.js` | Stage J-5, `MAX_REQUESTS` 10, impact questions in J-3 |
| `src/utils/judgePicture.js`, `src/utils/lookAt.js` | Marks on a picture. The agent's `look-at` tool does not get them |
| `src/utils/judgeBlock.js`, `beautySuggestions.js` | The agent's text and order |
| `src/stores/judgeStore.js`, `beautyLintStore.js` | Judgements and impacts for the list |
| `src/components/Chat/Footer/BeautyFinding.jsx`, `BeautyList.jsx` | The card |
| `src/utils/guardrailRules.js`, `guardrailTableView.js` | The Show me lock goes |
| `src/utils/judgeLog.js` | Counts |

## 12. Changes to other documents

Made when this SRS is accepted, not before:

| Document | Change |
|---|---|
| SRS-16 FR-3.3, FR-3.6, NFR-2, D-4 | J-5 after a breaker; 10 requests; the user sees judgements |
| `specs/lean/srs16/Srs16/Budget.lean` | `maxRequests` 10; `breaker_stops` becomes "at most 3 requests after a breaker" (its own, the screen request and the zoom); `per_message` 20 |
| SRS-20 FR-3.6, FR-5.2, FR-11.7, §3.2, and `srs20_guardrails_settings.qnt` | Show me is live for Opinion rules and confirmed Warnings |
| `docs/guardrails.md` | "Opinion findings are never shown there" is no longer true; impact and the follow-up are explained |

## Appendix A. Why it matters (effects)

Draft texts, for the product owner to review. At most 90 characters each.

| Rule | Name | Effect |
|---|---|---|
| B-1 | Off centre | It looks like a mistake, most of all in buttons and icons. |
| B-2 | Nearly aligned | The edge looks wobbly, even when people cannot say why. |
| B-3 | Uneven spacing | The row looks unplanned, and items seem to belong together when they do not. |
| B-4 | Low contrast | Some people cannot read this text, above all in sunlight or with low vision. |
| B-5 | Type sizes too close | Text levels or lines are harder to follow, so scanning takes longer. |
| B-6 | Grouping | People connect a label or item with the wrong neighbour. |
| B-7 | Balance | The eye is pulled to one side and the rest looks empty. |
| B-8 | Colour harmony | The colours compete, and attention goes to the wrong place. |
| B-9 | Near-duplicate values | The same thing looks slightly different each time, which reads as careless. |
| B-10 | Alignment lines | Without shared lines the layout looks scattered and is slower to scan. |
| B-11 | Repeated parts | One copy stands out for no reason, so people look for a meaning. |
| B-10T | Rule of thirds | The main subject may feel less lively in the frame. |
| Q-1 | Side margins | The content edge jumps as people scroll, so the page looks untidy. |
| Q-2 | Too close to the edge | The content looks cramped, or as if it was cut off. |
| Q-3 | Empty space | The box looks unfinished, as if something is missing. |
| Q-4 | Spacing rhythm | Without a steady rhythm, sections are harder to tell apart. |
| Q-5 | Crowded neighbours | Items seem to touch, so they are harder to read and to tap. |
| Q-6 | Text that does not fit | Words are cut or overlap, so people miss information. |
| Q-7 | Incomplete repeats | One item looks broken or unfinished next to the others. |
| Q-8 | Card paddings | Cards of one kind look like different kinds. |
| Q-9 | Small targets and text | People tap the wrong thing or have to zoom in to read. |
| Q-10 | Nested corner radii | The corner looks uneven, because the gap changes around the curve. |
| J:proximity | Related items apart | People connect items with the wrong neighbour. |
| J:structure | Unclear structure | People cannot tell where to start or what belongs together. |
| J:pragnanz | Hard to read at a glance | People need longer to understand what the page offers. |
| J:focal_point | No focal point | The main message or action is easy to miss. |
| J:unreadable | Unreadable text | People miss important text or give up reading. |
| J:figure_ground | Blends into the background | People overlook elements that they need. |
| J:clash | Colours clash | The colours tire the eye and distract from the content. |
| J:colour | Mismatched colours | The design does not feel like one brand or one mood. |
| J:similarity | Inconsistent look for the same role | People cannot tell what is clickable or what matters most. |
| J:overlap | Hidden content | People cannot see or use what is covered. |
| J:broken | Broken layout | People may think that the page did not load properly, and trust it less. |
| J:engagement | Generic look | The design is easy to forget and looks like any other. |
| J:craft | Rough details | Small slips make the whole product look less trustworthy. |

## Appendix B. Causes and advice

Provisional until S-2. Each list also has `other`. The first column has the phrase used in the questions of FR-2.2. "What" is the text on the card, and also the option's description for the model.

| Question | Cause | What | Try |
|---|---|---|---|
| `overlap`: content is hidden | `text_covered` | A text is covered by something on top of it | Move one of them, or bring the text to the front |
| | `parts_collide` | Two parts run into each other | Give them room, or put them in one layout |
| | `cut_off` | Something is cut off at an edge | Make the box larger or the content smaller |
| `unreadable`: important text is hard to read | `low_contrast` | The text and its background are too similar | Use a darker or lighter text colour |
| | `busy_background` | The text sits on a busy picture | Put a plain or dimmed area behind the text |
| | `too_small` | The text is too small | Use a larger size |
| `clash`: colours clash | `two_strong` | Two strong colours compete | Keep one strong colour and calm the other |
| | `odd_one` | One colour does not belong with the rest | Replace it with one from the palette |
| | `vibrating` | Coloured text or shapes flicker on a coloured background | Use a neutral colour for one of them |
| `broken`: the layout looks broken | `missing_content` | Something seems to be missing | Fill the empty part or remove it |
| | `placeholder` | Placeholder content is still there | Replace it with real content |
| | `out_of_place` | Parts sit where they do not belong | Move them back to their group |
| | `overflow` | Content runs out of its box | Make the box fit the content |
| `structure`: the structure is unclear | `too_many` | Too many things compete in the same space | Remove or merge parts, or give each group more room |
| | `no_grid` | Parts do not share a grid | Line them up on common columns |
| | `no_groups` | It is not clear what belongs together | Group related parts and separate the groups |
| | `uneven_space` | The space between parts is uneven | Use one spacing between parts of the same level |
| `engagement`: the design looks generic | `no_visual` | There is no image or graphic of interest | Add one strong visual that fits the content |
| | `flat_type` | All text looks alike | Make the main heading clearly larger or bolder |
| | `no_accent` | No colour draws attention | Use one accent colour for the main action |
| `colour`: the colours do not work together | `too_many_colours` | There are too many different colours | Keep one or two main colours and neutrals |
| | `wrong_mood` | The colours do not fit the mood | Choose a palette that fits the intended mood |
| | `flat_palette` | The colours are too alike to guide the eye | Add contrast between the levels |
| `craft`: the details look rough | `spacing_slips` | Spacing differs in small ways | Use the same paddings and gaps for the same parts |
| | `mixed_type` | Text styles are mixed | Use a few text styles throughout |
| | `mixed_shapes` | Corners, lines or icons differ in style | Use one corner radius, line width and icon set |
| `proximity`: related elements do not sit together | `label_far` | A label is far from what it describes | Move the label closer to it |
| | `groups_merge` | Two groups run together | Add space between the groups |
| | `group_split` | One group is split apart | Reduce the space inside the group |
| `similarity`: elements with the same role look different | `buttons` | Buttons of the same kind look different | Use one button style per kind |
| | `cards` | Cards of the same kind look different | Use one card style |
| | `text_levels` | Headings of the same level look different | Use one text style per level |
| `figure_ground`: main elements do not stand out | `weak_contrast` | Elements and background are too similar | Increase the difference in colour or lightness |
| | `busy_background` | The background is too busy | Simplify or dim the background |
| | `no_edges` | The edges of parts are hard to see | Add a fill, a border or a shadow |
| `pragnanz`: the layout does not read as one structure | `mixed_layouts` | Sections follow different layouts | Use one layout pattern for similar sections |
| | `stray_parts` | Some parts stand apart from the rest | Connect them to a group or remove them |
| | `no_order` | There is no clear reading order | Order the parts from most to least important |
| `focal_point`: no element stands out | `rivals` | Several elements are equally strong | Make one stronger and calm the others |
| | `too_weak` | The main element is too weak | Make it larger, bolder or more contrasting |
| | `none_present` | There is no main element | Add one clear heading or action |
