# SRS-24: Clear findings

**Document ID:** SRS-24
**Title:** The decision model is asked more in its first request, answers follow-up questions about each problem it sees (what causes it, where it is, how noticeable it is), and every guardrail finding, measured or judged, tells the user and the agent what is wrong, where, why it matters and what to do
**Version:** 1.2
**Status:** Version 1.2 (FR-10 to FR-12) was approved for implementation by the product owner on 2026-12-28. Its four parts are built (§11). Up to version 1.1, all eight parts are built and reviewed (§11), with the routes of Part 8 switched off; the other decisions of §8.1 and the texts of Appendix A, Appendix B (the causes) and Appendix C wait for the product owner; those of Appendix B.1 are approved (D-17). The formal models are checked (§10). Checked by hand in Penpot on 2026-12-30: the review card, groups, the first-time note and 320 px pass (§10.7), and S-3 was run (§8.2); a pass by a person with a screen reader is still open
**Last updated:** 2026-12-29
**Depends on:** SRS-15 (beauty linter, findings list), SRS-16 (judge cascade), SRS-17 (Q rules), SRS-20 (guardrail table and routing), SRS-21 (surface parent rule, reused for the marks)

### Counts since SRS-25 and SRS-26 (1 January 2027)

- The table now has 55 rules, 36 Lint and 19 Opinion (48 reported Lint levels and 38 Opinion levels, 24 rules with one level), after the health rules of SRS-25 and the Reuse rules of SRS-26. The counts in this document are those of its own date.

### Changes from version 1.1

- **FR-10, FR-11, FR-12, AC-40 to AC-52, D-18 to D-21** Opinions move from the list under the message box to a card in the chat, "AI review". The list keeps the measured findings only and is called "Page check". Each says what it covers.
- **FR-6.1, FR-6.5, FR-6.6, FR-6.8, FR-6.9** Where these speak of Opinion findings in the list, FR-10 to FR-12 replace the place. The parts of a card, the life of a finding and its Ignore stay. The Hint row of Show me changes once (D-20).
- **§10.5** A second formal model.
- **FR-7.4, NFR-1, AC-53, D-22** In the agent's text the Hint of `main_action` comes first among the Unsure lines; another Unsure line may give way.
- **FR-11.4, FR-12.4, §10.6, §12** Groups and the first-time note are built (Parts 3 and 4), with a Lean model of the groups and a Quint model of the note; the table of §12 says what is done.

### Changes from version 1.0

- **FR-9.1, FR-9.8, AC-27, AC-33, D-15** Two readings of `main_action` that choose the same fault, both with a confidence of at least 0.5 and neither of 0.8, give a Hint instead of nothing. Below 0.5 they are no usable answer, as before: a Hint card that an earlier run left is then kept and tagged (FR-6.6). `main_action` gets a Hint level; stored settings keep the rule off where it was off (FR-6.8, AC-35).
- **FR-6.1, FR-6.6, FR-9.7, AC-34** A finding whose question was asked again without a usable answer stays, tagged "Not confirmed by the latest review", below the current ones.
- **FR-9.15, AC-36** A category that is the name of the screen is ignored.
- **FR-6.1, FR-7.1, FR-7.4, Appendix B.1, AC-37, AC-38** A general advice while the cause is unclear; in the agent's text it gives way first.
- **FR-8.4, FR-6.2, AC-39** Diagnostic lines in the tool output of `beauty-judge`, never sent to the agent's model. A number in them is never printed on the other side of a limit.
- **FR-6.1, FR-6.5, AC-15, D-16** "Ask the agent to fix these" leaves out a finding tagged "Not confirmed by the latest review".

### Changes from version 0.10
- All parts are built. **§8.8** records the runs of the final code with the real model, **§10.2** the exhaustive checks of the final formal models, **§11** the state of each part.

### Changes from version 0.9
- Parts 6 and 7 are built: the follow-up (J-5) and the zoom. The impact of an Opinion finding is asked in J-1 and J-2 (§8.7), and J-5 asks cause and place only (FR-4.2, FR-5.2).
- The readings chosen while building are noted at FR-1 to FR-3, FR-6.5, FR-7.4 and FR-9.7. §10 records the checks.

### Changes from version 0.8
- Parts 5 and 8 are built and reviewed (§11). Routes are off.
- **§8.6, §8.7** First runs of the built code with the real model, and the measurements that decide the place wording and where the impact of an Opinion finding is asked. Part 6 changes the requirements to match.

### Changes from version 0.7
- Parts 1, 3 and 4 are built and reviewed (§11). The readings chosen while building are noted at the requirements.
- **§8.5** The cause questions, measured before Part 6 is built.

### Changes from version 0.6
From a second round of measurements, on 16 new pages with small flaws (§8.4):
- **FR-4.4** The impact is the level nearest to the score. The confidence is not used: it is always low for a score between two levels, and would have thrown away half of the right answers.
- **§8.4** The new questions find obvious faults, but few small ones. Impact on lint findings is what helps with small details.
- **§8.1** Building goes on with the decisions as proposed.

### Changes from version 0.5
From the measurements of §8.3 (14 test pages, about 180 real requests):
- **FR-2.4** Two equal answers are enough when one of them is sure. The stricter rule threw away right answers.
- **FR-9.7** One fault that several questions see is told once.
- **Appendix C.4** New explanations for `has_progress` and `has_decoration`.
- **D-14, R-11** The number of questions in a request does not change the answers.

### Changes from version 0.4
A second independent review (20 findings, on FR-9 and Appendix C) and the first real requests to the model (§8.3). The main changes:
- **Appendix C.4** 39 kinds instead of 29: added are tabs, text on a picture, key figure, price, map, rating or quote, contact, event details, device frame and decoration. The column "Known from layers" now says what the code really recognises, which is little.
- **FR-9.13** Comparing with the layers is off until the layers can be recognised reliably.
- **`broken`, `main_action`, `blank`** Narrower, so an unfinished design is not called broken, a dashboard is not blamed for having many actions, and one answer cannot silence the others.
- **FR-9.12** Explanations are confirmed by a first measurement. **NFR-2** has measured tokens.
- **FR-7.4, FR-8.3, FR-9.14** Room for the new lines, counts for them, and a switch.

### Changes from version 0.3
- **FR-9.11, Appendix C.4** The four "how many" questions become 29 yes/no questions on what is seen: page parts, containers, actions, inputs, content and feedback.
- **FR-9.12, Appendix C** Every question of the first request now explains to the model what a yes and a no mean for us.
- **FR-9.13** What is seen is compared with the layers, and with what that kind of screen usually needs.

### Changes from version 0.2
- **FR-9, Appendix C (new)** More questions in the first request, at no extra request on a clean design. Six can give a finding, three say what the picture shows, and the others say what is seen on it.
- **FR-9.2** "Colours clash" no longer ends the run, and "broken or unfinished" becomes "broken".
- **§8.1** Decisions D-8 to D-14. **§10** The model covers the new first request.

### Changes from version 0.1
An independent review checked version 0.1 against the code (20 findings). The main changes:
- **Rules that are off (FR-6.8).** Rules that a user switched off stay off when Show me is unlocked.
- **FR-4.9, FR-7.2** Say how the impact of a lint finding reaches the agent and the user. In version 0.1 it almost never did.
- **FR-3.1, FR-3.4** Marks have names that keep their order when reversed, and a screen made of a background and one wrapper gets marks.
- **FR-4.3, FR-4.6** Impact questions add at most 2 pictures to a run, and a low impact never moves a finding down.
- **FR-5** The follow-up questions have their own version, so tuning them does not bring back dismissed findings.
- **Appendices** Effects match what each rule variant measures; cause lists no longer repeat what the judgement already said.
- **§10** The model also checks that details stay with the right finding, the breaker's budget and a late breaker.

## 1. Purpose

A finding today says that something is wrong, but not enough to act on it:

- **The decision model's answers are too coarse.** "The structure is unclear" does not say what makes it unclear or which part of the screen to look at.
- **The first request asks little and can end the run.** It has 4 yes/no questions. One confident yes ends the run, so after a colour clash nobody looks at the structure or confirms a measured hint.
- **The user does not see them.** Open Opinion findings go only to the agent. The user sees one only after the agent has dismissed it.
- **Lint findings give a measurement, not a consequence.** "Gaps between the 4 cards are 16, 16 and 20 px" is exact, but does not say why anyone would care or how visible it is. The product owner's impression is that the agent ignores small details for this reason.

While the agent draws, no judge runs, so only the fixed "why it matters" text can help there. The impact is known only after a judge run (FR-4.9).

This SRS adds a follow-up stage to the judge cascade and one common shape for every finding: **what, where, why it matters, impact, fix**.

### 1.1 Example

Today the agent gets, and the user does not see:

> Looks wrong (Warning), Pricing: the structure is unclear (structure 0.8 …)

With this SRS both get:

> **Unclear structure** (Warning) · Pricing › Plans › Pro
> **What:** it is not clear what belongs together.
> **Why it matters:** people cannot see how the content is organised.
> **Impact:** High, one of the first things you see.
> **Try:** group related parts and separate the groups.

## 2. Current state

| Item | Today | Source |
|---|---|---|
| Cascade | J-0 lint, J-1 breakers, J-2 main questions, J-3 checks of at most 4 flagged units, J-4 confirm (at most 2 requests). At most 8 requests and 30 s per run, 2 runs per user message | `src/utils/judgeCascade.js`, `src/utils/judgeCombine.js` |
| First request (J-1) | 4 yes/no questions: hidden content, unreadable text, clashing colours, "broken or unfinished" (two things in one question). Any confident yes ends the run | `src/assets/judgeQuestions.js`, `src/utils/judgeCascade.js` |
| Question types | Yes/no (`noul`), choice, score. No free text and no boxes | `src/utils/decisionClient.js` |
| Opinion findings | Breakers and main questions look at the whole screen, so their finding names the screen only | `src/utils/judgeBlock.js` |
| Lint findings | `message` (the measurement), `fix.text`, `owner.path`, `level`, `excess`. No text on the consequence | `src/plugin/beautyRules/`, `src/components/Chat/Footer/BeautyFinding.jsx` |
| Findings list | Shows lint only. "Show me" is locked off for Opinion rules and for a Warning that an opinion confirmed | `isLocked` in `src/utils/guardrailRules.js`; SRS-20 FR-3.6 |
| Agent's text | The block opens with "They can be wrong", for exact measurements too | `HEADER` in `src/utils/beautySuggestions.js` |
| Tests of the model | SRS-16 S-1 (the API with a real key) and S-2 (are the questions any good) are marked "not run" | SRS-16 §8.1, §8.2 |

## 3. Scope

### 3.1 In scope
- 48 more questions in the first request, explanations for all of them, and two changes to the four that are there (FR-9).
- A follow-up stage (J-5) with questions on cause and place, and an impact question for Opinion findings in the request that asks the question (FR-4.2).
- An impact question for lint findings, in requests the cascade already makes.
- A plain "why it matters" text for all 24 lint rules (22 of SRS-15 and SRS-17, and Q-11 and Q-12 of SRS-28) and 19 Opinion rules (13 of before and 6 new).
- Opinion findings in the list under the message box. *Replaced by FR-10 and FR-11.1 (version 1.2):* they are on the AI review card in the chat.
- The new parts in the agent's blocks.

### 3.2 Out of scope (candidates for later SRSs)
- Running the guardrails from the Diagnosis panel, and "probably …" labels there.
- Agree and Disagree buttons, and saving examples as a data set.
- Judging each surface of a screen on its own (questions per card, button or area).
- Changing the other SRS-16 questions, the thresholds or the first screen cut.
- Merging the first and the second request. It would save one request on most runs, but puts about 73 questions in one, and whether the answers stay apart at that size is unknown. S-1 measures it.
- Changing a finding's level because of its impact (D-4).

## 4. Definitions

- **Stopping breaker.** Hidden content, unreadable text or broken layout: a confident yes ends the SRS-16 stages.
- **First-look question.** One of the 48 new questions of the first request (Appendix C): six **finding questions**, three **picture questions** (what the picture shows) and 39 **inventory questions** (what is seen on it).
- **Explanation.** What a yes and a no mean for us, sent with the question (FR-9.12).
- **Problem.** A judgement of an Opinion rule with the outcome breaker or perceptual ("Looks wrong"), or a finding question answered with its fault, after the confirm stage. An unsure judgement is not a problem.
- **Cause.** One option of a fixed list per question (Appendix B).
- **Place.** The layer where the problem mostly is, or the whole screen, or unclear.
- **Mark.** A number drawn next to a part on the picture. The model answers with the number, never with a name.
- **Impact.** How noticeable a problem is to someone looking at the design: High, Medium, Low, or not judged.
- **Effect.** A fixed sentence per rule on why the problem matters (Appendix A).
- **Screen request, zoom request.** The first and the second request of J-5.

## 5. Functional requirements

### FR-1: The follow-up stage (J-5)
- **FR-1.1** J-5 runs after J-4, or directly after J-1 when a breaker fired. It is the last stage.
- **FR-1.2** Only problems (§4) are followed up. With no problem, J-5 makes no request. Lint findings are not followed up: the lint already knows their cause and place, and FR-4 asks their impact.
- **FR-1.3** A stopping breaker still ends the SRS-16 stages (SRS-16 FR-3.3). J-5 is the only stage that may follow it, because a broken screen is where cause and place help most.
- **FR-1.4** J-5 makes at most 2 requests: one screen request about at most 3 problems, then at most one zoom request (FR-3.6). Problems are taken in this order: breakers, `uneven`, the main questions, the other finding questions. `uneven` and the main questions come early because they say least without a cause and a place. Problems beyond 3 are given without details.
- **FR-1.5** The run's cap becomes 10 requests (from 8). The run limit stays 30 s. A step of J-5, its picture included, starts only when at least 5 s are left, and its request times out after 10 s or 1 s before the run limit, whichever comes first. So J-5 can never turn a finished run into a failed one.
- **FR-1.6** J-5 only adds. If one of its requests fails, times out, has no time left or cannot make its picture, the run is still `done`, every judgement is given as SRS-16 gives it, and what was already known is kept.
- **FR-1.7** J-5 makes no request, and nothing is given, after Stop, after the end of the turn, or when Opinion rules are switched off (SRS-16 FR-5.5, SRS-20 FR-6.1).

### FR-2: What causes it
- **FR-2.1** The 4 breakers, the 9 main questions and `uneven` have a cause list: 2 to 4 causes and `other` ("None of these describes it"). A main question is a problem only when its twin agrees (SRS-16 FR-6.3), so a cause must say more than the twin already does. The lists are in Appendix B. The other five finding questions already name the cause, so for them only the place is asked in J-5, and what to try comes from Appendix C. *As built (Part 6):* the phrases used in the questions are in `judgeQuestions.js`, next to the causes.
- **FR-2.2** The cause is a `choice` question worded with "if", so it does not claim that the problem exists. Example: "If the structure looks unclear, what is the main reason?" The second wording of FR-2.3 is "What would best explain it if the structure looked unclear?" The phrase for each question is in `src/assets/judgeQuestions.js` (`FOLLOW_UP_CONTENT`), next to its causes.
- **FR-2.3** It is asked twice in the same request: a second wording, with the options in the reverse order and `other` last (as SRS-16 FR-8.2).
- **FR-2.4** A cause is known only when both answers are the same option, at least one of them has a confidence of at least 0.8, and the option is not `other`. Otherwise the cause is unclear, and the finding says nothing about it.

  *As built (Part 6):* a follow-up with nothing to ask (no cause list and no marks) makes no request. A follow-up starts only after the SRS-16 stages ended well; after a failed stage there is none. A run limit that falls in J-5 leaves the run `done`. A file change stops the follow-up and keeps the run.

### FR-3: Where it is
- **FR-3.1** The screen request uses the screen's picture (SRS-16 FR-4.1, with its first screen cut) with 2 to 8 marks. The parts are chosen from the lint tree of J-0:
  1. Start with the visible children of the screen.
  2. Leave out a part that has no children and covers the whole picture (a background), a part outside the picture, and a part under 16 px on its longest side in the picture.
  3. Apply SRS-21's surface parent rule (FR-3.1 to FR-3.4, FR-3.8) and keep the top of each surface. A card drawn as a loose rectangle with texts on it is then one part.
  4. While one part is left and it has children, repeat from step 2 with its children.
  5. While there are fewer than 5 parts: take the part with the largest visible area. If that area is at least the sum of the visible areas of all other parts, the part has 2 or more parts of its own (steps 2 to 4) and the total stays at most 8, put its parts in its place; else stop. A header and the content are then opened into what the content holds; three equal cards stay three. The name of an opened part is in the path of its parts. (Measured: with only the header and the content marked, 3 of 14 places were wrong; with the content opened, 22 places gave no wrong one.)
  6. Keep the 8 largest, and number them from top to bottom, then left to right.

  The rule's functions (`pickStacks`, `pickSurfaceParents`) are reused through an adapter, because the lint tree has another shape than the Diagnosis tree: boxes as `x`, `y`, `width`, `height`, children bottom first, and `fills` instead of `paint`. A rectangle, ellipse or image is a container when it has a visible fill or is an image.
- **FR-3.2** A mark is a small numbered tag with a thin outline of the part, drawn in the panel on the picture that the run already has, so there is no new export for the screen request. The tag sits outside the part when there is room, and never covers a text. Marks are drawn only for J-5: every other stage keeps the clean picture, so marks cannot change a judgement.
- **FR-3.3** The run keeps the list of mark and layer id made with the picture. An answer is always read with that list, even if the user edits the design meanwhile.
- **FR-3.4** The place is a `choice` question with the options `part_1` to `part_n` ("The part marked 1"), `whole` ("The whole of it") and `other` ("None of these"). The names are not bare numbers, because JavaScript always lists keys that look like numbers in rising order, so a reversed order would be lost. It is asked twice: a second wording, with the parts in the reverse order, then `whole`, then `other`. It is known only under the rule of FR-2.4.
- **FR-3.5** With fewer than 2 parts, without a lint tree (the lint failed or was cut), or when the marks cannot be drawn, the place is not asked. The cause is asked on the clean picture.
- **FR-3.6** Zoom. When the screen request found a part, one part is pictured on its own (SRS-16 unit picture) with marks on its own children, chosen as in FR-3.1, large parts opened included. It is the part with the highest impact; at a tie, the one with more problems; then the first in the order of FR-1.4. The zoom asks about the problems that pointed at that part: the place again, and the cause again where it was unclear. There is no zoom when the part has fewer than 2 parts of its own, or its picture does not fit SRS-16's size limits.
- **FR-3.7** A zoom can make a place more exact or fill in an unclear cause. It never removes or replaces a known cause or an impact, and with an unclear, `whole` or failed zoom the place stays the part of the screen request.
- **FR-3.8** An unclear place is shown as the screen, as today.
- **FR-3.9** Only numbers are sent. Layer names, texts and ids are not added to the request (SRS-16 NFR-6).
  *As built (Parts 6 and 7):* the zoom's picture is newer than the lint tree of J-0, so the layers are read again after it (no model request, at most 3 s). There is a zoom only when the part has the same fingerprint (SRS-16 FR-9.5) in both reads, its box still matches the picture and the parts in it are the same layers at the same places; else, and when the read fails, is cut or is late, the outer place stays. A tag also touches no other part, inside or outside its own; a tag sits inside its part only when the part is at least twice the tag on both sides. The box of the lint tree must match the box of the picture within 1 px, else there are no marks. The same place means the same layer id. In the second wording of the place question the phrase is "Point to the marked part with this problem: <the problem>." (§8.7). The zoom asks no impact.

### FR-4: How noticeable it is
- **FR-4.1** Impact is a `score` question with four levels. Its wording: "How noticeable is this to someone looking at the design for the first time: <the problem>?" For lint the problem is the rule in plain words, without numbers ("uneven gaps between neighbours").

  | Score | Level text |
  |---|---|
  | 0 | Not visible |
  | 1 | Visible only when you look for it |
  | 2 | Noticeable at a normal look |
  | 3 | One of the first things you see |

- **FR-4.2** For a problem of an Opinion rule it is asked in the request that asks the question itself, about the whole screen: that of a breaker or a first-look finding question in J-1, that of a main question in J-2. It is asked for every question of that request that may give a finding (`main_action`: one per option that is one) and read only when the finding exists, so it never adds a request (§8.7). J-5 and the zoom ask cause and place only. For a lint finding it is asked in J-3, on the picture of the finding's unit: one question per rule flagged on that unit, at most 4 rules, warnings first. The answer holds for all findings of that rule on that unit, because the question cannot point at one of them.
- **FR-4.3** Which units are pictured. Units with an SRS-16 check come first, as today. Then at most 2 more units that have no check but a lint Warning, the larger excess first. The cap of 4 units stays. A design without lint findings and without problems still costs 2 requests. When the run asks no Opinion question (SRS-20 FR-6.3), no unit is added for impact.
  - B-4 (contrast) and Q-9 (small targets and text) are never asked: they matter to people who cannot see or tap well, whatever a model finds noticeable.
  - B-10T is never asked: it is a matter of taste and off by default.
- **FR-4.4** Reading: the level nearest to the score. From 2.5 it is **High** ("one of the first things you see"), from 1.5 **Medium** ("noticeable at a normal look"), below that **Low** ("visible only when you look for it"). Without a valid answer the impact is **not judged**. The confidence is not used (§8.4). These are provisional until S-2 (§8.2).
- **FR-4.5** Impact never changes a level, removes a finding, or changes where it is sent. A Low impact is not an excuse: a lint Warning stays a Warning.
- **FR-4.6** Within one level, findings with a High impact come first. All others keep their order of today, so a Medium, Low or missing impact never moves a finding down. This holds in the list and in the agent's blocks. An Opinion finding moves up only among the judgements of its own outcome and level.
- **FR-4.7** The impact of a lint finding is kept with its key until the finding changes or is gone from the lint (FR-6.7), the next run asks the same unit and rule, or the file is closed. It is not saved between sessions.
- **FR-4.8** An impact is shown only when it is known. The product never makes one up from a rule or a measurement, and does not show "not judged": most findings are never asked, so that line would only be noise.
- **FR-4.9** How an impact arrives:
  - **On request.** The result of `beauty-judge` gets a short section "Measured, by impact" with the open lint findings whose impact this run found, High first, at most 6 lines. Findings already listed as Confirmed or Probably intended are not repeated.
  - **At the end of the turn.** Which lint findings are given is still decided before the judge runs (SRS-16 NFR-1). The text of the lint block is written after it, so the lines can carry the impact. If the judge fails or takes too long, the block is written without it.
  - **Later.** `beauty-check`, `check-layout` and the list under the message box show the impact that is kept (FR-4.7).

  Readings chosen when FR-4 was implemented for lint findings:

  1. "One question per rule" is one per rule, or per variant of Appendix A (B-5 lines, B-9 counts, grid and icons, Q-1 centre). One answer cannot speak for two kinds of fault.
  2. "Opinion question" in FR-4.3 means a breaker or a main question. A unit that is pictured for a check anyway is still asked for impact, which adds no request.
  3. Hints are asked too, after the warnings of the unit, within the 4.
  4. At most 2 units are added. One that cannot be pictured is not replaced.
  5. The level text "Not visible" stays, although SRS-16 FR-13.2 asks for positive wording: it is what §8.4 measured.
  6. A request with impact questions only never fails the run: it is given up after 4 s, and so is the picture of an added unit. The added units are pictured and asked beside J-3 and J-4, in the check slots that are free, so they never delay the start of J-4. The run waits for them only at its end, and not past its limit; what is not there by then is not judged. No unit is added with less than 15 s of the run left at J-3.
  7. "Within one level" (FR-4.6): a finding only takes a slot of its own group, which is the level in the list and in `<beauty-suggestions>`, and level and age in `beauty-check`. Closed lines never move.
  8. The findings a lint block lists are chosen as without impact (all three blocks). Effects go before impacts. A block that cannot hold the impacts is written as without them.
  9. The judgements block keeps its 2,000 characters for now, and its lines are chosen as without impact (as in reading 8); block and "Measured, by impact" together stay within 4,000. A Confirmed or Probably intended line carries `"impact"` in its JSON.
  10. A key listed under "Measured, by impact" can be dismissed. It counts neither as suggested nor as given in this message.
  11. "The next run asks the same unit and rule" means that the question was in a request that answered. A failed or late request keeps the impact.
  12. At the end of the turn, impact is asked only for the rules the run may ask about.
  13. FR-8.1 counts four numbers per rule and level. No count per finding.
  14. "Ask the agent to fix these" names the first 20 findings it includes (FR-6.5), in the order the list shows, so High ones come first.

### FR-5: The question set
- **FR-5.1** The cause lists, the place and impact questions and the impact levels are data in `judgeQuestions.js`, next to the SRS-16 set but with **their own version**. That version is part of the cache key only (of J-3, J-5, and the J-1 and J-2 requests that hold impact questions), not of the judgement keys. So tuning these questions never brings back what the agent or the user has closed. Effects and advice are texts for people and have no version.
- **FR-5.2** A screen request has at most 12 questions: 3 problems × (2 cause + 2 place). J-1 and J-2 have one impact question more per question that may give a finding (about 100 input tokens each, §8.7). A zoom request has at most 12: 3 problems × (2 place + 2 cause). The questions of a request are taken to be answered apart from each other (SRS-16 §1.1); S-1 checks that for the impact questions that share a request with SRS-16 checks.
- **FR-5.3** The cache (SRS-16 FR-14) covers J-5: a request with the same marked picture, context and questions is not sent twice.

### FR-6: What the user sees
- **FR-6.1** Opinion findings appear in the list under the message box, in the sections Issues, Warnings and Hints. *Replaced by FR-10.3 and FR-11.1 (version 1.2):* Opinion findings are on the AI review card in the chat, and the list under the message box (Page check) holds measured findings only. The parts below stay, in both places. Each finding card has these parts, in this order:

  | Part | Lint | Opinion |
  |---|---|---|
  | Name and level | As today | The rule's name (SRS-20 Appendix A) |
  | Path | As today | Screen, then the place when it is known |
  | What | The measurement, as today | The cause when known, else the rule's summary. For a finding question, its text of Appendix C |
  | Why it matters | The rule's effect | The rule's effect |
  | Impact | "Impact: High, one of the first things you see". Left out when it is not known (FR-4.8) | The same |
  | Try | The fix, as today | The advice of the cause. While the cause is unclear, or was not asked, an Issue or a Warning has the general advice of its rule (Appendix B.1); a Hint has none. For a finding question, its advice of Appendix C; `uneven` has a general advice. A `focal_point` card that tells `main_action` (FR-9.7) keeps the advice of `main_action` |
  | Source | "Measured". *Changed by FR-11.5:* "Measured. An AI review noticed it too." when an opinion confirmed it | "Opinion, can be wrong". *Replaced by FR-10.3:* left out on the card, whose scope line says it |
  | Tags | "May be out of date" (FR-6.6) | The same, and "Not confirmed by the latest review" (FR-6.6). Both may show |

- **FR-6.2** No probabilities, scores or question ids are shown. A model's number looks more exact than it is (SRS-16 R-1). The diagnostic lines of FR-8.4 hold numbers and are never on a card or in the list.
- **FR-6.3** "Why it matters" is always visible, not in a tooltip. A card stays readable at the panel's smallest width of 320 px.
- **FR-6.4** Impact is written in words. It may have an icon, but never colour alone.
- **FR-6.5** **Show** selects the place when it is known, else the screen. *As built (Part 6):* when the layer of the place is not found any more, Show falls back to the screen and says so; any other failure of Show gives its usual message. A run on the same key (the screen did not change) keeps the cause, place or impact that its own follow-up did not find. **Ignore** and **Restore** exist as for lint, but an ignored Opinion finding is remembered by screen and question, not by its key: the key changes with every edit of the screen, so the finding would come back at once. **Ask the agent to fix these** includes the open Issues and Warnings of both types, except one tagged "Not confirmed by the latest review", with the cause, the place and the impact. One that may be out of date is included. In the request to the agent the Issues come first, then the Warnings, at most 20 lines, counted after leaving out those; the first line names issues only when an included one is an Issue. The button is shown only when the request would hold a finding; the button and the text come from one function. *As built:* when only findings that are not confirmed are left, nothing says why the button is gone. An ignored Opinion finding is not given to the agent either. *Changed in 1.2:* for an Opinion finding these buttons are on its AI review card (FR-10.6, FR-10.10); the request of Page check holds measured findings only, at most 20 places in the order of the grouped list (FR-11.7).
- **FR-6.6** Life of an Opinion finding in the list. It stays until it is ignored or dismissed, the file is closed, or a later run of the same screen gives a usable answer to the same question: a finding replaces it, a clear "fine" removes it. A run that asks fewer questions, or fails, replaces only the findings of the questions it got answers to. When the design was edited after the run, it gets the existing tag "May be out of date". Any change of the page after the run counts as an edit, because the background lint does not read the tree that a finer test needs. A page change keeps the findings; each is listed on its own page only. A breaker is answered when it has an answer, a pair when it has both, and either is also answered when J-4 settled it as a problem or as fine although its first answer was missing; an aborted or switched-off run replaces nothing. *Changed in 1.1:* when the request that held the question succeeded but gave no usable answer (no answer to it, half a pair, two readings of `main_action` that differ, two readings with the same fault of which one is below 0.5 and none reaches 0.8, or an unsure answer in a run that a breaker stopped), the finding stays, gets the tag "Not confirmed by the latest review", and is listed below every current finding of its level, lint findings included and whatever its impact, also inside a unit. An Unsure answer that gives a Hint is a usable answer. A failed request, a question that was not asked, a question a route left out and an almost empty picture change nothing, the tag included. The tag goes with the next usable answer. *Changed in 1.2:* "the list" is the AI review card of the screen (FR-10.9); "May be out of date" is replaced there by the card's tag (FR-10.7).
- **FR-6.7** A lint hint that an opinion confirmed is one card with the level Warning, never two cards. Its source reads "Measured, and visible to the decision model". *Replaced by FR-11.5 (version 1.2):* it reads "Measured. An AI review noticed it too." It stays a Warning as long as the confirmation lasts. When Show me is off for the confirmed Warning and on for the Hint, the card is shown as a Hint. A screen judgement that SRS-16 FR-9.6 folds into a confirmed line keeps its own card in the list, because it can have its own cause and place; the agent's block folds it as today. *Changed in 1.2:* that card is on the AI review card. Any lint finding that an opinion confirmed has this source; only a hint changes its level. A confirmation and an impact (FR-4.7) both last until the finding is gone from the lint (a result of the whole page, nothing cut off, its rule run), a later run asks the same unit and rule, or the file is closed. In the list, a Hint of an Opinion rule reads "Not sure: " and the rule's summary. *Changed in 1.2:* that text is on the AI review card, behind "Show unsure opinions" (FR-10.4).
- **FR-6.8** The **Show me** switch is no longer locked for Opinion rules and confirmed Warnings (this replaces the lock of SRS-20 FR-3.6 and FR-5.2). Defaults: Issue and Warning on, Hint off. The confirmed Warning of B-7 (Balance) is on by default too, although its list switch for hints is off. *Changed in 1.2 (D-20):* Show me of the Hint level is then stored as on once, for the Opinion rules that run (FR-10.4).
  - **Rules that are off stay off.** A rule runs when any of its switches is on (SRS-20 FR-6.2), and today a user turns an Opinion rule off with Send to agent and End of turn. So, once, on the first start with this version: for each level whose Send and End are both off, Show me is stored as off. A test user with every Opinion rule off sees no new request and no new finding. The one-time change covers confirmed Warnings as well. For settings migrated from before SRS-20, Show me of these levels is on only when the old row was shown and Send or End is on (and, for a confirmed Warning, the rule's old Show).
  - **New rules respect that choice.** When every Opinion rule of today is off for a user, the six new rules start off too.
  - **Show me alone keeps a rule on.** The user then sees its findings, and the agent gets them on request, as for lint.
  - **The list with Lint off.** The row under the message box exists when any rule of a type that is on has Show me on, so it can hold Opinion findings only. *Replaced in 1.2 (FR-11.1, "As built: The row"):* the row exists only when a lint rule has Show me on; with Lint off there is no row and opinions are in the chat only.
  - *Changed in 1.1:* `main_action` gets a Hint level (FR-9.8). At the update each of its Hint switches (Show me, Send, End) is stored off when the Warning switch of that column is off, or when no older Opinion rule has a Hint switch of that column on; so each route asks the same questions as before (AC-35).
- **FR-6.9** The list does not start a judge run. **Check again** repeats the lint only, as today, and costs nothing.

### FR-7: What the agent gets
- **FR-7.1** Each line of `<beauty-judgements>` adds the cause, the place (path and layer id), the impact and the advice, when known. The layer id of the place comes first in the line's `ids`. *Version 1.1:* a Breaker or Looks wrong line of a rule of Appendix B.1 whose cause is unclear adds "Try:" with the general advice, also when J-5 found nothing or did not run. An Unsure line has no advice. A `focal_point` line that carries the words of `main_action` and has no cause gets the general advice of `focal_point`.
- **FR-7.2** Each line of `<beauty-suggestions>` and of the `beauty-check` block adds the impact when known (FR-4.9). The effect is given once per rule and block, on the first line of that rule that has room for it.
- **FR-7.3** The opening text of the lint blocks says what can and what cannot be wrong: "These are measured, so the numbers are exact. A difference can still be intended." The text of the judgements block stays: those can be wrong.
- **FR-7.4** Limits: a lint line 480 characters (from 400), the suggestions block 5,000 (from 3,000), the `beauty-check` block 12,000 (from 8,000), a judgement line 420 (from 260), the judgements block 4,000 (from 2,000), "Measured, by impact" included. The lines of FR-9.5, FR-9.11 and FR-9.13 come after the opening text, at most 600 characters together. They are cut first: comparisons, then what is seen. Finding questions are listed with "Looks wrong" (SRS-16 FR-9.4). When a line is too long, the effect goes first, then the advice, then the message is cut as today. Ids are never cut. When a block would list fewer findings than without this SRS, its effects are left out. *As built (Part 5):* the lines of the judgements given before this SRS are chosen as before (8 lines, 2,000 characters). The finding questions come on top, in the room left of the 4,000 characters of the whole text. The older lines and the "Measured, by impact" section are laid out first, alone, and do not change. What is added gives way in this order: the information lines, the finding questions from the last, the added words of `main_action`, the longer "and N more" line. *As built (Part 6):* cause, place, impact and advice are added only where everything chosen above still fits the 4,000 characters; else first without the advice, then with the short impact, else not at all. A line of its own with details has at most 420 characters. The limits of 2,000 characters and 260 per older line stay. *Version 1.1:* the general advice gives way before everything else. It is added only when every line, cause, place, impact, advice of a known cause and information line of the text without it is still there, and the opening line with the full request count still fits. Else the text is exactly the text without it. A line with it has at most 420 characters, else that line is as without it. *Changed by D-22:* an Unsure line (Hint) of `main_action` comes first among the Unsure lines. When it has no line in the layout above, the last Unsure lines of that layout give way to it, older ones included, as few as needed; they are counted in "and N more". Only Unsure lines give way: every other line, with its cause, place, impact and advice, the information lines, the opening line and "Measured, by impact" are exactly as without it, and all limits stay (3 Unsure lines, 4,000 characters, the line limits; ids are never cut). When that is not possible, also when the freed room would change another line, the text is exactly the text without the rule. Without that Hint (not given, dismissed, ignored or switched off) the text does not change.
- **FR-7.5** The rules for what is given do not change: levels, dismissals, ages and the number of items stay as in SRS-15, SRS-16 and SRS-20, apart from FR-6.8.
- **FR-7.6** The agents' instructions (`agentsTools.js`) explain the new parts: "Impact says how visible a finding is, not whether to fix it. Fix High first. Low or no impact is not a reason to dismiss: small slips add up. The place is where the reviewer looked, so check it with `look-at`. Seen and not seen are the reviewer's impression: check with `look-at` before you add or remove anything."

### FR-8: Log
- **FR-8.1** The local log (SRS-16 FR-12.3) also counts, per question: followed up, cause known, place known, place made more exact by the zoom; and per rule: impact High, Medium, Low and not judged. Only counts are kept, in the browser, as today.
- **FR-8.2** With these counts and the existing "fixed by agent" and "dismissed by agent", one can see whether findings with a high impact are fixed more often. This is how the impression in §1 is checked.
- **FR-8.3** It also counts, per finding question, how often the answer was yes, unsure and fine, per picture question which option was chosen, per inventory question seen, not seen and unclear, and per comparison how often its line was shown.
- **FR-8.4** Diagnostic lines. The result of `beauty-judge` has a part `diagnostic`: at most 12 lines of at most 120 characters; with more, the last line is "and N more". It has one line for each breaker, main question with a twin or finding question whose answer gave no judgement or only an Unsure one, with the reason and the numbers read (for example "main action: both said several compete, 0.76 and 0.70, below 0.80, kept as unsure", or "main action: both said several compete, 0.45 and 0.70, one below 0.50, not given"), one for a question that a route left out, one for each followed-up problem whose cause or place is not known, and counts of what a switch, an Ignore or the room left out. An almost empty picture has one line; a stopped or switched-off run has none. A number is never printed on the other side of a limit: 0.799 is printed as 0.79, not 0.80. The lines hold only ids and option keys of the question set, fixed words and numbers: never a text of the model, a layer name, a text of the design, the picture or a key. They are shown in the chat's tool output and stored with it. They are never sent to the agent's model, and are not on a card, in the list or in the end-of-turn block.

### FR-9: More questions in the first request
- **FR-9.1** The first request (J-1) asks the 4 breakers and 48 first-look questions together, on the same picture. `main_action` is asked twice, so the request has 53 questions. A `choice` has the option `other` and needs no companion question (SRS-16 FR-13.2 allows either). The wordings are in Appendix C.

  | Question | Asks | Type | A clear answer gives |
  |---|---|---|---|
  | `placeholder` | Filler content left in the design | Yes/no | Warning |
  | `cut_off` | Text or picture cut off by its box | Yes/no | Warning |
  | `uneven` | One part less finished than the rest | Yes/no | Warning |
  | `main_action` | How the main action appears | Choice, asked twice with the options reversed (as FR-2.3) | Warning for "several compete" and "hard to find" when both answers agree under FR-2.4. Hint when both choose the same of these two, both confidences are at least 0.5 and neither reaches 0.8 (FR-9.8). Else nothing |
  | `stray` | Something left behind by accident | Yes/no | Warning |
  | `stretched` | A distorted picture | Yes/no | Warning |
  | `blank` | An almost empty picture | Yes/no | The run ends as "not judged", if the layers agree (FR-9.4) |
  | `screen_kind` | What kind of screen it is | Choice | Information (FR-9.5, FR-9.6) |
  | `wireframe` | A wireframe or a finished design | Yes/no | Information (FR-9.5, FR-9.6) |
  | 39 questions, `has_button`, `has_cta`, `has_field` and so on | Is this kind of thing seen? | Yes/no | Information (FR-9.11, FR-9.13) |

- **FR-9.2** Only `overlap`, `unreadable`, `broken` and `blank` can end a run. `clash` keeps its level (Issue), but the run goes on after it. The question of `broken` becomes "Does the layout look broken?", because "unfinished" is a second subject, which `placeholder` and `uneven` now ask about. *As built (Part 5):* a breaker carries a `stops` flag. A clear `clash` is still an Issue, an unsure one on a run that goes on is asked again in J-4.
- **FR-9.3** When a stopping breaker ends the run, clear findings of the same request are still given. Its unsure answers are not, as today.
- **FR-9.4** `blank` with a clear yes ends the run after one request only when the layers agree: fewer than 3 visible layers inside the picture, or no lint tree. Then no judgement is given, whatever the other answers say, and J-5 does not run. The user and the agent get one line, "Not judged: the picture is almost empty". When there are more layers, the run goes on and the line is "The reviewer saw an almost empty picture. It may not show the design as it is". Lint findings are given as always. *As built (Part 5):* "visible layers" are the leaves under the screen in the lint tree that are not hidden, have an opacity and a size above 0 and overlap the picture; a container without visible children is a leaf; the screen does not count; doubt counts as a layer. No tree, or a screen that is not in it, ends the run. A run that ends so answers no question: it replaces no entry of the list and counts nothing as fixed. When the lint was cut off and the screen is not in the tree, that doubt counts as a layer and the run goes on. The default lint of a run asks for the tree. At the end of a turn the line is added when the agent is given a lint block; with nothing else to say there is no review turn.
- **FR-9.5** `screen_kind` and `wireframe` are shown as one line, "Judged as: a form" or "Judged as: a wireframe of a form", in the agent's block and above the Opinion findings. It is there so that both can see when the model misread the screen. With the option `other`, a confidence under 0.8, or a kind that contradicts the medium that the agent gave (an ad judged as a form), there is no line. *As built (Part 5):* `ad` and `poster` agree with `promo` and `collection` only, `website` and `app` disagree with `promo` only, `other` with nothing. A clear wireframe without a known kind reads "Judged as: a wireframe". The information lines of the list are removed when the design changes. A run that is out of date when it arrives stores no line, and the old lines of its screen go.
- **FR-9.6** Routes. They choose which questions the second request leaves out or adds, and which answers of the first request give no finding. They are **off** until S-2 shows that the two answers are right in at least 9 of 10 screens, because a wrong label would hide real problems.

  | Answer | Effect once routes are on |
  |---|---|
  | `wireframe` yes | `engagement`, `colour` and `craft` are not asked, and `placeholder` gives no finding |
  | `collection` (several screens or a sheet of parts) | `focal_point` is not asked, and `main_action` gives no finding |
  | `message` (empty, error or confirmation) | `engagement` is not asked |
  | A kind other than `other`, and no category known | The kind serves as the category for `typicality` in the second request, which is not asked today without one |

  A route never leaves out a lint finding, a breaker or a J-3 check.
  *As built (Part 5):* the routes are built behind one constant, `ROUTES_ON` in `src/utils/judgeFirstLook.js`, which is `false` (D-10).
- **FR-9.7** Skipped or merged, so that one fault is not told twice:
  - `cut_off` is not asked when the picture itself was cut to its first screen, because the cut edge would look like a fault.
  - `main_action` and `focal_point` both a problem: one finding, `focal_point`, with the text of `main_action` as its cause when the cause is unclear.
  - `overlap` with `cut_off` or `stray`: one finding, `overlap`. What is covered also looks cut off, and the cover looks left behind (§8.3).
  - Two finding questions with the same known place, or a page where neither place is known: they stay two findings, except `uneven` with `stray` or `placeholder` in the same place, which is one finding, `uneven`, whose card also has the "What" of the other.
  - `clash` and `colour` both a problem: one finding, `clash`.
  - `uneven` and `craft` both a problem: one finding, `uneven`, because it can have a place.
  - `stray` and `pragnanz` with the cause `stray_parts`: one finding, `stray`.
  - `cut_off` with an open lint finding Q-6 (text that does not fit) on the same screen: both are given, and the agent's line of `cut_off` names the Q-6 finding as possibly the same fault.
  *As built (Parts 5 and 6):* all eight cases. `stray` or `placeholder` goes into `uneven` when both have the same layer id as place; `pragnanz` goes into `stray` when its cause is `stray_parts`; a host that is itself merged hands on to its own host. A finding is merged only into one that is given in the same channel. While the cause of `focal_point` is unclear, its card gets the What and the Try of `main_action`, and the line of the agent "; also ..."; a known cause is not replaced. In the agent's text a question goes into its host only when the host has a line; else it keeps its own.

  A Hint is no problem and is never merged. A finding that is not confirmed (FR-6.6) and a current one are never merged into each other.
- **FR-9.8** Unsure answers. A yes/no finding question that is unsure is asked again in J-4 with its two other wordings, like a breaker. J-4 keeps its limit of 6 questions on the screen, and the order is breakers, main questions, finding questions, so the new questions never push out one of today's. One that finds no slot stays unsure and is given as a Hint where Hints are on, as today. `main_action` is already asked twice, so it is not asked again. *Changed in 1.1:* when both readings choose the same option, the option is "several compete" or "hard to find", both have a valid confidence of at least 0.5 (exactly 0.5 counts) and neither reaches 0.8, the answer is Unsure and is given as a Hint under the usual Hint switches and limits (in the agent's text first among the Unsure lines, FR-7.4); it has no follow-up, no impact and is not merged. One reading of at least 0.8 gives a Warning, whatever the other one is. With one below 0.5 and none of at least 0.8, nothing is shown: the answer is not usable (FR-6.6) and has a diagnostic line (FR-8.4). A missing or malformed confidence gives no Hint. The 0.5 is provisional until S-2. It is a named value outside the versioned question set, because the thresholds are part of the version of every question: a change of it brings back nothing that was closed (FR-9.10). Any other `main_action` without a sure answer, and an unsure `blank`, `screen_kind` or `wireframe`, counts as no answer. *As built (Part 5):* a yes/no finding question without any answer gives nothing and is not asked again. An unknown `main_action` is not answered: an earlier entry of the screen stays and is tagged (FR-6.6). A J-4 request that holds finding questions only may fail without ending the run; the first reading then stands.
- **FR-9.9** Rules. The six finding questions are Opinion rules in the guardrail table (SRS-20), which then has 41 rules (35 before; 43 with Q-11 and Q-12 of SRS-28): levels Warning and Hint, the defaults of the other Opinion rules, and the topics of Appendix C. A question is asked only when its rule runs. The picture and inventory questions are not rules. They are asked with the first request whenever that request is made, and never cause it: J-1 is made when a breaker or a finding rule runs. A run with only main questions or checks has no kind of screen, no routes and no list of what is seen. *As built (Part 5):* `cut_off` alone on a cut picture makes no J-1. The six slugs are not in `PUBLISHED_RULE_SLUGS` until their pages are in the website repository; their info icon opens the topic on the index. With all four breakers off, a failed J-1 does not end the run while main questions or checks are still to be asked; that run has no finding question and no information line. That J-1 has the 10 s of a normal request, and a provider limit it met is still told.
- **FR-9.10** Versions. A judgement key holds the version of its own question, not of the whole set. Changing a wording then brings back only what was closed for that question. Moving to these keys, together with the new `broken`, brings back every closed Opinion finding **once**. The picture and inventory questions are part of the cache key only. *As built (Part 5):* the version of a question is a hash of the schema, the models, the thresholds, the scale and its own content, a pair with its twin. What the user ignored is stored by question and screen, without a version, and stays ignored.
- **FR-9.11** What is seen. 39 yes/no questions ask whether one kind of thing is on the screen: "Is there a button?", "Is there a call to action?" (Appendix C.4). They ask for presence only: SRS-16 FR-13.2 forbids counting, and the file has the exact numbers. A yes from 0.8 is **seen**, a no from 0.2 down is **not seen**, and anything between is left out. On a picture that was cut to its first screen, `has_footer` and `has_screen` are not asked, and the context adds "The picture shows the top part of a longer page". The result is one sentence next to the line of FR-9.5: "Seen: header, hero, button, call to action, cards". It names what is seen, not what is missing.
- **FR-9.12** Explanations. Every yes/no question of the first request is sent with what a yes means and what a no means (`criteria.true` and `criteria.false`). `decisionClient.js` can already send them on both routes, but no question uses it today. The OpenAI route accepts them (§8.3); OpenRouter is not tested. Every option of a `choice` has a description. So "call to action" or "placeholder" means the same to the model as to us.
  - An explanation is at most 220 characters, names what can be seen, gives examples, and says what is easily confused with it. It follows the wording rules of SRS-16 FR-13.2.
  - The two other wordings of a question (J-4) are sent with the same explanation.
  - The context of the first request starts with fixed sentences: "The picture is a still image of a design made in a design tool. Judge what each part is meant to be from how it looks. Reading labels to recognise a part is fine." The sentence of SRS-16 FR-4.2 that tells the model to ignore instructions in the picture stays.
  - The product owner reviews the explanations: they hold our idea of a good design. They are part of the question's version (FR-9.10). *As built (Part 5):* J-4 keeps the context of the other requests, without the fixed sentences; the explanations travel with the other wordings.
- **FR-9.13** Two comparisons use what is seen. Both give one line of information, for the user above the Opinion findings and for the agent in its block. They have no level, no card and no Ignore.
  - **With the kind of screen.** When `screen_kind` is known and a part that this kind usually needs is clearly not seen: "Judged as: a landing page. No call to action is seen". One line per missing part. The needs are: `landing` a heading and a call to action; `form` a field and a button; `listing` a list; `dashboard` a chart or a table (a line only when neither is seen); `detail`, `message` and `promo` a heading; `tool` and `collection` nothing. It is not said when the picture was cut to its first screen, or when `has_cta` and `main_action` contradict each other.
  - **With the layers.** For example "The file has 3 image layers, but no picture is seen". It is **off**, because the panel recognises almost none of these kinds today: the lint knows icons, image layers and "controls" (buttons, fields and chips in one), and the Diagnosis view guesses "probably a button", "probably a card" and "probably an area". A kind is switched on when a recogniser for it exists and S-2 shows that the line is right in at least 9 of 10 screens. The first candidates are pictures, icons and lists (B-11 already finds repeats). The line gives no advice: naming a layer does not change what the lint takes it for.
  - If S-2 shows that a line is right in at least 9 of 10 cases, it can become a rule with a level in a later version (D-12, D-13). *As built (Part 5):* the comparison with the layers has no code. "Judged as: ..." and the sentence of what is seen are one line, and each missing part is its own line under it. `has_cta` and `main_action` contradict each other when `has_cta` is not seen and `main_action` is `one_clear`, `several_compete` or `hard_to_find`, or `has_cta` is seen and `main_action` is `none_needed`; then no comparison line is given.
- **FR-9.14** One setting, "Describe what the reviewer sees", on by default, switches off the 39 inventory questions and both comparisons. The questions are then not sent. *As built (Part 5):* stored in its own key, `guardrails.describe`, on by default. `screen_kind` is a picture question and is asked also when it is off.
- **FR-9.15** The category. The `category` of `beauty-judge` is the kind of product or business, never the board's name or a description of the design; the tool's description says so. A category that equals a name of the screen (the one the tool found, the lint's, the picture's) is ignored. They are compared whole, after Unicode NFKC, in lower case, without spaces and punctuation; letters, digits and marks of any script stay; a value that is empty after that matches nothing. Containment is not tested: "Pricing" on the screen "Pricing page" stays. Ignored means as if none was given: not in the context text, not in the cache key, `typicality` is not asked, and it is not kept for the end-of-turn run. The end-of-turn run tests the kept category against its own screen. The result says: "The category was ignored: it is the name of the screen, not a kind of product."

### Why FR-10 to FR-12 (version 1.2)

Today one list under the message box holds two kinds of findings. Measured ones cover the whole page and follow every change. The decision model's opinions cover one screen at one moment. In the test in Penpot of 2026-12-28, four drawn screens gave 83 measured warnings and 29 hints. A list section shows 20, so an opinion can be pushed out of sight.

This change gives each kind its own place, and each place says what it covers.

| | AI review | Page check |
|---|---|---|
| Where | In the chat, where the review ran | Under the message box |
| Covers | One screen, at the time of its picture | The current page, or the selection |
| Made by | The decision model | Code |
| Updated | Never. A new review makes a new card | After every change |
| Costs | A little for each review | Nothing |

### FR-10: AI review, in the chat

- **FR-10.1 Place.** Every review that starts has one card in the chat, at the place where it ran. It takes the place of the raw `beauty-judge` box. When a sub-agent asked for the review, the card is not hidden inside the sub-agent's box. A review at the end of a turn has a card too. A review that was refused before it started (no key, limit reached, not a screen) keeps the tool box of today.
- **FR-10.2 Heading and scope.** The title is "AI review: <screen>". Below it is always one scope line, also while the card is collapsed:

  | Case | Scope line |
  |---|---|
  | Asked for | Covers this screen only, as it looked at 10:54 PM. AI opinions, so they can be wrong. |
  | Ran by itself | Covers this screen only. Ran after the agent changed it at 10:52 PM. AI opinions, so they can be wrong. |
  | Tall screen, only the first part judged | Covers the top part of this screen only, as it looked at 10:54 PM. AI opinions, so they can be wrong. |

  The time is that of the picture, not of the answer. On another day the date is added.
- **FR-10.3 Findings.** Issues first, then Warnings, each with the parts of FR-6.1 and the buttons Show and Ignore. The source line "Opinion, can be wrong" is left out, because the scope line says it.
- **FR-10.4 Unsure opinions.** Opinions with the level Hint are behind "Show 4 unsure opinions". The rule's Show me switch for Hint decides whether they are counted there (D-20).
- **FR-10.5 Open or collapsed.** A review the user asked for starts open. One that ran by itself starts collapsed, with its count and "Show findings". A card that a newer review replaces collapses. What the user opens or closes stays that way until the plugin is reloaded.
- **FR-10.6 Newer review.** Only the latest finished review of a screen has Ignore, "Ask the agent to fix these" and "Review again". An older card says "A newer review of this screen is further down", and its findings can still be read.
- **FR-10.7 Changed since.** When the page is edited after the picture was taken, also while the review is still running, the card gets the tag "The page has changed since this review" and the button "Review again". After a reload every card gets "The page may have changed since this review", because nobody watched the page.
- **FR-10.8 Did not finish.** A failed review says what happened, that there are no opinions, and that the design is unchanged, with "Try again". It replaces nothing: the review before it stays the latest. A review that gave some answers before it failed counts as finished, and says "The review stopped early, so some questions have no answer". A stopped review says "Review stopped".
- **FR-10.9 Findings from the review before.** The rules of FR-6.6 stay. A finding whose question got no usable answer this time is listed last, tagged "Not confirmed by the latest review". One whose question was not asked this time keeps its place, tagged "From an earlier review, not checked again".
- **FR-10.10 Ask the agent.** The button names the number: "Ask the agent to fix these 2". It holds the open Issues and Warnings of this card. It leaves out ignored findings, unsure ones and those tagged "Not confirmed by the latest review" (D-16). When only unconfirmed findings are left, the card says "Review again to confirm these" and has no such button.
- **FR-10.11 Nothing found.** "No issues or warnings on this screen." It is never "This screen is fine": the review can miss things.
- **FR-10.12 Technical details.** The input and the output of the tool, with the diagnostic lines of FR-8.4, are behind "Technical details". No number of the model is on the card itself (FR-6.2).
- **FR-10.13 After a reload.** The card is drawn again from what the chat has stored: rule, level, cause, place, impact, time, and whether it ran by itself. No picture and no answer of the model is stored for it. A chat saved before this version keeps the tool box of today.

### FR-11: Page check, under the message box

- **FR-11.1 Measured only.** The line and the list hold only measured findings. This replaces the first sentence of FR-6.1.
- **FR-11.2 The line.**

  | State | Text |
  |---|---|
  | Findings | Page check: 19 warnings, 29 hints on Page 1 |
  | A selection is checked | Page check: 4 warnings in your selection only |
  | Nothing found | Page check: no findings on Page 1 |
  | Running | Page check: checking Page 1… |
  | The agent is working | Page check: starts when the agent finishes |
  | Failed | Page check did not finish on Page 1 · Try again |

- **FR-11.3 Scope line of the list.** "Covers everything on this page. Measured by code, not AI, and updated after every change." For a selection: "Covers your selection only." When the check was cut off, it does not say "everything": "Covers the first 4,000 shapes on this page" or "Covers part of this page: the check stopped early to stay fast".
- **FR-11.4 Groups.** Findings with the same rule and level are one group with one text and the number of places: "Off centre, 12 places". When the measurements differ, the group gives the smallest and the largest. "Show all 12 places" selects them all. A group opens to its single places, each with its own Show and Ignore. Ignore on a group ignores the places it has now, not later ones. The counts of FR-11.2 count places, not groups. *As built:* see "Groups" and the bullets after it, below.
- **FR-11.5 Confirmed by an AI review.** A measured hint that an opinion confirmed stays here as a Warning (FR-6.7), because the finding itself was measured. Its card says "Measured. An AI review noticed it too." It is not repeated in the chat card.
- **FR-11.6 What is not here.** While a latest review in this chat has open findings on the current page, the list ends with a box "Not included here: AI reviews", with one line per screen and "Show in chat". That scrolls to the card, opens it and moves the focus to its title. The line under the message box does not count these findings.
- **FR-11.7 Ask the agent.** At most 20 places go in one request (FR-6.5). With more, the button says "Ask the agent to fix the first 20".
- **FR-11.8 Name.** "Page check" replaces "Beauty check" in every text people see, "Beauty review" in the chat line included. Names in code and in storage stay.

### FR-12: Both places

- **FR-12.1 One Ignore.** An ignored opinion is remembered by screen and question, as today. Ignore and Restore work at once in the card, in later reviews of the screen and in the box of FR-11.6. A card with ignored findings has "Show 1 ignored", with Restore.
- **FR-12.2 Dismissed by the agent.** An opinion that the agent dismissed is listed in its card under "Dismissed by the agent". It is not counted and is not in the request.
- **FR-12.3 No hidden cost.** No button starts a review by itself. "Review again", "Try again" on a review and "Ask the agent" write a message in the message box, and the user sends it. The limit of two reviews per message stays.
- **FR-12.4 First time.** One note, "Two kinds of checks", explains both places when the first of the two has something to show. "Got it" closes it for good. *As built:* there is no note while there is no Page check row; this waits for the product owner ("The note", below).
- **FR-12.5 Accessible.** The card's title is a heading. Its state is announced once, when the review ends. "Show findings" has `aria-expanded`. Nothing is told by colour alone. Both places work at 320 px.
- **FR-12.6 What the agent gets does not change.** This change is about what people see.

*As built (version 1.2):*

- **Stored.** A review is stored on its chat message (`aiReviews`), not in the output of the tool, so the agent's model cannot get it. No picture, no raw answer and no number of the model is in it; what is kept from the answers is the rule, the level, the cause, the place, the impact and, for `main_action`, the chosen fault. When the browser's storage is full, only the last write of a review, at its end, may remove the oldest chats, never this one or the open one. Amended by [SRS-33](srs-33.md): the last two conversations opened are kept too, the others go one at a time until it fits, none if it cannot fit, and the panel names them. The writes at its start and for its picture are skipped then, and so remove nothing. When the start could not be saved and there is room at the end, the whole review is saved then. When it still does not fit, it is not saved: it is complete while its chat stays open. After that it reads "Review stopped", or its card is gone when not even its start could be saved, and an older card of the screen can become the latest again. A review that could not get a card because of an error goes on without one; nothing reads as running after it.
- **Ran by itself** means the review at the end of a turn. The plugin cannot tell whether the user or the agent wanted a review that the agent asked for with `beauty-judge`, so such a review counts as asked for and starts open. Accepted by the product owner on 2026-12-29.
- **How a review ended.** Failed: no request succeeded, or an unexpected error. Stopped early: it failed after at least one request had succeeded. Stopped: Stop, a new message or a change of chat during a review at the end of a turn, the Opinion rules or their End of turn switched off, or no question to ask. A failed or stopped review replaces nothing.
- **Information lines** (FR-9.5, FR-9.11, FR-9.13) are on the card above its findings. They are not stored: they go when the page changes, when a newer review of the screen is there and after a reload.
- **Another file.** A card of a file that is not open can be read only, because Ignore is kept per file.
- **Show me** decides what a card lists. A card never says "No issues or warnings" when that switch hides an Issue or a Warning, when all were ignored or dismissed, or when the picture was almost empty. Hints that the switch hides are not mentioned.
- **The row** under the message box exists only when a lint rule has Show me on (this replaces "The list with Lint off" of FR-6.8). With Lint off there is no row, and opinions are in the chat only. Accepted by the product owner on 2026-12-29.
- **Old dismissals.** An opinion that the agent dismissed is listed on its card only. One without a card, from a chat saved before this version, is listed nowhere until a new review finds the same on the unchanged screen; that card has Restore. Accepted by the product owner on 2026-12-29.
- **Technical details** are there for a review the agent asked for. One at the end of a turn has no tool call, and one whose message was discarded when another agent took over has lost it.
- **Exception to FR-11.8.** The answer to `dismiss-suggestion` still says "beauty check list", because the agent's model gets it (FR-12.6).
- **Late saves.** Penpot reports an edit when it saves, which can be seconds later. So a card can say that the page has changed when the edit was in the picture already. And until Penpot saves, a card does not yet show an edit made after its picture.
- **Groups (FR-11.4).** One group is one rule, one shown level and one variant: the variants of B-5, B-9 and Q-1 have their own name or effect (Appendix A) or say something else, and are groups of their own, so no text of a group is false for one of its places. B-5 type sizes with no common ratio are a group apart from sizes that are too close. In the Ignored section a group also has one reason. A group of one place is a single card.
- **What a group says.** What: the rule's description of Settings, or a sentence of its own where that description is not true for every finding of the group (B-1; B-2; B-5, every kind; B-6; B-9 many values, off the grid and icons; B-10T; Q-1 off centre; Q-9). Why it matters: the effect. Try: the fix when every place has the same one, nothing when no place has one, else "The fix differs per place. List the places to see it." Impact, "An AI review noticed it too" and "May be out of date" are on the group only when they are true for all its places, else on the places.
- **Smallest and largest.** Given where every place of the group has the same kind of measurement: B-1 (distance from the centre), B-2 (out of line by), B-3 (how far the gaps of a place differ from each other: "Gaps differ by"), B-4 (contrast), B-5 line length (characters per line) and line height, Q-1 off centre (distance from the centre), Q-2 (distance from the edge), Q-3 (empty space), Q-5 (gap), Q-6 text that does not fit (too big by), Q-9 (font size, with two decimals, or smaller side of a target; not when a group has both) and Q-10 (corner radius). Equal values read "... in every place." No range is given by B-6, B-7, B-8, B-9, B-10, B-10T, B-11, Q-4, Q-7, Q-8, Q-11 and Q-12, by B-5 type sizes, by Q-1 side margins and by Q-6 texts that collide: they measure several numbers that do not compare, or none.
- **Order and limits.** A group stands where its first place stood, so a place with a High impact still leads. A section shows 20 rows; an open group shows all its places. The request holds the first 20 places in this order. "By unit" and "Dismissed by the agent" list single findings.
- **Ignore on a group** is one step, counted once per place in the log, and "Restore all <n> places" in the Ignored section undoes it. With more than 500 ignores in a file the oldest are dropped (SRS-15 FR-7.3), which a group reaches sooner.
- **Show all <n> places** selects the shapes of all places with one request. When some are gone, the rest is selected, Page check is measured again and then the list says "Some of these places are no longer there. Showing the rest." When none can be shown, it is measured again the same way before the list says "Couldn't show these shapes. They may have been deleted." Neither text is shown when another page was opened meanwhile. It does not make Page check cover "your selection only". Which group is open is forgotten when the list closes.
- **The note (FR-12.4)** is between the chat and the message box, outside the scrolling chat, when a chat is open. The start page has no message box and no Page check row, so it has no note. It is not a chat message: it is not stored in a chat and no model gets it. It shows when the open chat has an AI review card or Page check lists a finding, not in standalone mode and not while no lint rule has Show me on. Not showing it while there is no Page check row departs from the text of FR-12.4 (the first of the two places with something to show can then be an AI review card) and waits for the product owner. "Got it" is stored in the browser (`checksNote:closed`); when the browser's storage is full it lasts until the next reload. The focus goes to the message box; while the agent is answering, to the Page check row, or to Stop when the row has no button.
- **Texts proposed for the product owner** that this SRS does not give are in `src/assets/reviewTexts.js`.

## 6. Non-functional requirements

- **NFR-1 Only adds.** Every finding that SRS-15, SRS-16 and SRS-20 give is still given, at the same level, whatever J-5, the impact or the first-look questions answer. Exceptions, all for Opinion findings only: an almost empty picture (FR-9.4), the routes once they are on (FR-9.6), one finding instead of two (FR-9.7), the narrower `broken` (FR-9.2), and an Unsure line that gives way to the Hint of `main_action` in the agent's text (FR-7.4, D-22).
- **NFR-2 Bounded cost.** At most 10 requests per run and 20 per user message. With SRS-16's estimate of 2,000 input tokens a request and SRS-20's price of $0.10 per 1M input tokens (Luna), that is at most about $0.002 per run and $0.004 per message before the new questions of FR-9. Measured on the OpenAI route: about 1,600 tokens for today's first request, with a picture of 1200 × 800 px. "Less than 1 cent per screen" (SRS-20 FR-2.4) still holds under that estimate. S-1 has to confirm the tokens. The new questions add no request. With their explanations the first request takes **about 11,500 tokens instead of 1,600** (measured, §8.3): each explained question costs about 190 tokens. That is about $0.001 more per run, so a run costs at most about $0.003 and a message $0.006. Without the inventory questions it is about 4,000 tokens. A run with a colour clash now costs as much as any other, instead of one request.
- **NFR-3 Bounded time.** The run limit stays 30 s. A design without lint findings and problems is not slower. Lint Warnings can add at most 2 pictures and requests, which run at the same time as the other checks. Problems add one or two requests, one after the other.
- **NFR-4 Pure reading.** Choosing the parts, reading the answers and merging the zoom are pure functions, tested without a network.
- **NFR-5 Privacy.** The same recipient gets the same kind of data: pictures of the screen and its parts. A zoom may picture a part at a higher resolution than before.
- **NFR-6 Accessible.** The card's parts are text in reading order. Source and impact are read out by a screen reader.
- **NFR-7 Plugin bundle.** All of this runs in the panel. Nothing under `src/plugin/` changes.

## 7. Constraints and risks

| ID | Risk | Mitigation |
|---|---|---|
| R-1 | The model invents a cause or a place because it is asked for one | `other` is always an option; the wording does not claim that there is a problem (FR-2.2); two equal answers, one of them sure, are needed (FR-2.4, FR-3.4); S-2 includes clean screens |
| R-2 | The two readings share one model and one picture, so they can agree and both be wrong | Accepted. The card says "Opinion, can be wrong". S-2 measures it |
| R-3 | Marks hide or change what is judged | The judgements and, since §8.7, the impact are made before, on the clean picture (FR-3.2, FR-4.2). Marks are drawn only for J-5, which asks cause and place |
| R-4 | The model misreads a small number | At most 8 marks; tags drawn at a fixed size in the picture; S-3 checks it |
| R-5 | More text per finding makes the list longer | One sentence per part; hints stay collapsed; Opinion hints are off by default *Changed by D-20:* Opinion hints are behind "Show unsure opinions" on the card. |
| R-6 | The impact makes small details easier to ignore, which is the opposite of the goal. The model is weak on small things, so it may answer "only when you look for it" for most | Low is never sorted down (FR-4.6), the instruction says that it is no reason to dismiss (FR-7.6), and the counts of FR-8 show it. If the agent fixes fewer lint Warnings than before, the lint impact is no longer sent to it |
| R-7 | The questions have been tested only on 14 simple pages drawn for the test (§8.3), not on real designs | S-1 and S-2 come first (§8.2) |
| R-8 | On a flat design, lint findings belong to the screen, so their impact is judged on the whole screen and reads low | Accepted here; judging each surface is a later SRS (§3.2) |
| R-9 | On a tall page, only the first screen is followed up | As SRS-16 R-13 |
| R-10 | More questions give more false alarms: six more chances to be wrong on a clean screen | S-2 tests each on its own and drops the weak ones. Each is a rule that can be switched off. They are Warnings, never Issues |
| R-11 | 53 questions in one request influence each other, so the breakers get worse, or the request gets slow or is refused | Not seen: with 14 and with 53 questions, the same pages gave the same range of answers in 6 repeats each, in about the same time (§8.3). OpenRouter and Jev are not tested. If it fails there, the inventory questions get a request of their own at the same time as J-1, the cap becomes 11, and the models change with it |
| R-12 | The model takes a screen for the wrong kind, or a draft for a wireframe | Routes are off until S-2 (FR-9.6), never touch lint, and the label is shown (FR-9.5) |
| R-13 | A decorative shape reads as `stray`, a cropped photo as `cut_off`, a skeleton state as `placeholder` | The agent may dismiss with a reason, as today; S-2 has such screens |
| R-14 | An explanation pushes the model to say yes, because it lists what to look for | S-2 runs the first request with and without explanations, and keeps an explanation only when its question gets better |
| R-15 | "No call to action is seen" is wrong and makes the agent add one | It is said only on a clear no, and as information. The agent's instructions say: "Seen and not seen are the reviewer's impression. Check with `look-at` before you add or remove anything." |
| R-16 | A minimal design, such as a splash screen, is taken for empty and its real problems are not shown | The layers must agree (FR-9.4); S-2 has two such screens |
| R-17 | The user's provider account has low limits. A free OpenAI account allows 10 requests and 60,000 tokens a minute and 50 requests a day for this model (seen on 2026-12-25), so one run with 10 requests can use a whole minute | A refused follow-up loses nothing (FR-1.6). When the first request is refused for a limit, the message names the limit and says that the provider account needs a payment method or a higher tier. FR-9.14 saves about 7,500 tokens a run |
| R-18 | The model is not steady near the limits: the same request gave 0.30 to 0.64 for one question | Such answers fall between 0.2 and 0.8, so they count as unsure and J-4 asks again. An answer near 0.8 can still change between runs; the cache keeps it steady while the design is unchanged |
| R-19 | Known limit: a full-screen page with a modal on it often gets no place for `overlap`, since a tag may not touch another part, and fewer than 2 parts can then be marked | Accepted; the cause and the impact are still given, and the finding names the screen |

## 8. Decisions and spikes

### 8.1 Decisions

On 2026-12-25 the product owner asked to build the full SRS without waiting. "Proposed" below therefore means: built as proposed, and still open to change.

| ID | Question | Proposal | Status |
|---|---|---|---|
| D-1 | Show Opinion findings to the user? This changes SRS-16 D-4 and SRS-20's lock | Yes, Issues and Warnings by default (FR-6.8) | Proposed |
| D-2 | Requests per run | 10 (from 8): one screen request and one zoom | Built (Parts 6 and 7) |
| D-3 | Ask the model for the impact, or set it per rule by hand? | Ask. A fixed value per rule would look like a measurement and be wrong for half the cases (FR-4.8) | Proposed |
| D-4 | Should a High impact turn a Hint into a Warning? | Not now. It would make small details harder to ignore, but the impact answers are untested. Decide with the counts of FR-8 | Proposed |
| D-5 | Show the model's probability? | No (FR-6.2) | Proposed |
| D-6 | May an impact move a finding down? | No, only High moves up (FR-4.6) | Proposed |
| D-7 | Build the zoom with the rest of the follow-up? | No. It is its own part, after S-2 shows that the place on the screen is right (§11). Until then the cap is 9 | Proposed |
| D-8 | Should "Colours clash" still end the run? | No. It is an Issue, but the rest of the design can still be judged (FR-9.2) | Proposed |
| D-9 | All new questions at once, or the strongest four first? | All, chosen by the product owner. The weak ones go after S-2 | Decided |
| D-10 | When may the kind of screen change what is asked? | After S-2, at 9 of 10 right (FR-9.6) | Proposed |
| D-11 | Do `overlap`, `unreadable` and `broken` still end the run? | Yes. They hide or distort what later questions would look at | Proposed |
| D-12 | How to ask about buttons, calls to action, fields and so on? | Yes or no per kind, not how many (FR-9.11). Information only until S-2 | Yes or no: decided. The rest: proposed |
| D-13 | Say that a screen lacks a part that its kind usually needs? | Yes, as information (FR-9.13) | Proposed |
| D-14 | Send the inventory questions in the first request or in one of their own? | In the first: it changes neither the answers nor the time (§8.3), and is one request less against the limits of R-17. A failed first request then also loses the breakers, as today | Proposed |
| D-15 | Has the Hint of `main_action` a lower limit on its two confidences? | Yes: both need at least 0.5 (FR-9.8). Provisional until S-2, which is postponed (§8.2) | Decided 2026-12-28 (product owner) |
| D-16 | Does "Ask the agent to fix these" include a finding that is not confirmed? | No. One that may be out of date is included (FR-6.5) | Decided 2026-12-28 (product owner) |
| D-17 | The general advice texts of Appendix B.1? | As in B.1 | Decided 2026-12-29 (product owner): approved as they are |
| D-18 | The mockup says "This screen has changed since the review". The plugin only knows that something on the **page** changed | "The page has changed since this review". The mockup's text could be untrue | Decided 2026-12-28 (product owner) |
| D-19 | Does "Review again" start the review at once? | No. It writes the message and the user sends it, so nothing is paid by surprise | Decided 2026-12-28 (product owner) |
| D-20 | "Show N unsure opinions" would almost never appear, because Show me is off for these Hints | Turn it on once for the Opinion rules that already run. They stay behind the link and add no request. Someone who had switched them off on purpose has to do so again, because the plugin cannot tell the two apart | Decided 2026-12-28 (product owner) |
| D-21 | Do findings that both a measurement and an AI review noticed go in Page check or in the chat? | Page check, as a Warning (FR-11.5) | Decided 2026-12-28 (product owner) |
| D-22 | In the live run on screen B the Hint of `main_action` (0.59 and 0.72) was one of "5 not listed: no room", so the agent never got it. Should it come before the other unsure opinions? | Yes: first among the Unsure lines; a less important unsure opinion may drop out instead. Limits stay (FR-7.4) | Decided 2026-12-29 (product owner) |

### 8.2 Spikes, before the code of FR-1 to FR-4
- **S-1 The API.** Run SRS-16 S-1 with a real key and add one marked picture with a cause, a place and an impact question. Check the confidence of `choice` answers, tokens and time. Send one J-3 request with and without impact questions: the check answers must not move by more than 0.05. Do the same with the four breakers, alone and with the 48 new questions, on OpenRouter (done for OpenAI, §8.3), and check that explanations of yes/no questions are accepted on OpenRouter too, and once with the first and second request merged.
- **State (decided by the product owner on 2026-12-29).** The test on real designs (S-2) and the test through OpenRouter are postponed, not passed. So the limit of 0.5 of D-15 stays provisional, and the routes of FR-9.6 stay off.
- **S-2 The questions.** On 20 screens labelled by the product owner (10 with a known problem, 5 with a fine page and one bad component, 5 clean): how often are cause, place and impact right, and how often unclear? A question stays only if it is right in at least 7 of 10 known answers. On clean screens, a followed-up problem counts as a false alarm. Test first the cause lists of `focal_point`, `proximity`, `structure` and `craft`, whose twins already say part of the answer.
  The first-look questions need 12 more screens: one with each fault (`placeholder`, `cut_off`, `uneven`, `stray`, `stretched`, competing actions), an empty picture, a wireframe, a page with skeleton states, a clean page with decorative shapes, a splash screen, and a poster with one word. A finding question stays only if it finds its fault and raises at most one false alarm on the clean screens. The product owner also labels the kind of all 32 screens, and marks which of the 39 things are on them. An inventory question stays only if its clear answers are right in at least 9 of 10 screens.
- **S-3 The marks.** On 10 marked pictures, desktop and mobile: does the model read the right number when asked "which mark is on <an obvious part>?", and does the impact stay the same with and without marks (R-3)? **Run on 2026-12-30** (`932545a` with the test-only trial `panel-marks`, Luna), 5 desktop and 5 phone screens drawn by a script. **The number: 75 of 75 marks right**, confidence 0.87 to 1.00. **The impact does not stay the same:** 3 problems per screen moved by 0.42 on average (at most 1.19) with marks, against 0.17 between two equal requests without; the rounded level changed in 12 of 30 answers, against 3 of 30. So the impact must keep coming from the clean picture, as built (FR-3.2). Limits: simple screens, one decision model.

Effects, advice and the new card for lint (Part 1 in §11) do not need the spikes.

### 8.3 First measurements (2026-12-25)
About 180 real requests to `gpt-6-luna` at `api.openai.com/v1/decisions`, about 1.1 million input tokens, about $0.11. The 14 pages were drawn for this test, at 1200 × 800 px: a clean landing page, the same page with one planted fault each (colours, competing buttons, cut-off text, a covering box, filler content, one rough card, leftovers), and a dashboard, a sign-in form, a poster, a splash screen, a wireframe and an empty page. No design of a user was sent.

**The first request**

| Question | Result |
|---|---|
| Does the API take our request? | Yes. A score runs from 0 to 3, as SRS-16 assumed. Yes/no, choice and score come back in the form that `decisionClient.js` reads |
| Do more questions change the answers? | No. Four pages, 6 repeats with 14 and with 53 questions: the same range for each of the 6 questions compared |
| How steady is one answer? | Clear answers move by 0.10 at most. Unsure ones move more: 0.30 to 0.64 for `unreadable` on the cut-off page |
| Do more questions take longer? | No. The middle value is 0.3 to 0.5 s, the longest 1.1 s |
| How many tokens? | 1,600 for today's four questions, 1,900 with explanations, 4,100 with finding and picture questions, 11,500 with all 53 |
| Does today's "broken or unfinished" stop runs wrongly? | Yes. It was at 0.8 or more on 5 of 14 pages: the cut-off page, the covering box (exactly 0.80), the rough card, the wireframe and the empty page. The new `broken` stayed under 0.8 on all 14 |
| Are the planted faults found? | All six that a finding question asks about: `placeholder` 1.00, `cut_off` 0.96, `uneven` 0.98, `stray` 0.95, `main_action` "several compete" twice. `blank` 1.00 on the empty page. `stretched` had no test page |
| False alarms? | None on the clean page, dashboard, form, poster and splash screen. On faulty pages more than one question saw the same fault, which led to FR-9.7. `placeholder` also reacted to a bare box with the word "Text" and to the rough empty card |
| Is the kind of screen right? | On all pages where it was sure. Wireframe and empty page gave no clear kind or `other` |
| Do explanations help? | Yes. Without them the clean page gets 0.59 for `placeholder` and the splash screen 0.99 for `blank`; with them 0.00 and 0.63 |
| Is the inventory right? | Mostly. Two were clearly wrong with their first explanation: `has_progress` on 3 pages, `has_decoration` on 4. With the new ones both are right on all 14. Open to debate: a rating figure on the dashboard as `has_social_proof`, a covering offer box as `has_notice`, and colour gradients that stood for photos were not seen as pictures |

**The follow-up** (FR-2 to FR-4), on 7 faulty pages with five numbered parts:

| Question | Result |
|---|---|
| Place | Both readings named the right part on the rough card, cut-off, covering box and competing buttons pages. Only the rough card had both at 0.8 or more; the others had one. On the two pages where the fault is in several parts, the readings differed, so the place stays unclear, as it should. The leftover shapes were named right by both, but neither was sure, so that place stays unclear too |
| Cause | Clear and right for the covering box. Unclear for the rough card and, with marks, for the colours |
| Impact | High on 6 of 7 pages, with and without marks. It changed from High to Medium on one page when marks were drawn. Planted faults are large, so this says nothing yet about small ones |

**Limits of this test.** The pages are simple, and the same person drew them, wrote the questions and judged the answers. The rule of FR-2.4 and two explanations were changed after seeing these answers, so they need new pages to be confirmed. This does not replace S-1 to S-3. Not tested: real Penpot designs, photos, mobile, OpenRouter, Jev, the second request, and lint impact.

### 8.4 Second measurements: small flaws (2026-12-25)
About 125 requests on 16 new pages, then about 200 small ones on enlarged parts of them, about $0.10 in all. The pages are a shop, a mobile settings screen, a pricing page and an article, each clean and with three small flaws (12 in all). Examples: one card 9 px lower than its neighbours, one label cut off, a caption nearer to the next section.

| Question | Result |
|---|---|
| Do today's questions find small flaws? | No. No answer crossed its limit because of a flaw. `focal_point` was a problem on the clean shop page too |
| Do the new questions find them on the whole screen? | 1 of 12 clearly (`stray`), and 1 unsure (`placeholder` 0.6). No false alarm on the 4 clean pages |
| And on an enlarged picture of the part? | 4 of 12, with no false alarm: another button, three equal buttons, uneven gaps, something left behind. This speaks for judging each part, which is a later SRS (§3.2) |
| Does impact tell a flaw from a clean page? | Yes. Told what the problem is, the model gave the flawed page a higher score than the clean one in 12 of 12 pairs, usually 1.2 to 2.5 against 0 to 0.6 (closest: low contrast, 1.2 against 1.0) |
| Does the confidence say how good an impact is? | No. It is low for every score between two levels: the odd button scored 2.44 with a confidence of 0.44. Even a limit of 0.5 drops 36 of 73 answers on flawed pages |
| Does the nearest level work (FR-4.4)? | Yes. Clean pages: 60 of 61 answers are Low, 1 is Medium. Small flaws: 2 High, 37 Medium, 34 Low. The large faults of §8.3: 10 High, 4 Medium |
| Do impact questions change the check answers of the same request? | No. 7 enlarged parts, 6 repeats with none and with 4 impact questions: 34 of 35 averages moved by less than 0.05. The other one, `grouping` on one page, is unsteady by itself (0.15 to 0.93) |
| What happens to a question that does not apply? | The model answers it with `refusal`, for example `one_set` on a page without cards. `decisionClient.js` reads that as no answer |
| Is the place right? | It was known on 4 pages, right each time. With §8.3: 8 of 8 known places were right, and the others stayed unclear |
| `has_progress`, `has_decoration`, `FR-2.4` on new pages | No wrong clear answer |

So lint should find small details and the model should say how much they show. The limits of §8.3 hold here too: drawn pages, one person, no real designs.

### 8.5 Third measurements: the cause of a problem (2026-12-26)
About 100 requests, about 200,000 tokens, about $0.02. 18 pages drawn with one known cause each, and three pages of §8.4, with the question wordings that Part 6 uses. Each was asked 3 times, so 63 readings under FR-2.4.

| Question | Result |
|---|---|
| Is a known cause the right one? | 29 readings gave a cause, and all 29 were right. 34 stayed unclear. None was wrong |
| Which causes are found? | Low contrast, parts out of place, too much text, mixed shapes, mixed type, different buttons, elements lost in the background: each time. Several strong texts or strong colours: 2 of 3 times. A busy background: once |
| Which stay unclear? | Parts that collide, one colour that does not belong, overflow, no grid, no picture, too many colours, a split group, different cards, a caption far from its picture |
| Impact of the same problems | From 0.5 to 3.0: High for 7 of the 21 pages, Medium for 8, Low for 6 |
| Today's questions on a clean page | `focal_point` 0.01 and "generic or boring" 0.81, so a plain page still gets opinions that are open to debate. They were there before this SRS |

The limits of §8.3 hold here too.

### 8.6 First runs of the built first request (2026-12-26)
The code of this branch, with the real model and 16 pages of §8.3 to §8.5. No layers or lint findings were passed in, so this checks the first request, the main questions and the confirmation, not the lint.

| What | Result |
|---|---|
| Speed and requests | All 16 runs finished, 0.4 to 2.8 s each, 1 or 3 requests |
| Pages with a known fault | Clashing colours, overlap, cut-off content, placeholder text, uneven spacing and competing buttons: each flagged by its own question. Parts out of place: `uneven` and `craft` |
| Pages without a fault | No finding, only unsure answers of the main questions, most often `engagement` and `focal_point` |
| "Judged as" | A kind was named for 13 pages; the page with parts out of place got none. A settings screen was read as a form, so "No form field is seen" was said of it |
| Almost empty | The empty page and a splash screen ended the run. A real splash screen with 3 or more layers goes on (FR-9.4); that part was tested without the model |

### 8.7 Fourth measurements: place, and where the impact is asked (2026-12-26)
About 570 requests, about 2.9 million tokens, about $0.30.

| Question | Result |
|---|---|
| Is a known place the right one? 16 pages with 5 numbered parts, a known fault, 3 times each | With the wordings first planned: 18 or 19 right, 29 or 30 unclear, 0 wrong. With "Point to the marked part with this problem: …" as the second wording: 30 right, 18 unclear, 0 wrong. That wording is used |
| Do the numbered tags change the impact? | Yes: another level on 5 of 16 pages, and on 8 of 16 when the question says to ignore the tags. So the impact is asked on the picture without tags |
| Is the impact steady there? | The same question twice: the same level on 15 of 16 pages. All impact questions in one request: also 15 of 16 |
| Do impact questions change the other answers of the first two requests? | No more than asking twice. 50 pages: 62 of 2,650 answers of the first request crossed a limit (60 when simply repeated), and 22 of 950 of the second (25 when repeated) |

### 8.8 The built follow-up, end to end (2026-12-26)
The code of this branch in a browser, with the marks it draws itself, the real model and 43 drawn pages. No lint findings were passed in.

| What | Result |
|---|---|
| Runs | 140 runs, all finished, 0.8 to 4.2 s in the first 83, 2 to 5 requests |
| Places when the screen has 2 large parts (header, content) | 14 places given, 3 wrong: the navigation bar was named for a problem in the cards |
| The same with the wrapper layers opened by hand | 22 places given: 20 right, 2 named one of several parts that have the problem, 0 wrong |
| The final code, which opens large parts itself (FR-3.1), 19 pages, 3 times each | 43 places given: 37 right, 6 named one of several parts that have the problem, 0 wrong |

The limits of §8.3 hold here too.

## 9. Acceptance criteria

| ID | Criterion | Covers |
|---|---|---|
| AC-1 | With a scripted model: a run without problems makes no J-5 request; with one problem, one screen request and one zoom; with five problems, the first three in the order of FR-1.4 are asked about and five are given; after a stopping breaker, J-5 runs and J-2 to J-4 do not | FR-1.1 to FR-1.4 |
| AC-2 | A run never makes more than 10 requests, or a message more than 20. With a fake clock: no J-5 step starts with less than 5 s left, and a run limit during J-5 leaves the run `done` | FR-1.5, NFR-2 |
| AC-3 | When the screen request or the zoom fails, times out or has no picture, the same judgements are given as without J-5, with what was known before | FR-1.6, FR-3.7, NFR-1 |
| AC-4 | After Stop, or with Opinion switched off, no J-5 request is made and nothing is given | FR-1.7 |
| AC-5 | Reading table for cause and place: equal with one confidence of at least 0.8 is known; different, equal with both under 0.8, `other`, missing or malformed is unclear. The second reading has another wording, and in the body that is sent its options are in the reverse order, on both routes, `other` last | FR-2.2 to FR-2.4, FR-3.4 |
| AC-6 | The 4 breakers, the 9 main questions and `uneven` have a cause list with 2 to 4 causes and `other`; every cause and every finding question has a text and an advice | FR-2.1, FR-5.1 |
| AC-7 | Parts on fixtures: a flat card is one part; a full-bleed background is left out; a background with one wrapper gives the parts of the wrapper; at most 8; numbering order; fewer than 2 parts, or no lint tree, asks no place | FR-3.1, FR-3.5 |
| AC-8 | A layer deleted or moved during the request does not change which layer a mark means | FR-3.3 |
| AC-9 | The pictures of J-1 to J-4 have no marks. No layer name, text or id is in a J-5 request | FR-3.2, FR-3.9 |
| AC-10 | Impact reading at 1.49, 1.5, 2.49 and 2.5, with a high and a low confidence, and without a valid answer. B-4, Q-9 and B-10T are never asked | FR-4.3, FR-4.4 |
| AC-11 | A unit with an SRS-16 check is never pushed out of J-3. At most 2 units are added for impact, only for Warnings, and none when no Opinion question is asked. One question per rule and unit, at most 4. A clean design makes 2 requests | FR-4.2, FR-4.3 |
| AC-12 | For each impact, the level, the routing and the number of findings are the same as without it. Only High changes the order, and only upwards | FR-4.5, FR-4.6, FR-7.5, NFR-1 |
| AC-13 | All 24 lint rules, their variants of Appendix A and the 19 Opinion rules have an effect of at most 90 characters | FR-6.1, Appendix A |
| AC-14 | The card shows the parts of FR-6.1 for a lint finding without a run, a lint finding with an impact, and an Opinion finding with known and with unclear details, the latter with the general advice (AC-37). No number from the model is shown | FR-6.1 to FR-6.4 |
| AC-15 | Show, Ignore, Restore and "Ask the agent to fix these" work for an Opinion finding. An ignored one stays ignored after an edit and a new run. A run replaces only the questions it gave a usable answer to; an edit adds "May be out of date"; a confirmed hint is one card; Check again makes no model request. The request leaves out a finding that is not confirmed and keeps one that may be out of date; the button is shown only when a finding is left | FR-6.5 to FR-6.7, FR-6.9 |
| AC-16 | Show me is live for Opinion rules, with the defaults of FR-6.8. Stored settings with Send and End off, for one level and for all rules: the same questions are asked after the update as before. The row shows with Lint off and Opinion on | FR-6.8 |
| AC-17 | The agent's blocks hold the new parts, give an effect once per rule, stay in the limits of FR-7.4 with the information lines cut first, never cut an id, and never list fewer findings than without them (but AC-53). The instructions hold the text of FR-7.6. The general advice of AC-37 is the first to give way (AC-38) | FR-7 |
| AC-18 | The log counts of FR-8.1 and FR-8.3 | FR-8 |
| AC-19 | An impact found by a run is in the `beauty-judge` result, in the end-of-turn lint block, and in a later `beauty-check` and the list; it goes when the finding changes. When the judge fails, the end-of-turn block holds the same findings without it | FR-4.7, FR-4.9 |
| AC-20 | The zoom: the part chosen at each tie-break; no zoom for a part with fewer than 2 parts or outside the size limits; a zoom answer never replaces a known cause or impact | FR-3.6, FR-3.7 |
| AC-21 | A change of the follow-up questions changes the cache key and no judgement key. A repeated request is served from the cache. The question counts of J-5 stay within 12 | FR-5 |
| AC-22 | `npm run test:formal:srs24` passes | §10 |
| AC-23 | The first request has the 4 breakers and the 48 questions of Appendix C, `main_action` twice, and passes the two wording tests of `judgeQuestions.test.js` (no "not", "n't" or "never"; no counting or measuring). Each `choice` has `other` | FR-9.1, Appendix C |
| AC-24 | With a scripted model: after `clash` or any finding question, the second request is made; after `overlap`, `unreadable` or `broken` it is not, and clear findings of the first request are still given | FR-9.2, FR-9.3 |
| AC-25 | `blank` yes with fewer than 3 visible layers or no lint tree: one request, no judgement even with a breaker at yes, the line of FR-9.4, the lint unchanged. `blank` yes with more layers, or unsure: the run goes on | FR-9.4 |
| AC-26 | With routes off, `screen_kind` and `wireframe` change no question and no finding, only the line. With routes on, each row of the table in FR-9.6 has its effect, and lint, breakers and checks are the same | FR-9.5, FR-9.6 |
| AC-27 | `main_action` gives a Warning only when both readings agree and one is sure. The cases of FR-9.7. In J-4, today's questions are never left out because of a new one | FR-9.7, FR-9.8 |
| AC-28 | The table has 43 rules (with the two of SRS-28). With every Opinion rule off before the update, no request is made after it. With the four breaker rules off and one finding rule on, the first request is made without the breakers | FR-6.8, FR-9.9 |
| AC-29 | Changing the wording of one question changes the judgement keys of that question only | FR-9.10 |
| AC-30 | "Seen" at 0.8, not at 0.79; "not seen" at 0.2, not at 0.21. The sentence names only what is seen. `has_footer` and `has_screen` are not asked on a cut picture. With the setting off, no inventory question is sent | FR-9.11, FR-9.14 |
| AC-31 | Every yes/no question of the first request has both explanations and every option a description, at most 220 characters, within the wording rules. Both routes send them, also for the wordings of J-4 | FR-9.12 |
| AC-32 | Each need of FR-9.13 gives its line when clearly not seen, and none when unsure, when the picture is cut, or when `has_cta` and `main_action` contradict each other. The comparison with layers gives no line while it is off. No finding is made from either | FR-9.13 |
| AC-33 | Two readings of `main_action` with the same fault and confidences 0.76 and 0.70 give a Hint, and so do 0.5 and 0.5 and 0.5 and 0.799; 0.499 and 0.79 give nothing, and an old entry is tagged; one of at least 0.8 is a Warning, 0.49 with 0.8 and 0.3 with 0.9 included; different options, a non-fault option, or a missing or malformed confidence give nothing. The Hint is not asked again in J-4, has no follow-up and no impact, is not merged, and is not given by a run that a breaker stopped. The reading of cause and place is unchanged | FR-9.8 |
| AC-34 | The cases of FR-6.6: tagged, untouched (same object), replaced, cleared; the tagged card is last in its level in the sections and in a unit, also with impact High; a tagged and a current finding do not merge | FR-6.1, FR-6.6, FR-9.7 |
| AC-35 | For every stored assignment of the Warning switches of `main_action` and of its formerly unreported Hint switches, each route (Show me, Send, End) asks the rule after the update exactly when its Warning switch of that column was on, so the run at the end of the turn is wanted exactly when it was before; a Hint switch stays on only when an older Opinion rule has the Hint switch of its column on; no switch is turned on | FR-6.8 |
| AC-36 | A category equal to the screen's name after normalising is not sent, not in the cache key, asks no `typicality`, is not kept for the end-of-turn run, and the result says so; "Pricing" on "Pricing page" is kept | FR-9.15 |
| AC-37 | Each of the 14 rules of Appendix B.1 gives its general advice on an Issue or Warning card and in the agent's line while the cause is unclear, also without J-5; a known cause wins; a Hint and an Unsure line have none | FR-6.1, FR-7.1 |
| AC-38 | Over 600 seeded lists and a sweep of sizes around the limit, the agent's text with general advice is the text without it plus the advice, or exactly the text without it | FR-7.4, NFR-1 |
| AC-39 | The diagnostic lines: the cases of FR-8.4, at most 12 lines of 120 characters, only the fixed vocabulary, and not in what `toModelOutput` returns, in both branches | FR-8.4 |
| AC-40 | A review by the main agent, by a sub-agent and at the end of a turn each give one card. A refused one gives the tool box | FR-10.1 |
| AC-41 | Every card and the list have the right scope line in every state, collapsed ones too. "Everything" is never said after a check that was cut off | FR-10.2, FR-11.3 |
| AC-42 | Asked for: open. By itself: collapsed. Replaced: collapsed. The user's choice wins over all three | FR-10.5 |
| AC-43 | Two reviews of one screen: only the second has Ignore and Ask. If the second fails, the first keeps them | FR-10.6, FR-10.8 |
| AC-44 | An edit after the picture and before the answer tags the card. After a reload every card is tagged | FR-10.7 |
| AC-45 | The request holds exactly the open, confirmed Issues and Warnings of its card, and its number is the number on the button | FR-10.10, FR-11.7 |
| AC-46 | Ignore in one card changes the box and a later review at once; Restore brings the finding back in all | FR-12.1 |
| AC-47 | No opinion is in the line, the list or its counts. The box lists exactly the latest reviews with open findings on this page | FR-11.1, FR-11.6 |
| AC-48 | 12 findings of one rule are one group and count as 12. Ignoring the group does not hide a thirteenth that comes later | FR-11.4 |
| AC-49 | No button of either place makes a request to the decision model | FR-12.3 |
| AC-50 | A stored chat draws its cards again, with no picture and no answer of the model in the stored data. An older chat still opens | FR-10.13 |
| AC-51 | The agent's texts are the same as before this change for the same findings | FR-12.6 |
| AC-52 | Changing the switches for D-20 asks no question that was not asked before | FR-10.4 |
| AC-53 | With a Hint of `main_action`, the agent's text is the text without the rule with that line first among the Unsure lines and, when it had no line, without its last Unsure lines, as few as needed; no other line, no information line and nothing of "Measured, by impact" differs; "and N more" counts what has no line; the limits hold. Without that Hint, or with no room, the text is the same. Screen B (0.59 and 0.72, 7 other unsure opinions, "5 not listed: no room"), 600 seeded lists in both channels and a sweep around the limit | FR-7.4, NFR-1, D-22 |

## 10. Formal verification

Model: [`specs/quint/srs24_follow_up.qnt`](../../../specs/quint/srs24_follow_up.qnt), checked with Quint 0.33.1. Quint fits because the rules are about the order of requests and about what may change between a request and its answer.

State: the switches (Opinion on, inside a turn), the stage, the requests used, what each of seven items settled to (a breaker that ends the run, three screen questions, a finding question, a lint warning, a lint hint), whether the picture is empty or a wireframe, the request in progress, the list of marks made with its picture, what a mark would mean now, the details found, and ghost logs. Actions: the first request with its breakers and first-look questions, the other SRS-16 stages in short form, the screen request, the zoom, an answer with any content, a failed request, delivery; and at any time an edit by the user during a request, the switch going off, and Stop.

### 10.1 Requirements covered

Each rule has a guard in the model. Setting the guard to `false` gives a broken variant (a mutant), and the invariant must then fail.

| Requirement | Invariant | Guard | The mutant fails in |
|---|---|---|---|
| FR-1.2 only problems are followed up | `inv_onlyBad` | `G_ONLY_BAD` | Simulation |
| FR-1.2, FR-1.4 only what was asked about gets a cause or a place | `inv_scope` | `G_SCOPE` | Simulation |
| FR-1.4, FR-1.5 at most 10 requests, at most 2 of them in J-5 | `inv_budget` | `G_REQS` | Apalache, 6 steps, and `fullBudgetTest` |
| FR-1.4 judgements per request | `inv_perRequest` | `G_PER_REQ` | Apalache, 6 steps |
| FR-1.1, FR-1.3 J-5 is the last stage and the only one after a stopping breaker | `inv_followLast`, `inv_breakerStops` in `srs16_judge_cascade.qnt` | `G_FOLLOW_LAST`, `G_BREAKER` | Simulation |
| FR-1.4 at most 2 follow-up requests; the first 3 problems | `inv_followMax` in `srs16_judge_cascade.qnt`; theorems `followed_*` in `srs24/Srs24/FollowUp.lean` | `G_FOLLOW_MAX` | Simulation; Lean build |
| FR-1.6 a failed follow-up does not end the run | `inv_followSoft` in `srs16_judge_cascade.qnt` | `G_FOLLOW_SOFT` | Simulation |
| FR-1.5, NFR-2 at most 10 requests; §12 | `run_within_budget`, `breaker_at_most_three`, `per_message` in `srs16/Srs16/Budget.lean` | Lean | Lean build |
| FR-5.2 questions per request | `screen_questions_le` in `srs24/Srs24/FollowUp.lean`, `zoom_questions_le` in `srs24/Srs24/Zoom.lean` | Lean | Lean build |
| FR-3.7, AC-20 a zoom keeps what is known | `keeps_cause`, `keeps_impact`, `place_inside`, `nothing_read` in `srs24/Srs24/Zoom.lean` | Lean | Lean build |
| FR-1.6, FR-9.3, NFR-1 a failed follow-up loses no judgement, and what the first request found is kept after a breaker | `inv_keep` | `G_KEEP` | Simulation |
| FR-1.7 no request and no delivery after Stop or switched off | `inv_allowed` | `G_SWITCH` | Simulation |
| FR-2.4, FR-3.4 two equal answers that are sure enough, never `other` | `inv_agree` | `G_AGREE` | Simulation |
| FR-3.3 an answer means the layer that was marked | `inv_place` | `G_FROZEN` | Apalache, 4 steps |
| FR-3.3 no zoom when its part is no longer as J-0's tree has it | `inv_place` | `G_SAME` | Apalache, 8 steps |
| FR-3.6 at most one zoom, only into a part that was found | `inv_zoom` | `G_ZOOM` | Simulation |
| FR-3.7 a zoom removes or replaces nothing known | `inv_keepPlace` | `G_KEEP_PLACE` | Apalache, 6 steps |
| FR-4.4 without a valid answer there is no impact, for lint and Opinion | `inv_impact` | `G_SURE` | Simulation |
| FR-4.3, AC-11 a unit with a check is never pushed out; at most 2 units are added (J-3, lint) | `inv_checksFirst`, `inv_impactMax` in `srs16_judge_cascade.qnt`; theorems `j3_cap`, `checks_never_pushed_out`, `at_most_two_added`, `none_without_opinion` in `srs16/Srs16/Budget.lean` | `G_CHECKS_FIRST`, `G_IMPACT_MAX` | Simulation; Lean build |
| NFR-1 a failed impact-only request does not end the run | `inv_softImpact` in `srs16_judge_cascade.qnt` | `G_SOFT` | Simulation |
| FR-4.4 the level nearest to the score (2.5, 1.5) | `no_answer_not_judged`, `answer_is_judged`, `high_iff`, `high_monotone` and fixed values in `srs24/Srs24/Impact.lean` | Lean | Lean build |
| FR-4.5, FR-4.6 High first within one group, nothing added, removed or changed | `length_eq`, `mem_iff`, `no_high_same`, `others_keep_order`, `highs_keep_order` in `srs24/Srs24/Impact.lean` | Lean | Lean build |
| FR-4.5 impact does not change a level | `inv_level` | `G_LEVEL` | Simulation |
| FR-9.2 a finding question or a colour clash never ends the run | `inv_noStop` | `G_STOP` | Simulation |
| FR-9.4 an empty picture costs one request and gives no judgement | `inv_blank` | `G_BLANK` | Simulation |
| FR-9.4 `blank` ends the run only when the layers agree | `inv_blank` | `G_THIN` | Simulation |
| FR-9.6 a route never leaves out a lint finding | `inv_route` | `G_ROUTE` | Simulation |
| FR-9.2 a run ends early only on a stopping breaker or an empty picture | `inv_goesOn` in `srs16_judge_cascade.qnt`; theorem `goes_on` in `srs16/Srs16/Budget.lean` | `G_MILD` | Simulation; Lean build |
| FR-6.8 a new rule starts off when every older Opinion rule is off | `newFollowExhaustiveTest` in `srs20_guardrails_settings.qnt` | `G_NEW_FOLLOW` | `quint test` |
| FR-2.4 as FR-9.1 uses it, FR-9.8, AC-27 (order in J-4) | `agree_symm`, `agree_same`, `never_other`, `needs_one_sure`, `one_sure_is_enough`, `old_never_pushed_out`, `new_only_in_free_slots` in `srs24/Srs24/FirstLook.lean` | Lean | Lean build |
| §12 at most 3 requests when J-1 finds a stopping breaker | `inv_breakerBudget` (both Quint models) | `G_BREAKER` in the cascade model | Simulation |
| FR-9.8, D-15, AC-27, AC-33: the Warning as before, the Hint only for the same fault with two confidences from 0.5 and below 0.8; one of at least 0.8 is a Warning whatever the other | `weak_iff`, `warning_as_before`, `hint_iff`, `hint_needs_both`, `hint_needs_floor`, `low_is_nothing`, `one_sure_warning`, `differ_nothing`, `fine_never_finding`, `weak_symm`, `mainAction_symm` and fixed values in `srs24/Srs24/FirstLook.lean` | Lean | Lean build |
| FR-6.6, AC-34: the life of an entry and the order in one level | `untouched_same`, `no_proof_untouched`, `dead_untouched`, `notJudged_untouched`, `muted_never_tags`, `noAnswer_*`, `fine_clears`, `finding_untagged`, `tag_only_from_noAnswer`, `tagged_until_answer`, `settled_is_answered`, `neither_is_not_answered`, `oldLast_split`, `old_after_high` in `srs24/Srs24/ListEntry.lean` | Lean | Lean build |
| FR-6.5, D-16, AC-15: what the fix request holds, and when the button is shown; FR-6.6 for two readings below 0.5 | `request_none_tagged`, `request_length_le`, `tagged_takes_no_place`, `shown_iff`, `only_tagged_nothing`, `request_prefix`, `stale_included`, `low_tags` in `srs24/Srs24/ListEntry.lean` | Lean | Lean build |
| FR-6.8 (1.1), AC-35: the new Hint level never turns a rule or a route on; other new rules do not count | `hintLevelExhaustiveTest` in `srs20_guardrails_settings.qnt` | `G_HINT_FOLLOW`, `G_OLDER_ONLY` | `quint test` |
| FR-9.15, AC-36: what is ignored and what that means | `empty_matches_nothing`, `ignored_as_none`, `kept_otherwise`, `any_name_counts`, `whole_only` in `srs24/Srs24/Category.lean` | Lean | Lean build |
| FR-6.1, FR-7.1, AC-37: whose advice is shown | `known_wins`, `own_before_general`, `general_when_unclear`, `hint_none`, `same_without_general` in `srs24/Srs24/Advice.lean` | Lean | Lean build |
| FR-7.4, AC-38: the general advice gives way first | `general_first`, `gives_way`, `nothing_lost` in `srs24/Srs24/Advice.lean` | Lean | Lean build |
| FR-8.4, AC-39: the cap, and nothing of it to the model | `all_counted`, `lines_le`, `more_iff`, `chars_le`, `model_sees_none`, `rest_kept`, `forModel_idem` in `srs24/Srs24/Diagnostic.lean` | Lean | Lean build |
| FR-8.4, AC-39: a number stays on its own side of a limit | `below_stays_below`, `reached_stays`, `moves_at_most_one` in `srs24/Srs24/Diagnostic.lean` | Lean | Lean build |
| FR-7.4, NFR-1, D-22, AC-53: which lines give way | `no_hint_same`, `no_room_same`, `none_to_give_way`, `sure_kept`, `hint_first`, `given_when_room`, `nothing_new`, `move_perm` and fixed values in `srs24/Srs24/UnsureFirst.lean` | Lean | Lean build |
| FR-7.4, D-22, AC-53: the count and the limits | `more_right`, `limits_kept` in `srs24/Srs24/UnsureFirst.lean` | Lean | Lean build |
| FR-11.4, FR-11.7, AC-48: groups, their order and Ignore (§10.6) | `places_sum`, `nothing_lost`, `same_inside`, `ids_differ`, `first_leads`, `order_kept`, `firsts_in_order`, `request_starts_with_first`, `present_hidden`, `later_listed`, `only_its_keys` and fixed values in `srs24/Srs24/Groups.lean` | Lean | Lean build |
| FR-12.4: the note closes for good and shows only with something to show (§10.6) | `inv_final`, `inv_something`, `inv_first`, `inv_only` in `srs24_first_note.qnt` | `G_FINAL`, `G_SOMETHING`, `G_ROW`, `G_EITHER`, `G_ONLY` | Simulation |

`quint test` also checks the reading functions and the zoom merge on fixed values (`readingTest`), the largest run of 10 requests with no third follow-up (`fullBudgetTest`), a failed follow-up after a breaker (`failedFollowUpKeepsBreakerTest`), and an empty picture (`blankTest`).

### 10.2 Checks run (2026-12-25)

| Command | Bounds | Result |
|---|---|---|
| `npm run test:formal:srs24` (typecheck, `quint test`, `quint run --invariant=all_inv`) | 10,000 random runs of at most 16 steps | 4 tests pass, no violation |
| `quint verify specs/quint/srs24_follow_up.qnt --invariant=all_inv --max-steps=10` (Apalache, needs Java and about 10 GB) | Every run of at most 10 steps | No violation, 349 s |
| Mutants: `quint run` on 12, Apalache on the 4 that random runs reach too rarely | 30,000 random runs of at most 16 steps; Apalache 4 or 6 steps | All 16 caught (table above) |
| Witnesses, states that must be reachable | 30,000 random runs of at most 16 steps, else Apalache with 4 to 7 steps | All 15 reached: 11 in simulation; `w_fullBudget`, `w_zoomDone`, `w_allKnown` and `w_innerPlace` with Apalache |

The npm script is the quick check. Random runs often stop early, because Stop and switching off are always possible, so the quick check alone is weak evidence. Run the `quint verify` line whenever the model changes.

A passing bounded check is evidence, not proof. The bounds are the ones in the table, with 7 items, 2 marks and one run.

FR-6.8 is checked in SRS-20's model (`specs/quint/srs20_guardrails_settings.qnt`, `inv_keepOff`, `unlockExhaustiveTest`):

| Command (2026-12-26) | Bounds | Result |
|---|---|---|
| `npm run test:formal:srs20` | 5,000 random runs of at most 25 steps; `unlockExhaustiveTest` 3 rules x 64 assignments; `migrationExhaustiveTest` 65,536 old states | No violation, both tests pass |
| Mutant `G_KEEP_OFF = false` (`quint test`; `quint run --invariant=inv_keepOff --max-samples=5000 --max-steps=25`) | as shown | Both tests fail and `inv_keepOff` is violated |

FR-4 in the cascade and in the two Lean projects:

| Command (2026-12-26) | Bounds | Result |
|---|---|---|
| `npm run test:formal:srs16` | the random runs of the script; `lake build` of `specs/lean/srs16` | No violation, the build passes |
| `npm run test:formal:srs24` | as in the first table, then `lake build` of `specs/lean/srs24` | 4 tests pass, no violation, the build passes |
| Mutants of `G_CHECKS_FIRST`, `G_IMPACT_MAX`, `G_SOFT`: `quint run` on the invariant of each | 5,000 to 200,000 random runs of at most 25 steps | All 3 violated; `G_IMPACT_MAX` needs 200,000 |
| Witnesses `w_impact`, `w_impactAfterConfirm`, `w_softFail` | 30,000 random runs of at most 25 steps | All 3 reached |

The mutant of `G_BUDGET` in the cascade model was not caught in 1,000,000 random runs, and the model before this change does not catch it in 200,000 runs either. Apalache catches it (2026-12-26, on this model): `quint verify --invariant=inv_budget --max-steps=11` finds a violation. On the model without the mutant, `all_inv` holds in every run of at most 11 steps (98 s), and `w_fullBudget` is reached within 13 steps.

**Exhaustive checks of the final models** (Apalache, 2026-12-26). They replace the older Apalache results in this section:

| Command | Bounds | Result |
|---|---|---|
| `quint verify specs/quint/srs24_follow_up.qnt --invariant=all_inv --max-steps=10` | Every run of at most 10 steps | No violation, 1140 s |
| The same on the mutants `G_SAME` (`inv_place`) and `G_REQS` (`inv_budget`) | At most 8 steps | Both violated |
| The same for the witnesses `w_fullBudget` and `w_innerPlace` | At most 8 steps | Both reached |
| `quint verify specs/quint/srs16_judge_cascade.qnt --invariant=all_inv --max-steps=9` | Every run of at most 9 steps | No violation, 48 s |
| The same for the witness `w_fullBudget` | At most 16 steps | Reached |

The follow-up and the zoom (Parts 6 and 7). `srs24_follow_up.qnt` was compared with the code; it changed in two places of its logic, so `quint verify` was run again (table above): the impact of an Opinion finding comes from the answers of its own question (FR-4.2), and a zoom's picture can show other layers than J-0's tree has (FR-3.3, guard `G_SAME`, with edits also between the two requests).

| Command (2026-12-26) | Bounds | Result |
|---|---|---|
| `npm run test:formal:srs16` | typecheck, 5,000 random runs of at most 25 steps, `lake build` of `specs/lean/srs16` | No violation, the build passes |
| `npm run test:formal:srs24` | typecheck, `quint test` (4 tests), 10,000 random runs of at most 16 steps, `lake build` of `specs/lean/srs24` | 4 tests pass, no violation, the build passes |
| Mutants `G_FOLLOW_MAX`, `G_FOLLOW_LAST`, `G_FOLLOW_SOFT`, `G_BREAKER` of the cascade model: `quint run` on the invariant of each | 5,000 random runs of at most 25 steps | All violated |
| Mutants of the 17 guards of `srs24_follow_up.qnt`: `quint run` on the invariant of each | 60,000 random runs of at most 25 steps; `G_REQS` and `G_SAME` 200,000 of at most 20 steps with Stop, switching off, dropping, failing and delivering left out of `step` | All violated; the two named are not reached on the full `step` |
| Witnesses of the cascade model, the new ones included | 5,000 random runs of at most 25 steps | All reached but `w_fullBudget` (now 7 requests), missed by 100,000 runs; with only the progress actions in `step` it is reached within 1,000,000 runs of at most 20 steps |
| Witnesses of `srs24_follow_up.qnt` | 10,000 random runs of at most 16 steps | All reached but `w_fullBudget`, `w_zoomDone`, `w_allKnown` and `w_innerPlace` at these bounds. `w_zoomDone` and `w_allKnown` are reached by 100,000 runs of at most 25 steps; `w_fullBudget` and `w_innerPlace` are not and need `quint verify` |

The first request (FR-9, Part 5):

| Command (2026-12-26) | Bounds | Result |
|---|---|---|
| `npm run test:formal:srs16` | typecheck, 5,000 random runs of at most 25 steps, `lake build` of `specs/lean/srs16` | No violation, the build passes |
| `npm run test:formal:srs20` | 5,000 random runs of at most 25 steps; `newFollowExhaustiveTest` 4,096 assignments of the 12 older switches, with the new rule at its defaults and all off | No violation, 3 tests pass |
| `npm run test:formal:srs24` | as in the first table, then `lake build` of `specs/lean/srs24` | No violation, the tests and the build pass |
| Mutant `G_MILD = false`: `quint run --invariant=inv_goesOn` | 5,000 random runs of at most 25 steps | Violated |
| Mutant `G_NEW_FOLLOW = false`: `quint test` | as shown | `newFollowExhaustiveTest` fails |
| Witness `w_mild` | 5,000 random runs of at most 25 steps | Reached |

`w_fullBudget` of the cascade model is reached by some random runs of 30,000 and missed by others; Apalache was not re-run on this change.

Version 1.1 (FR-6.6, FR-6.8, FR-9.8; 2026-12-28):

| Command | Bounds | Result |
|---|---|---|
| `npm run test:formal:srs24` | typecheck, `quint test` (4 tests), 10,000 random runs of at most 16 steps, `lake build` of `specs/lean/srs24` | 4 tests pass, no violation, the build passes (21 jobs with the files added later the same day) |
| `npm run test:formal:srs20` | typecheck, 5,000 random runs of at most 25 steps, `quint test`; `hintLevelExhaustiveTest` 8,192 cases since 2026-12-29 (64 stored assignments of the new rule x 64 of the 6 older Hint switches x 2 of the other new rules) | No violation, 4 tests pass |
| `npm run test:formal:srs16` | typecheck, 5,000 random runs of at most 25 steps, `lake build` of `specs/lean/srs16` | No violation, the build passes (13 jobs) |
| Lean mutants, `lake build` of a scratch copy: M1 `weak` accepts a missing confidence; M2 the Hint ignores the fault list; M3 `weak` drops `a = b`; M4 `weak` drops `a ≠ other`; M5 "no answer" removes the entry; M6 "no answer" creates an entry; M7 `reply` ignores the request log; M8 a finding keeps the tag; M9 the tag order is applied before the impact order | each mutant alone | All 9 fail the build (run again after D-15 and D-16): M1 `weak_iff`; M2 `hint_iff`, `fine_never_finding`; M3 `weak_iff`, `differ_nothing`; M4 `weak_iff`; M5 `noAnswer_only_tags`, `tagged_until_answer`, `low_tags`; M6 `noAnswer_creates_nothing`, `noAnswer_only_tags`, `noAnswer_idem`, `tagged_until_answer`, `low_tags`; M7 `no_proof_untouched`; M8 `finding_untagged`; M9 `old_after_high`; M1 to M4 and M9 also fail fixed values |
| Mutant `G_HINT_FOLLOW = false`: `quint test` | as shown | `hintLevelExhaustiveTest` fails |

`srs24_follow_up.qnt`, `srs16_judge_cascade.qnt` and `specs/lean/srs16` are unchanged: `inv_agree` is about the cause and place of J-5, whose reading did not change; the finding question of the follow-up model can already settle unsure and is never followed up; neither cascade model says anything about `main_action` or about a Hint of a finding question.

Version 1.1 (FR-6.1, FR-7.4, FR-8.4, FR-9.15; 2026-12-28):

| Command | Bounds | Result |
|---|---|---|
| `npm run test:formal:srs24` | As above, with `Category.lean`, `Advice.lean` and `Diagnostic.lean`; the Lean theorems hold for all values (`whole_only` for fixed ones) | 4 tests pass, no violation, the build passes (21 jobs) |
| Lean mutants, `lake build` of a scratch copy, one at a time: L1 the kept context is built from the raw category; L2 an empty name matches; L3 a prefix of the name counts; L4 the general advice goes first; L5 a Hint gets advice; L6 the first mode is always taken; L7 one line too many; L8 the diagnostic reaches the model | each mutant alone | All 8 fail the build: L1 `ignored_as_none`; L2 `empty_matches_nothing`, `any_name_counts`; L3 `any_name_counts`, `whole_only`; L4 `known_wins`, `own_before_general`, `general_when_unclear`, `same_without_general`; L5 `hint_none`, `same_without_general`; L6 `gives_way`; L7 `lines_le`; L8 `model_sees_none` |
| Code mutants, the named test file in a scratch copy: C1 the name is matched by containment; C2 the raw category is kept before the run; C3 the lint's name, or the picture's, is not tested; C4 the general mode after `full`, or "Try" in every mode; C5 no room kept for the longer opening line; C6 a card takes the general advice first and also on a Hint; C7 `toModelOutput` sends the whole output; C8 any option is printed; C9 no cap on the lines | each mutant alone | All fail at least one test: C1, C2, C3 (both) in the tests of AC-36; C4 (both), C5 in `judgeBlock.follow.test.js`; C6 in `opinionList.test.js`; C7, C8, C9 in the tests of AC-39 |

`srs24_follow_up.qnt` is unchanged: none of these changes the order or the number of requests.

Version 1.1, D-15 and D-16 (FR-6.5, FR-6.6, FR-8.4, FR-9.8; 2026-12-28):

| Command | Bounds | Result |
|---|---|---|
| `npm run test:formal:srs24` | typecheck, `quint test` (4 tests), 10,000 random runs of at most 16 steps, `lake build` of `specs/lean/srs24`; the Lean theorems hold for all whole percents and all lists | 4 tests pass, no violation, the build passes (21 jobs) |
| `npm run test:formal:srs20`, `npm run test:formal:srs16` | as above; neither model changed | Both pass |
| Lean mutants, `lake build` of a scratch copy, one at a time: M10 `weak` drops `50 ≤ y`; M11 `weak` has `50 < x`; M12 the Warning also needs 50 from both; N1 `request` drops the tag test; N2 `take` before `filter`; N3 "shown" from the unfiltered list; N4 the request leaves out stale entries; D1 `printed` without the move | each mutant alone | All 8 fail the build: M10, M11 `weak_iff` and fixed values; M12 `warning_as_before`, `hint_iff`, `mainAction_symm`, `one_sure_warning`; N1 `request_none_tagged`, `tagged_takes_no_place`, `shown_iff`, `only_tagged_nothing`, `request_prefix`; N2 those, `request_length_le` and `stale_included`; N3 `shown_iff`; N4 `stale_included`; D1 `below_stays_below`, `reached_stays`, `moves_at_most_one` |
| Code mutants, the named test file in a scratch copy: C10 the 0.5 is exclusive; C11 the 0.5 is asked of one reading only; C12 the 20 are cut before leaving out; C13 the button is shown from the counts of the list; C14 a number is printed by plain rounding; C15 the 0.5 words also for an option that is no fault; C16 the score by plain rounding | each mutant alone | All 7 fail: C10, C11 in `judgeCombine.test.js`; C12 in `beautySuggestions.test.js`; C13 in `BeautyRow.test.jsx`; C14, C15, C16 in `judgeDiagnostic.test.js` |
| The mutants of the two tables above (M1 to M9, L1 to L8, C1 to C9, `G_HINT_FOLLOW`), run again on this code | each mutant alone | All caught, as recorded |

The Quint models are unchanged: D-15 and D-16 change no request, no order and no switch.

Version 1.1, fixes after review (FR-6.6, FR-6.8, FR-8.4; run 2026-12-29):

| Command | Bounds | Result |
|---|---|---|
| `npm run test:formal:srs20` | 5,000 random runs of at most 25 steps, `quint test`; `hintLevelExhaustiveTest` 8,192 cases | No violation, 4 tests pass |
| `npm run test:formal:srs24`, `npm run test:formal:srs16` | as above | No violation, 4 tests of srs24 pass, both Lean builds pass (21 and 13 jobs) |
| Mutants of `hintVal`, `quint test`, one at a time: `G_HINT_FOLLOW = false`; `G_OLDER_ONLY = false`; the guard of the whole rule instead of one per column | as shown | All 3: `hintLevelExhaustiveTest` fails |
| Lean mutant N5: `answered` ignores what J-4 settled | alone | Fails the build in `settled_is_answered` |
| Code mutants, the named test file in a scratch copy: C17 the guard of the whole rule; C18 the other new rules count as older; C19, C20 a breaker or a pair that J-4 settled is not answered; C21 "not asked again" in the pair line | each mutant alone | All 5 fail: C17, C18 in `guardrailSettings.test.js`; C19, C20 in `opinionList.test.js`; C21 in `judgeCascade.test.js` |
| The earlier mutants (M1 to M12, N1 to N4, D1, L1 to L8, C1 to C16), run again on this code | each mutant alone | All caught |

D-22 (FR-7.4, NFR-1; run 2026-12-29):

| Command | Bounds | Result |
|---|---|---|
| `npm run test:formal:srs24` | typecheck, `quint test` (4 tests), 10,000 random runs of at most 16 steps of `srs24_follow_up.qnt` and of at most 20 steps of `srs24_two_places.qnt`, `lake build` of `specs/lean/srs24` with `UnsureFirst.lean`; its theorems hold for all lists, all `ok` and all lengths, with fixed values for 6 cases | 4 tests pass, no violation, the build passes (23 jobs) |
| Lean mutants, `lake build` of a scratch copy, one at a time: U1 the first `k` Unsure lines are kept; U2 `k` = 0 is never tried; U3 "and N more" does not drop the Hint; U4 the Hint goes after the Unsure lines | each mutant alone | All 4 fail the build: U1 `sure_kept`, `hint_first`, `more_right`, `limits_kept`; U2 `none_to_give_way`, `hint_first`, `given_when_room`, `more_right`; U3 `more_right`; U4 `sure_kept`, `hint_first`, `nothing_new`, `limits_kept`; all 4 also fail fixed values |
| Code mutants, the `judgeBlock` tests in a scratch copy, one at a time: C22 the cap of 3 is not tested; C23 the first Unsure lines give way; C24 any line may give way; C25 the other lines are not compared; C26 an older line that gave way is not counted | each mutant alone | All 5 fail tests of AC-53: C22, C23 screen B, the last-lines test, the sweep, the seeded lists and the rebuild (and AC-33); C24 both no-room tests, the last-lines test, the sweep, the seeded lists and the rebuild; C25 the sweep and the seeded lists; C26 screen B, the seeded lists and the rebuild |
| Code mutant C27: a Warning of `main_action` is treated as its Hint | alone | Fails 2 tests of AC-53: the text without a Hint, and the seeded lists. It survived the first version of the tests; the review found the gap |
| The review: `formatJudgementsBlock` against the version of commit `cfd1974`, with a generator and rules of its own | 6,000 random lists without the Hint; 28,000 with it, both channels | Without the Hint the text and the return value are identical. With it, only the last Unsure lines gave way |

The Quint models are unchanged: D-22 changes no request, no order of requests and no switch.

Version 1.2, Parts 3 and 4 (FR-11.4, FR-12.4; run 2026-12-29):

| Command | Bounds | Result |
|---|---|---|
| `npm run test:formal:srs24` | typecheck, `quint test` (4 tests), 10,000 random runs of at most 16 steps of `srs24_follow_up.qnt`, of 20 steps of `srs24_two_places.qnt` and of 20 steps of `srs24_first_note.qnt`, `lake build` of `specs/lean/srs24` with `Groups.lean` | 4 tests pass, no violation, the build passes (25 jobs). Mutants and witnesses of the new models: §10.6 |

### 10.3 Simplifications
- `UnsureFirst.lean`: a line is a key; the lines above the Unsure ones are one list; `ok` is given.
- `hintLevelExhaustiveTest` has two older Opinion rules, and the Hint switches of the other new rules are one set of columns, all or none.
- Confidences in `FirstLook.lean` are whole percents, so 0.499 and 0.799 are not values of the model. `Diagnostic.lean` takes thousandths, decimals instead of floats, one limit at a time, and only limits that are reached from below; the limit of a "no" (0.2) is tested in the code only.
- The impact of all bad opinions of one request is one answer. Which problems are asked about, the marks, the answers and the times of J-5 are not in the cascade model.
- A request asks about at most 2 judgements in the model and 3 in the product, so that three screen problems can exceed the cap.
- All judgements of one request get the same answers, and "sure" is a yes or no instead of a confidence.
- One item stands for all finding questions and for `clash`. One of the three screen questions stands for all that a wireframe leaves out.
- The two lint items share one impact answer. FR-6.8 and FR-4.9 are not in this model: the switches are in SRS-20's model (§10.2). SRS-16's own stages are only counted; `srs16_judge_cascade.qnt` models them.
- The cascade model (`srs16_judge_cascade.qnt`) has 2 check slots (`CHECK_MAX`, 4 in the product) and 1 added unit (`IMPACT_MAX`, 2 in the product). Its two lint Warnings without a check stand for all such units. It always asks the breakers, so "no added unit without an Opinion question" is in Lean and AC-11 only.
- "One of the two readings is sure" (FR-2.4) is one flag in the model. That the flag is computed right from two confidences is tested by AC-5, not here.
- `inv_noStop`, `inv_blank` and `inv_route` also hold by construction while their guards are on. They state the rule, and the mutants show what breaks without it.
- The finding question that stands for `clash` too has the level Warning in the model; `clash` is an Issue.
- `inv_place` holds by construction while its guard is on, since the answer is read with the frozen list. Its value is the mutant, which shows what goes wrong without the frozen list.
- When both the screen's part and a layer inside it are known, the model checks that nothing known is lost, not that the inner layer is really inside the part.

### 10.4 Not covered

| Requirement | Why, and what checks it instead |
|---|---|
| FR-1.4 (order), FR-3.1 (which parts, the opening of large ones), FR-3.6 (which part) | Sorting and geometry: unit tests (AC-1, AC-7, AC-20); neither model states the choice of parts. The surface rule itself is proved in Lean in SRS-21 |
| FR-3.2 (tags), the marked picture | Drawing is tested with a fake canvas; real pixels are S-3 |
| FR-5.3 | The cache is AC-4 and AC-21 |
| FR-4.2, FR-4.3 (which unit and which 4 questions), the times of NFR-1 | Sorting and clocks: unit tests (AC-11), fake timers |
| FR-4.6 across groups | `Impact.lean` covers one group; that a finding keeps a slot of its own group is a unit test over 500 seeded lists (AC-12) |
| FR-1.5 (times) | Time is not modelled: AC-2 with a fake clock |
| FR-4.4 in the code | `Impact.lean` takes whole hundredths; the reading of the model's floats and of a malformed answer: AC-10 |
| FR-2.1 to FR-2.3, FR-4.1, FR-5, Appendix B | Wording and data: AC-5, AC-6, AC-21. Whether the questions are any good: S-2 |
| FR-3.2, FR-3.5, FR-3.9 | Drawing and request contents: AC-7, AC-9, S-3 |
| FR-4.7 to FR-4.9, FR-6.1, FR-6.2, FR-6.4, Appendix A | Interface, texts and storage: AC-13 to AC-16, AC-19 |
| FR-6.5 (but what the request holds), FR-6.7, FR-6.9 | Not covered by a model: unit tests (AC-14 to AC-16). What the request holds and when it holds something is in `ListEntry.lean`; that the list uses `fixRequestCards` for the button and the text is a unit test. The life and the order of an entry of FR-6.6 are in `ListEntry.lean`, the rest of it by unit tests. FR-6.8 is in SRS-20's Quint model (§10.2) |
| FR-9.8 in the code | Not covered by a model: that `weakAgreeChoice` reads floats (0.5, 0.499, 0.799) and malformed values right (AC-33) |
| FR-8.4, the printed numbers in the code | Not covered by a model: that `onItsSide` of judgeDiagnostic.js does with floats what `printed` does with decimals: a unit test over seeded values around every limit (AC-39) |
| FR-9.15, the Unicode part | Not covered by a model: NFKC, the Unicode classes and lower-casing (the model takes `keep` and `fold` as given): unit tests (AC-36). That the cascade reads the context only after the three name tests, and that the end-of-turn run tests its own screen: unit tests |
| FR-6.1, Appendix B.1, the texts | Not covered by a model: that the 14 texts are true whatever the cause, and their wording: approved by the product owner (D-17) |
| FR-7.4, the lengths | Not covered by a model: the lengths of real lines (`firstFit` takes the block lengths as given, and that the block with general advice is not shorter than the one without): the with/without test (AC-38) |
| FR-7.4 (D-22) in the code | Not covered by a model: the real lengths, that `ok` is computed as "fits and every other line is the same" (details, information lines, opening line), which lines are Unsure in the real order, and the counts `given`, `more`, `absorbed`: the tests of AC-53. In rare tight texts the Hint stays out although a line for it would fit, because the freed room gives another line a longer form: in the review 16 of 8,000 lists made to be tight, and none of 20,000 realistic ones |
| FR-8.4, the paths and the words | Not covered by a model: that every path to a model uses `forModel` (the `Output` theorems are true by construction and state the rule only) and that the lines hold only the fixed vocabulary: the tests of AC-39 |
| FR-6.1 (the tag), FR-9.7 (no merge across the two states), the order in the unit tree, that the cascade fills `requestLog` right | Not covered by a model: unit tests (AC-33, AC-34) |
| FR-6.3 (320 px) | Not covered by a model: checked by hand on a rendered card |
| FR-9.1, FR-9.5, FR-9.7 to FR-9.14, Appendix C | Wording, explanations, the shown lines, merging, the order in J-4, settings, versions and comparing with layers: AC-23, AC-26 to AC-32. Whether the questions are any good: S-2 |
| FR-9.6, other rows, and "never leaves out a breaker or a J-3 check" | Only the skipped main question of the wireframe row and the lint findings are modelled: AC-26 |
| AC-27 | The eight cases of FR-9.7 are built and tested. The layer count of FR-9.4 is tested (AC-25), not modelled. The comparison with the layers of FR-9.13 is not built |
| FR-7, FR-8 | Text formatting and counting: AC-17, AC-18 |
| NFR-2 (tokens and price), NFR-3 | Depend on the provider: S-1 |

### 10.5 AI review and Page check (version 1.2)

Model: [`specs/quint/srs24_two_places.qnt`](../../../specs/quint/srs24_two_places.qnt), Quint. `npm run test:formal:srs24` runs its type check and its random runs. It has two screens, two questions, two measured rules and at most four reviews. At any time the user can edit the page (also during a review), reload, ignore, restore, open, close and ask the agent.

| Requirement | Invariant | Guards whose removal must break it |
|---|---|---|
| FR-10.5 | `inv_collapse`, `inv_toggle` | `G_COLLAPSE`, `G_TOGGLE` |
| FR-10.6, FR-10.8 | `inv_latest` | `G_LATEST`, `G_FAILED` |
| FR-10.7 | `inv_changed` | `G_CHANGED`, `G_CHANGED_RUN`, `G_RELOAD` |
| FR-10.9, FR-10.10 | `inv_ask` | `G_ASK` |
| FR-11.1 | `inv_separate` | `G_SEPARATE` |
| FR-11.6 | `inv_box` | None of its own |
| FR-12.1 | `inv_ignore` | `G_IGNORE` |
| FR-12.3 | `inv_free` | `G_FREE` |

Checks run on 2026-12-28 with Quint 0.33.0:

| Command | Bounds | Result |
|---|---|---|
| `quint typecheck specs/quint/srs24_two_places.qnt` | | Passes |
| `quint run specs/quint/srs24_two_places.qnt --invariant=all_inv --max-samples=10000 --max-steps=20` | 10,000 random runs of 20 steps | No violation |
| The same with one guard at `false`, 5,000 runs of 20 steps | 11 broken variants | Each one is caught by its invariant |
| Six states that must be reachable, 5,000 runs of 20 steps | | All six reached |
| `quint verify specs/quint/srs24_two_places.qnt --invariant=all_inv --max-steps=8` (Apalache, needs Java) | Every run of at most 8 steps | No violation, 49 s |

The type check and the 10,000 random runs were repeated on 2026-12-29 with Parts 1 and 2 built: no violation. The review also put each of the 11 guards at `false` again: each is caught. The model did not change. `quint verify` was not repeated.

These checks are evidence within their bounds, not proof.

**Simplifications.** The model marks every finished review after an edit; it has one page and one chat. It does not model a review that stopped early with some answers, or one the user stopped.

**Not covered by a model:**

| Requirement | What checks it instead |
|---|---|
| FR-10.1, FR-10.12, FR-10.13, FR-12.2, FR-12.5 | Unit tests on rendered cards and stored chats (AC-40, AC-50); keyboard and screen reader by hand |
| FR-10.2, FR-10.3, FR-10.11, FR-11.2, FR-11.3, FR-11.8, FR-12.4 (texts) | Unit tests (AC-41) and the product owner |
| FR-10.4 (settings) | Unit test (AC-52) and `hintShowExhaustiveTest` of the SRS-20 model (guard `G_HINT_SHOW`, all 4,096 assignments); `inv_listLint` for the row (FR-11.1) |
| FR-11.5, FR-11.7 (the label and the 20) | Unit tests (AC-45). Groups and their order are in §10.6 |
| FR-11.4: the texts of a group, the range of measurements and which rules have one, "Show all" in Penpot, focus and 320 px | Not covered by a model: unit and component tests (AC-48) and by hand in Penpot. `Groups.lean` takes rule, level and variant as given. No range exists for B-6, B-7, B-8, B-9, B-10, B-10T, B-11, Q-4, Q-7, Q-8, Q-11, Q-12, B-5 type sizes, Q-1 side margins and Q-6 collisions |
| "As built: Stored" (when a write may remove chats, a start that was not stored, an error at the start) | Not covered by a model: the browser's quota is not modelled (which chats a write may remove is modelled in `specs/lean/srs33`, amended by SRS-33); unit tests in `messagesStorage.patch.test.js` and `aiReviewStore.test.js` |
| FR-12.4: the texts, the place of the note, focus, that it is no chat message | Unit and component tests (FR-12.4) and by hand |
| FR-12.6 | The with/without test (AC-51) |
| Layout at 320 px | By hand in Penpot |

### 10.6 Groups and the first-time note (version 1.2, Parts 3 and 4)

**Groups** (FR-11.4, FR-11.7, AC-48): [`specs/lean/srs24/Srs24/Groups.lean`](../../../specs/lean/srs24/Srs24/Groups.lean), Lean 4.37.1. Lean fits because grouping is a pure function of the list.

| Theorem | Says |
|---|---|
| `places_sum`, `group_places_sum` | The places of all groups are as many as the findings |
| `nothing_lost`, `group_nothing_lost` | Grouping adds and loses nothing |
| `same_inside`, `ids_differ` | One rule, level and variant inside a group, and no two groups share them: every finding is in exactly one group |
| `first_leads`, `order_kept`, `firsts_in_order` | A group stands where its first place stood, and its places keep the order of the list |
| `request_starts_with_first` | The first finding of the list is in the request (FR-11.7) |
| `present_hidden`, `later_listed`, `only_its_keys` | Ignore on a group hides the places it has now, never a later key, and remembers nothing else |
| `twelve_one_group`, `thirteenth_listed`, `mixed` | Fixed values: AC-48 itself, and two rules mixed |

**The note** (FR-12.4): [`specs/quint/srs24_first_note.qnt`](../../../specs/quint/srs24_first_note.qnt). Quint fits because closing is about what happens over time. State: closed, up to 2 cards, up to 2 listed findings, whether the Page check row exists.

| Invariant | Says | Guards whose removal breaks it |
|---|---|---|
| `inv_final` | Once "Got it" was pressed the note is not shown again, also after a reload | `G_FINAL` |
| `inv_something` | It shows only with something to show, while the row exists | `G_SOMETHING`, `G_ROW` |
| `inv_first` | It shows as soon as either place has something, while the row exists, until it is closed | `G_EITHER` |
| `inv_only` | Only "Got it" closes it | `G_ONLY` |

Checks run on 2026-12-29:

| Command | Bounds | Result |
|---|---|---|
| `lake build` in `specs/lean/srs24` | Proof for all lists; `twelve_one_group`, `thirteenth_listed` and `mixed` are fixed values | Builds (25 jobs), no `sorry` |
| Lean mutants, `lake build Srs24.Groups` of a scratch copy, one at a time: M-G1 the first group holds its first finding only; M-G2 Ignore also remembers the next key; M-G3 the findings already grouped are grouped again; M-G4 the first place is put last | each mutant alone | All 4 fail the build: M-G1 `places_sum`, `nothing_lost`, `same_inside`, `order_kept` and the three fixed values; M-G2 `present_hidden`, `later_listed`, `only_its_keys`, `thirteenth_listed`; M-G3 `places_sum`, `nothing_lost`, `ids_from_list`, `ids_differ`, `order_kept`, `firsts_in_order` and the three fixed values; M-G4 `same_inside`, `first_leads`, `order_kept`, `firsts_in_order`, `request_starts_with_first`, `mixed` |
| `quint typecheck specs/quint/srs24_first_note.qnt` (Quint 0.33.0) | | Passes |
| `quint run specs/quint/srs24_first_note.qnt --invariant=all_inv --max-samples=10000 --max-steps=20` | 10,000 random runs of 20 steps | No violation |
| The same with one guard at `false`, `--max-samples=5000`, each with its invariant | 5 broken variants | All 5 are caught |
| Witnesses `w_shownByCard`, `w_shownByList`, `w_closedWithBoth`, `--max-samples=5000 --max-steps=20` | 5,000 random runs of 20 steps | All three reached |

`src/utils/__tests__/findingGroups.model.test.js` checks the statements of `Groups.lean` on the code with 500 seeded lists of up to 40 findings (evidence, not proof). `checksNote.test.js` checks `checksNoteVisible` against `shown` of the Quint model.

**Simplifications.** `Groups.lean` takes a finding as a key, a rule, a level and a variant. The note's model has one chat open at a time and counts up to 2; texts, the place of the note, standalone mode and full storage are not modelled. `quint verify` was not run for the note.

These checks are evidence within their bounds, not proof.

### 10.7 Checks by hand in Penpot (version 1.2)

2026-12-30, build 16:20:07Z of `93ccae0`. Panel 320 px wide, real key presses, no AI call.

| Check | Result |
|---|---|
| (a) One review on a real screen (2026-12-30, build 19:52:29Z of `932545a`, Luna) | **Pass.** The card "AI review: Plant Shop Landing" has the line "Covers this screen only, as it looked at 9:03 PM. AI opinions, so they can be wrong." and the findings or "No issues or warnings on this screen". After a change of the page: "The page has changed since this review" and "Review again". After closing and opening the plugin the cards are drawn again with "The page may have changed since this review". A second review of a screen marks the older card "A newer review of this screen is further down" |
| (b) Groups in Page check (FR-11.4) | **Pass.** "Show all 2 places" selected the four layers of both places and zoomed to 130%; the list kept covering the page. Ignore opens its choice with focus on "Not a problem"; Escape closes only the choice and focus returns to Ignore. After ignoring, focus goes to the next item (16 to 14 warnings). "Restore all 2 places" brings the group back and focus goes to the next Restore |
| (c) First-time note (FR-12.4) | **Pass.** The note "Two kinds of checks" closes with Enter on "Got it", focus goes to the message box, and it stays closed after a reload. Nothing sticks out, in the light and the dark theme |
| (d) Screen reader (FR-10.1, NFR-6), accessibility tree only | **Pass with remarks.** The list is a dialog named "Page check" with headings of level 2 and 3; "Source: Measured" is in the text; Show buttons carry the rule's name; By unit is a tree with levels and works with the arrow keys. Remarks: every "Ignore" button has the same name, and in By unit the finding lists sit inside the tree without a tree role. **Not run:** listening with a real screen reader (needs a person) |

## 11. Implementation

**State on 2026-12-26:** Parts 1 and 3 to 8 are built, each with an independent review and tests; routes (Part 8) are off. Part 2 is done on drawn pages only (§8.3 to §8.8). Real designs (S-2) and the model through OpenRouter are postponed (§8.2); neither has passed.

| Part | Content | Needs |
|---|---|---|
| 1. Clear lint | Effects for lint, the new card for lint findings, the agent's lint text (FR-6.1 to FR-6.4, FR-7.2 to FR-7.4, without impact). It is the most direct answer to small details being ignored | Nothing. Can ship alone |
| 2. Spikes | S-1 to S-3 | A provider key; labels by the product owner |
| 3. Opinion in the list | FR-6.5 to FR-6.9, Opinion effects | D-1 |
| 4. Impact | FR-4, FR-7.6 | Part 2, D-3 |
| 5. First request | FR-9 with routes off, Appendix C | Parts 2 and 3, D-8 |
| 6. Follow-up | FR-1 to FR-3 without the zoom, FR-5, FR-7.1, FR-8 | Parts 2 and 3, D-2 |
| 7. Zoom | FR-3.6, FR-3.7 | Part 6, D-7 |
| 8. Routes | FR-9.6 | Part 5, D-10 |

| File | Change |
|---|---|
| `src/assets/judgeQuestions.js` | The first-look questions as a group of their own (anything in `breakers` ends a run today), a `stops` flag per breaker, a version per question, explanations; `allQuestions` must know the new group, or the wording tests do not see it; cause lists, place and impact questions |
| `src/assets/findingTexts.js` (new) | Effects (Appendix A) and advice (Appendix B) |
| `src/utils/judgeInventory.js` (new) | The sentence of FR-9.11 and the comparison with the kind of screen of FR-9.13. Pure |
| `src/utils/judgeFirstLook.js` (new) | The questions of the first request, its context, the layer count of FR-9.4, the reading of the answers, the routes. Pure |
| `src/utils/judgeFollowUp.js` (new) | Parts, questions, reading, zoom merge. Pure |
| `src/utils/judgeCascade.js`, `judgeCombine.js` | J-1 with the new group (it reads every answer as yes/no today), `blank`, J-4 for finding questions, routes with a context for the second request only; stage J-5, `MAX_REQUESTS` 10, impact questions in J-3 |
| `src/utils/judgePicture.js`, `src/utils/lookAt.js` | Marks on a picture. The agent's `look-at` tool does not get them |
| `src/utils/judgeBlock.js`, `beautySuggestions.js` | The agent's text and order |
| `src/stores/judgeStore.js`, `beautyLintStore.js` | Judgements and impacts for the list |
| `src/components/Chat/Footer/BeautyFinding.jsx`, `BeautyList.jsx` | The card |
| `src/utils/guardrailRules.js`, `guardrailTableView.js`, `guardrailSettings.js`, `guardrailRouting.js` | Six new Opinion rules; `askSet` with the finding questions; the Show me lock goes; the one-time change of stored settings; `routeShow` and `showListEnabled` for both types |
| `src/stores/beautyReview.js`, `src/assets/tools/judgeTools.js` | The impact at the end of the turn and on request (FR-4.9) |
| `src/assets/tools/agentsTools.js` | The instructions of FR-7.6 |
| `src/utils/judgeLog.js` | Counts |

**Version 1.2, parts:**

1. AI review card in the chat, with what is stored for it (FR-10, FR-12.1 to FR-12.3). Built.
2. Page check without opinions: line, scope, box and names (FR-11 but FR-11.4). Built.
3. Groups (FR-11.4, FR-11.7). Built.
4. First-time note, `docs/guardrails.md`, SRS-15, SRS-16 and SRS-20 texts. Built.

| File (Parts 3 and 4) | Change |
|---|---|
| `src/utils/findingGroups.js`, `src/components/Chat/Footer/FindingGroup.jsx`, `focusAfter.js` (new) | Groups of Page check |
| `src/utils/checksNote.js`, `src/stores/checksNoteStore.js`, `src/components/Chat/ChecksNote/ChecksNote.jsx` (new) | The first-time note |

Parts 1 and 2 ship together. Otherwise opinions would show in both places, or in neither.

## 12. Changes to other documents

Checked row by row on 2026-12-29 with Part 4 of version 1.2. "Done" means the target says it, marked as changed by SRS-24, with nothing renumbered.

| Document | Change | State |
|---|---|---|
| SRS-16 FR-3.2, FR-3.3, FR-8, FR-13 and its question tables, and `srs16_judge_cascade.qnt` (`inv_breakerStops`) | The first-look questions; only three breakers and `blank` end a run; a version per question | Done |
| SRS-16 FR-3.3, FR-3.5, FR-3.6, FR-7.1, FR-9.4, NFR-2, D-4 | J-5 after a breaker; units added for impact; 10 requests; new block limits; the user sees judgements | Done (2026-12-29: FR-7.1, FR-9.4 and D-4 added) |
| SRS-15 FR-21.6, NFR-3, R-17, AC-19 | The new limits and opening text of the lint blocks (FR-7.3, FR-7.4) | Done (2026-12-29) |
| SRS-16 FR-5.3 and SRS-15 FR-21.4 | The text of the end-of-turn lint block is written after the judge; which findings are in it is still decided before | Done |
| `specs/lean/srs16/Srs16/Budget.lean` | `maxRequests` 10; `breaker_stops` becomes "at most 3 requests with a stopping breaker" (its own, the screen request and the zoom); `clean_design_two` keeps its meaning only without lint Warnings; `per_message` 20 | Done |
| SRS-20 FR-3.6, FR-5.2, FR-6.5, FR-11.7, §3.2, and `srs20_guardrails_settings.qnt` | Show me is live for Opinion rules and confirmed Warnings, and rules that are off stay off (FR-6.8). SRS-20 FR-6.3 and its Appendix A get the six new rules (41 in all) | Done (2026-12-29: FR-6.5 and FR-11.7 marked). No formal file changes here |
| `judgeQuestions.test.js` (SRS-16 AC-12) | "Yes/no questions have no criteria" becomes "every yes/no question of the first request has both"; the pinned lists, counts and version | Done |
| `guardrailRules.js`, website rule pages | `PUBLISHED_RULE_SLUGS` and a page for each of the six rules; the summary of `broken` loses "or unfinished" | Summary of `broken`: done. The six slugs and their pages: not in this repository (website); the slugs follow the pages |
| Website page of `J:main_action` | A Hint sample, when the export is rebuilt (FR-9.8) | Not in this repository (website) |
| `docs/guardrails.md` | "Opinion findings are never shown there" is no longer true; impact and the follow-up are explained | Done (2026-12-29, version 1.2: two places, groups) |
| SRS-16 FR-4.2, FR-5.1 | A category that is the screen's name is ignored (FR-9.15) | Done (2026-12-29) |

SRS-15's own requirements for the list (FR-5, FR-6.6, FR-7) also carry notes for FR-11 (2026-12-29). Its formal models do not hold the list's sections or names, so none changed.

## Appendix A. Why it matters (effects)

Draft texts, for the product owner to review. At most 90 characters each. Some rules measure several things: a row with a variant (the `variant` that the rule's code already sets) wins over the row of its rule. Findings do not carry their variant to the panel today, so it is read from `measured`, as `judgeCombine.js` and `ruleName` already do.

| Rule | Name | Effect |
|---|---|---|
| B-1 | Off centre | It looks like a mistake, most of all in buttons and icons. |
| B-2 | Nearly aligned | The line looks slightly off, even when people cannot say why. |
| B-3 | Uneven spacing | The row or column looks slightly off, which reads as a mistake. |
| B-4 | Low contrast | Some people cannot read this text, above all in sunlight or with low vision. |
| B-5 | Type sizes too close | The sizes do not read as clear levels, so headings are harder to spot. |
| B-5, `cpl` | Line length | The eye loses its place between lines that are too long or too short. |
| B-5, `lh` | Type sizes too close | Lines are too tight or too loose to follow comfortably. |
| B-6 | Grouping | People connect a label or item with the wrong neighbour. |
| B-7 | Balance | The eye is pulled to one side and the rest looks empty. |
| B-8 | Colour harmony | The colours compete, and attention goes to the wrong place. |
| B-9 | Near-duplicate values | The same thing looks slightly different each time, which reads as careless. |
| B-9, `many` | Near-duplicate values | So many different values make the design look like a patchwork. |
| B-9, `grid:…` | Near-duplicate values | The spacing does not fit the rest, so parts look slightly out of step. |
| B-9, icons | Near-duplicate values | The icons look as if they came from different sets. |
| B-10 | Alignment lines | Without shared lines the layout looks scattered and is slower to scan. |
| B-11 | Repeated parts | One copy stands out for no reason, so people look for a meaning. |
| B-10T | Rule of thirds | The main subject may feel less lively in the frame. |
| Q-1 | Side margins | The content edge jumps from part to part, so the layout looks untidy. |
| Q-1, `centre` | Side margins | The part looks as if it slipped to one side. |
| Q-2 | Too close to the edge | The content looks cramped, or as if it was cut off. |
| Q-3 | Empty space | The box looks unfinished, as if something is missing. |
| Q-4 | Spacing rhythm | Without a steady rhythm, sections are harder to tell apart. |
| Q-5 | Crowded neighbours | Items seem to touch, so they are harder to read and to tap. |
| Q-6 | Text that does not fit | Words are cut or overlap, so people miss information. |
| Q-7 | Incomplete repeats | One item looks broken or unfinished next to the others. |
| Q-8 | Card paddings | Cards look inconsistent next to each other. |
| Q-9 | Small targets and text | People tap the wrong thing or have to zoom in to read. |
| Q-10 | Nested corner radii | The corner looks uneven, because the gap changes around the curve. |
| Q-11 | Merged surfaces | People cannot see where one card ends and the next card or area begins. |
| Q-12 | Text on the card's edge | The text looks cramped or cut off, so it is harder to read. |
| R-1 | Colour not linked | When the library colour changes, this layer keeps the old one. |
| R-2 | Text close to a library style | It is close to a library style but not equal, so texts look uneven. |
| R-3 | Copy of a component | When the component changes, this copy stays as it is. |
| R-4 | Could be a component | Each change has to be made in every copy by hand, so the copies drift apart. |
| R-5 | Detached by the agent | Later changes to the component do not reach it. |
| R-6 | Value has a token | When the token changes, this value stays behind. |
| H-1 | Component out of place | People and agents look in one place, miss it there, and build it again. |
| H-2 | Wrong folder or set | People look in the other folder and do not find it. |
| H-3 | Unclear name | People cannot find it by its name, so they build it again. |
| H-4 | Duplicate in the system | Some people use one and some the other, so the design drifts apart. |
| H-5 | Missing variants or states | People draw the missing state by hand, each time a little differently. |
| H-6 | Broken token | What uses this token can get a wrong value, or none. |
| H-7 | Not used in this file | Items that nobody uses make the right one harder to find. |
| H-8 | Low contrast between roles | Text in these colours is hard to read wherever the pair is used. |
| H-9 | Not documented | People have to guess when and how to use it. |
| H-10 | Broken in Penpot | Copies may no longer follow the component. |
| J:proximity | Related items apart | People connect items with the wrong neighbour. |
| J:structure | Unclear structure | People cannot see how the content is organised. |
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
| J:placeholder | Placeholder content | People see that the design is not ready, and miss the real message. |
| J:cut_off | Cut-off content | People miss what is cut, and it looks like a mistake. |
| J:uneven | One part less finished | The weakest part lowers the impression of the whole screen. |
| J:main_action | Unclear main action | People do not know what to do next. |
| J:stray | Something left behind | It looks like a mistake and draws attention for no reason. |
| J:stretched | Distorted picture | People and products look wrong, which reads as careless. |

## Appendix B. Causes and advice

Provisional until S-2. Each list also has `other`. The first column has each question and what it sees; the phrases used in the questions of FR-2.2 are in `src/assets/judgeQuestions.js`. "What" is the text on the card, and also the option's description for the model.

| Question | Cause | What | Try |
|---|---|---|---|
| `overlap`: content is hidden | `text_covered` | A text is covered by something on top of it | Move one of them, or bring the text to the front |
| | `parts_collide` | Two parts run into each other | Give them room, or put them in one layout |
| `unreadable`: important text is hard to read | `low_contrast` | The text and its background are too similar | Use a darker or lighter text colour |
| | `busy_background` | The text sits on a busy picture | Put a plain or dimmed area behind the text |
| `clash`: colours clash | `two_strong` | Two strong colours compete | Keep one strong colour and calm the other |
| | `odd_one` | One colour does not belong with the rest | Replace it with one from the palette |
| | `vibrating` | Coloured text or shapes flicker on a coloured background | Use a neutral colour for one of them |
| `broken`: the layout looks broken | `out_of_place` | Parts sit where they do not belong | Move them back to their group |
| | `overflow` | Content runs out of its box | Make the box fit the content |
| `structure`: the structure is unclear | `no_grid` | Parts do not share a grid | Line them up on common columns |
| | `no_groups` | It is not clear what belongs together | Group related parts and separate the groups |
| | `tight_gaps` | The gaps between parts are too small | Give each group more room |
| | `too_much_text` | There is too much text at once | Shorten it, or split it into sections |
| `engagement`: the design looks generic | `no_visual` | There is no image or graphic of interest | Add one strong visual that fits the content |
| | `flat_type` | All text looks alike | Make the main heading clearly larger or bolder |
| | `no_accent` | No colour draws attention | Use one accent colour for the main action |
| `colour`: the colours do not work together | `too_many_colours` | There are too many different colours | Keep one or two main colours and neutrals |
| | `wrong_mood` | The colours do not fit the mood | Choose a palette that fits the intended mood |
| | `flat_palette` | The colours are too alike to guide the eye | Add contrast between the levels |
| `craft`: the details look rough | `spacing_slips` | Spacing differs in small ways | Use the same paddings and gaps for the same parts |
| | `mixed_type` | Text styles are mixed | Use a few text styles throughout |
| | `mixed_shapes` | Corners, lines or icons differ in style | Use one corner radius, line width and icon set |
| | `no_shared_idea` | Parts look as if they come from different designs | Choose one style and apply it to every part |
| `proximity`: related elements do not sit together | `heading` | A heading sits as close to the section above as to its own | Move the heading closer to its section |
| | `caption` | A caption or label sits closer to the next item than to its own | Move it closer to its item, and add space before the next |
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
| `focal_point`: no element stands out | `texts` | Several texts are equally strong | Make one heading clearly larger or bolder |
| | `buttons` | Several buttons are equally strong | Keep one main button and calm the others |
| | `images` | Pictures compete with the main message | Make the pictures smaller or calmer |
| | `colours` | Strong colours are used in many places | Keep the strongest colour for one element |
| `uneven`: one part looks less finished than the rest | `loose_spacing` | Its spacing is rougher than elsewhere | Use the spacing of the other parts |
| | `other_style` | Its colours, corners or text styles differ from the rest | Apply the style of the rest |

### B.1 General advice (version 1.1)
Texts approved by the product owner on 2026-12-29 (D-17). Used while the cause is unclear. Each is true whatever the cause is.

| Question | Try |
|---|---|
| `overlap` | Move the parts apart until nothing is covered |
| `unreadable` | Give the important text more contrast, more size or a plainer background |
| `clash` | Use fewer strong colours next to each other |
| `broken` | Put each part back in its place and make its box fit |
| `structure` | Group related parts and line the groups up |
| `engagement` | Give the screen one strong element: a visual, a heading or an accent colour |
| `colour` | Use a palette that fits the mood, with clear contrast between its levels |
| `craft` | Use the same spacing, text styles and shapes throughout |
| `proximity` | Put related items closer together and unrelated ones further apart |
| `similarity` | Give elements with the same role the same look |
| `figure_ground` | Make the main elements stand out more from the background |
| `pragnanz` | Arrange the parts into one simple layout |
| `focal_point` | Make one element clearly stronger than the rest |
| `uneven` | Finish that part like the rest of the screen |

## Appendix C. The first request

Provisional until S-2. All explanations are drafts for the product owner to review. The second and third wordings are used only when J-4 asks again.

### C.1 Breakers

`overlap`, `unreadable` and `clash` keep their wordings of SRS-16. `broken` becomes "Does the layout look broken?" / "Does the layout look like something went wrong?" / "Does any part of the layout look as if it failed to display properly?".

| Question | Yes when | No when |
|---|---|---|
| `overlap` | Part of a text, picture or control is covered by something else, so it is hard to read or use. | Nothing covers anything, or things overlap on purpose and stay readable, such as text on a photo, a badge on a card or a dialog over dimmed content. |
| `unreadable` | A heading, label, button text or paragraph takes effort to read, because its colour is close to what lies behind it or the background is busy. | All important text is easy to read. Faint decoration, disabled controls and hint text in fields are fine. |
| `clash` | Colours next to each other look harsh or fight for attention, such as strong red text on strong blue. | The colours are calm, or bold in a way that looks planned, such as one strong accent colour. |
| `broken` | Parts lie on top of each other in a heap, sit far from where their group is, or spill outside their box, as if the layout failed. | Every part sits in a sensible place. Empty image boxes, filler text, a plain or unfinished area and a draft look are fine here. |

### C.2 Finding questions

| Question | Rule name, topic | Wordings | What | Try |
|---|---|---|---|---|
| `placeholder` | Placeholder content, finish | "Does the design show placeholder content, such as filler text or empty image boxes?" / "Is any text or picture in the design a stand-in for real content?" / "Does any part of the design still hold dummy text or a blank picture frame?" | Filler text or an empty image box is still there | Replace it with real content |
| `cut_off` | Cut-off content, readability | "Is any text or picture cut off by the edge of its box?" / "Is part of any text or picture clipped by the box that holds it?" / "Does any text or picture end abruptly because its box is too small for it?" | A text or picture is cut off by its box | Make the box larger or the content smaller |
| `uneven` | One part less finished, finish | "Does one part of the design look clearly less finished than the rest?" / "Is there one area that looks rougher than the rest of the design?" / "Does one section stand out as less polished than the others?" | One part looks less finished than the rest | From the cause (Appendix B) |
| `main_action` | Unclear main action, composition | "Which of these describes the actions on this screen?" / "How would you describe the things people can do on this screen?" (both asked, options in C.5) | "Several actions look equally important", or "The main action is hard to find" | Keep one main button and calm the others, or make the main action larger or stronger in colour |
| `stray` | Something left behind, finish | "Is there an element that looks left behind by accident, such as a stray shape or a duplicated item?" / "Does any shape or item look like a leftover from an earlier draft?" / "Does anything on the screen look as if it was placed there by mistake?" | Something looks left behind by accident | Delete it, or move it to where it belongs |
| `stretched` | Distorted picture, finish | "Does any picture look stretched or squashed?" / "Does any photo or image look distorted in width or height?" / "Do the things shown in any picture look unnaturally wide or narrow?" | A picture looks stretched or squashed | Restore its proportions and crop it instead |

| Question | Yes when | No when |
|---|---|---|
| `placeholder` | Lorem ipsum, text such as "Title here", grey boxes with a picture icon or empty frames stand where real content belongs. | All text and pictures say something specific. Hint text in form fields and loading states are fine. |
| `cut_off` | A word, a line or a picture stops in the middle at the edge of its box, so something is lost. | Everything is shown in full, a photo is cropped in a natural way, or a row of cards runs off the side to show that it scrolls. |
| `uneven` | One area has rougher spacing or plainer styling than the areas around it, as if work on it stopped early. | All areas show the same level of care, also when all are equally simple. |
| `stray` | A shape, line, text or copy sits somewhere without a purpose, such as a lone rectangle in a margin. | Every element has a role, including shapes that decorate the background in a planned way. |
| `stretched` | People, products, logos or round things look too wide or too narrow. | Pictures keep their natural proportions, or the design has no pictures. |

Proposed texts of version 1.1, for the product owner: the agent's Unsure line of `main_action` is "do several actions look equally important? (two readings agree, neither is sure)" or "is the main action hard to find? (two readings agree, neither is sure)"; the tag of a card is "Not confirmed by the latest review" (FR-6.6). For two readings of which one or both are below 0.5 (D-15), the diagnostic line of the chat ends "one below 0.50, not given" or "both below 0.50, not given"; the agent gets no line.

### C.3 Picture questions

| Question | Wording | Yes when | No when |
|---|---|---|---|
| `blank` | "Is the picture almost empty, with very little content to judge?" | The picture is one plain colour, or holds only a few tiny elements. | There is enough to judge, even if the design is minimal with wide empty space. |
| `wireframe` | "Is this a wireframe or low-detail sketch instead of a finished design?" | Grey boxes, outlines and simple labels stand for the content everywhere, without real colours or pictures. | The design uses real colours, type and pictures, even if a few parts are unfinished. |
| `screen_kind` | "What kind of screen is this?" (options in C.5) | | |

### C.4 Inventory questions

"Known from layers" says what the panel can tell from the file today:
- **yes**: reliably.
- **roughly**: a guess from size and content, mixed with other kinds.
- **possible**: the data is there, but nothing reads it for this yet.
- **no**: only the picture shows it.

**Page parts**

| Question | Wording | Yes when | No when | Known from layers |
|---|---|---|---|---|
| `has_screen` | "Does the picture show one complete screen or page?" | One page, app screen, ad or poster fills the picture. | It shows several screens side by side, a loose set of parts, or a fragment of a screen. | yes |
| `has_header` | "Is there a header bar at the top?" | A strip along the top holds things such as a logo, a title, a menu or an account icon. | The content starts right away, or the top holds only a large title or picture. | no |
| `has_navigation` | "Is there navigation to other pages or views?" | A menu, a bottom bar, breadcrumbs, a side menu or a menu icon that opens one lets people move elsewhere. | The only links belong to the content itself or sit in the footer. | no |
| `has_tabs` | "Are there tabs or a segmented switch?" | A row of short labels sits side by side, one of them marked as active. | The only rows of labels are a main menu or buttons. | no |
| `has_sidebar` | "Is there a side column next to the main content?" | A narrower column at the left or right holds a menu, filters or extra information. | The main content takes the full width, or the columns are equal parts of it. | no |
| `has_hero` | "Does the screen open with a large area that presents its main message?" | A large opening area has a big heading, a picture or both. | The screen opens with ordinary content, such as a form, a list or a small title. | no |
| `has_areas` | "Is the content divided into separate areas?" | Large areas are set apart from each other by background, lines or wide space. | Everything reads as one single area. | roughly |
| `has_footer` | "Is there a footer?" | A closing strip at the bottom holds links, contact details or legal text. | The screen ends with ordinary content or with a bottom navigation bar. | no |

**Containers**

| Question | Wording | Yes when | No when | Known from layers |
|---|---|---|---|---|
| `has_card` | "Is there a card?" | A box with its own background, border or shadow holds a few things that belong together, such as a picture, a title and a text. | Things lie directly on the page, or the only boxes are buttons, fields and whole page areas. | roughly |
| `has_list` | "Is there a list or grid of similar items?" | Items of the same build repeat below or beside each other, such as products, messages or search results. | Every part of the screen is one of a kind. Repeating menu entries, tabs and form fields are fine here. | possible |
| `has_table` | "Is there a table?" | Values line up in rows and columns, usually with column titles. | Cards or pictures are only arranged in a grid. | no |
| `has_dialog` | "Is there a dialog or pop-up on top of the screen?" | A window, sheet or menu lies over the content, often with dimmed content behind it. | Everything belongs to the same level of the page. | no |

**Actions**

| Question | Wording | Yes when | No when | Known from layers |
|---|---|---|---|---|
| `has_button` | "Is there a button?" | A filled or outlined box or pill with a short action label, such as "Save" or "Next", looks made to be pressed. | The only things to press are text links and bare icons, or the only boxes are fields, cards and small status labels. | roughly |
| `has_cta` | "Is there a call to action?" | A button or prominent link asks for the main thing this screen wants people to do, such as "Buy now", "Sign up", "Send" or "Save". | Every button or link is a minor one, such as close, back, filter or menu. | no |
| `has_link` | "Is there a text link?" | Text without a box around it looks made to be pressed, because of its colour, an underline or an arrow. | Everything to press has a box around it or is a bare icon. | no |
| `has_icon_button` | "Is there an icon that works as a button?" | An icon without a label looks made to be pressed, such as a close, menu or heart icon. | Every icon sits next to a label or only decorates, or there are no icons. | no |

**Inputs**

| Question | Wording | Yes when | No when | Known from layers |
|---|---|---|---|---|
| `has_field` | "Is there a form field to type in?" | A box is there to type in, empty or with greyed hint text, usually with a label above or inside it. | The only boxes are buttons, cards and tags. | no |
| `has_search` | "Is there a search box?" | A field has a magnifier icon or a text such as "Search". | The only fields ask for other things, or there is no field. | no |
| `has_selector` | "Is there a control to choose or switch something?" | A checkbox, radio button, switch, slider, date picker or drop-down list is there. | People can only press buttons or type. | no |

**Content**

| Question | Wording | Yes when | No when | Known from layers |
|---|---|---|---|---|
| `has_heading` | "Is there a heading?" | A text stands out by size or weight and names what follows. | All text has about the same size and weight. | possible |
| `has_text` | "Is there a paragraph of text?" | Whole sentences are there to be read. | There are only labels, headings and single words. | possible |
| `has_picture` | "Is there a photo or an illustration?" | A photo, drawing or product picture is part of the content or the background. | There are only icons, logos, charts and plain shapes. | yes, image layers only |
| `has_text_on_picture` | "Is text placed on top of a photo or illustration?" | A heading, label or paragraph lies over a picture. | All text sits on plain backgrounds. | possible |
| `has_icon` | "Is there an icon?" | A small simple symbol stands for a thing or an action. | The only graphics are photos, large drawings, logos and plain shapes. | yes |
| `has_logo` | "Is there a logo?" | A brand mark or a brand name in its own lettering is there, usually near the top. | No brand is shown, or its name is ordinary text. | no |
| `has_chart` | "Is there a chart?" | Bars, lines, a ring or a similar drawing shows data. | Figures are only written as text or in a table. | no |
| `has_stat` | "Is there a large key figure?" | A figure is set much larger than its label, such as "1,284" above "orders". | All figures have the size of ordinary text, or there are no figures. | possible |
| `has_price` | "Is a price shown?" | An amount of money with a currency stands next to something people can buy. | Figures are dates, ratings, quantities or business results, or there are no figures. | possible |
| `has_avatar` | "Is there a picture of a user?" | A small, usually round portrait or a circle with initials stands for a person or an account. | People appear only in large photos, or there are no people. | no |
| `has_media` | "Is there a video or audio player?" | A picture has a play button, or playback controls are shown. | All pictures are still photos and drawings. | no |
| `has_map` | "Is there a map?" | An area shows streets, land or location pins. | Places are named in text only. | no |

**Trust and response**

| Question | Wording | Yes when | No when | Known from layers |
|---|---|---|---|---|
| `has_social_proof` | "Is there a rating, review or customer quote?" | Stars, a score, a quote with a name or a row of customer logos is there. | All content comes from the brand itself. | no |
| `has_contact` | "Is there a web address, phone number or QR code?" | A web address, phone number, QR code or social media name is printed on the design. | People can respond only through buttons and links. | no |
| `has_event_details` | "Is the date, time or place of an event shown?" | A date, an hour or an address tells when or where something happens. | Dates appear only as data, such as in a table, or there are no dates. | no |

**Feedback**

| Question | Wording | Yes when | No when | Known from layers |
|---|---|---|---|---|
| `has_badge` | "Is there a badge or status label?" | A tiny label, smaller than a button, sits on or next to another element and states a status, category or figure, such as "New". | The only small boxes carry an action label, such as "Add" or "Filter". | no |
| `has_notice` | "Is there an alert or notice banner?" | A bar or box tells about an error, a success, a warning or news. | All text is ordinary content, including chat messages. | no |
| `has_progress` | "Is there a sign of progress or loading?" | A progress bar, a row of numbered steps or a spinner is there. | The screen shows a single step. Grey boxes that stand for missing pictures or text are fine here. | no |

**Presentation**

| Question | Wording | Yes when | No when | Known from layers |
|---|---|---|---|---|
| `has_device_frame` | "Is the design shown inside a phone or browser frame?" | A phone outline or a browser bar surrounds the design. | The design fills the picture by itself. | no |
| `has_decoration` | "Are there decorative shapes?" | Loose blobs, circles, waves or patterns lie behind or beside the content, only for looks. | Every shape is a card, a button, a picture, a line between parts or a plain coloured area. | no |

### C.5 Options

| Question | Option | Text |
|---|---|---|
| `main_action` | `one_clear` | One action clearly stands out by size, colour or position |
|  | `several_compete` | Two or more actions look equally strong, so it is unclear which one comes first |
|  | `hard_to_find` | There is a main action, but it looks like ordinary text, is very small or sits far from the content |
|  | `many_by_design` | A working screen with several everyday actions and no single main one, such as a dashboard, a list, settings or an editor |
|  | `none_needed` | The screen is only to read or look at, such as an article, a gallery or a poster |
|  | `other` | None of these describes it |
| `screen_kind` | `landing` | A page that presents a product, service or offer and wants to convince |
|  | `listing` | A list, feed, shop grid or search result with similar items |
|  | `form` | A screen whose main part is to fill in or set, such as sign-in, checkout or settings |
|  | `dashboard` | An overview with figures, charts or status for regular work |
|  | `detail` | One product, person or article shown in full |
|  | `message` | Mostly one message, such as an empty, error, success or welcome state |
|  | `promo` | An ad, poster, banner or social media post: one message to take in at a glance |
|  | `tool` | A working screen around one large canvas, map, player, calendar or conversation |
|  | `collection` | Several screens side by side, or a sheet of loose components |
|  | `other` | None of these describes it |
