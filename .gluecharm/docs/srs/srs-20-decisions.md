# SRS-20 open decisions: proposals

**Date:** 2026-12-20
**Status:** All decisions answered (2026-12-20); applied in [SRS-20 v0.2](srs-20.md)
**As built (2026-12-21):** [SRS-20 v0.3](srs-20.md) records how P1, P2, P5 and P6 applied these decisions. One reading differs from the text below: no judge runs while the agent draws, so channel A gives lint findings only. For an Opinion rule and a confirmed Warning, Send to agent only keeps the rule on, and their findings reach the agent on request (`beauty-judge`) or at the end of the turn (SRS-20 FR-5.1, D-6). D-1's "existing user" means a stored provider or key (SRS-20 FR-11.2). The open question OQ-1 is in SRS-20 §8.3.
**For:** [SRS-20 v0.1](srs-20.md), §8 (D-1 to D-18)
**Method:** each decision was checked against the code on branch `docs/srs-20-guardrails-redesign`, the related SRSs (4, 7, 11, 14, 15, 16, 17) and, where it helped, outside sources. The decision-model prices of S-0 were checked again today against OpenRouter and OpenAI.

Words used below:
- **Finding**: something a rule reported.
- **Channel A**: findings given to the agent while it draws (`check-layout`).
- **End of turn**: the extra message sent when the agent finishes (SRS-15 calls it the review).
- **On request**: what the agent gets when it calls `beauty-check` or `beauty-judge` itself.
- **Reported level**: a level (Issue, Warning, Hint) that a rule can actually produce.

## Summary

| ID | Question | Recommendation | Changes the SRS's recommendation? | Confidence | Needs the owner? |
|---|---|---|---|---|---|
| D-1 | Opinion rules on for new installs? | **Decided 2026-12-20: On by default**, with no S-1/S-2 gate; the product owner validates the judge by hand. (Proposal was Off until S-2.) | — | — | Answered |
| D-2 | Lint Issue level | None in SRS-20. Also drop the empty "Issues" section of the list and the word "issues" from the intro copy | No (adds two copy fixes) | High | Answered (recommendation accepted by the product owner, 2026-12-20) |
| D-3 | Levels a rule does not report | **Decided 2026-12-20: hidden**, as proposed. Only the levels a rule reports are shown | — | — | Answered |
| D-4 | Per-rule switches for Opinion rules | Ask only the questions of rules that are on | No | High | Answered (recommendation accepted by the product owner, 2026-12-20) |
| D-5 | A lint hint the judge confirms | Route it as a Warning of its rule. Hint-only rules with a judge check then report Warning (see D-19) | No (adds D-19) | Medium | Answered (recommendation accepted by the product owner, 2026-12-20) |
| D-6 | Does `beauty-check` follow the per-level Send switch? | **Decided 2026-12-20: no.** On request the agent gets everything, hints included, and decides itself (SRS-15 D-14 stands) | — | — | Answered |
| D-7 | End of turn and findings already given | Send them again if still open, tagged | No | Medium | Answered (recommendation accepted by the product owner, 2026-12-20) |
| D-8 | Pictures with findings | One picture per block, at most 4 per message, but keep 1 for End of turn, and none for a block with no findings | No (refines the cap) | Medium | Answered (recommendation accepted by the product owner, 2026-12-20) |
| D-9 | Activity log and Copy report | **Decided 2026-12-20:** removed from the tab, not moved; activity gets its own new SRS | — | — | Answered |
| D-10 | OpenAI decision model id | `gpt-6-luna` (checked again today). Show it as static text, not a one-option menu | No (adds a UI note) | High | Answered (recommendation accepted by the product owner, 2026-12-20) |
| D-11 | Public ids and slugs of Opinion rules | Keep `J:<question>` and `j-…` slugs. The page shows the name, not the raw `J:` id | No (adds a display note) | High | Answered (recommendation accepted by the product owner, 2026-12-20) |
| D-12 | Topics | **Decided 2026-12-20:** six topics; Layout split into Spacing and Composition (8 rules each) | — | — | Answered |
| D-13 | "Proposed" levels on the website | Not published. Show only reported levels, plus one line "This rule reports warnings only" | Slightly (matches D-3) | High | Answered (recommendation accepted by the product owner, 2026-12-20) |
| D-14 | Website content source | Committed JSON export plus hand-written prose. Add a sibling-repo check like the manifest check | No (adds a check) | High | Answered (recommendation accepted by the product owner, 2026-12-20) |
| D-15 | Old settings key | **Decided 2026-12-20:** delete it 30 days after going live (owner: "even too much, but fine") | — | — | Answered |
| D-16 | Chat picker with one level on | Show the level as plain text, not a disabled menu | Yes | Medium | Answered (recommendation accepted by the product owner, 2026-12-20) |
| D-17 | Price in the Opinion card | "Less than 1 cent per screen". Prices checked again today | No | High | Answered (recommendation accepted by the product owner, 2026-12-20) |
| D-18 | "Not running: needs a key" | Keep both status lines | No | High | Answered (recommendation accepted by the product owner, 2026-12-20) |
| **D-19 (new)** | Warning level on hint-only lint rules that the judge can confirm (B-5, B-7, B-8, B-10) | They report Warning "when an opinion confirms it". Send is on and Show me is locked | New | Medium | Answered (recommendation accepted by the product owner, 2026-12-20) |
| **D-20 (new)** | When the rule pages and the plugin go live | **Decided 2026-12-20:** as proposed. Pages in batches by topic after owner review; ⓘ links to the index until a rule's page is up | — | — | Answered |

**Decisions that depend on each other**
- **Routing: D-5, D-6, D-7, D-19.** All four use one meaning: *a switch decides whether the agent gets a finding automatically; on request the agent gets everything from the rules in use*. The confirmed-hint Warning of D-5 needs D-19, so that the switch it uses exists.
- **Levels shown: D-2, D-3, D-13, D-19.** If unreported levels are hidden (D-3), the website does the same (D-13), lint never shows Issue (D-2), and D-19 decides which rules show a Warning.
- **Models: D-10 and D-16.** Both are "a menu with one choice". Treat them the same way: static text.
- **Cost and default: D-1 and D-17.** Cost is not what blocks D-1 (D-17 shows it is tiny). Quality is (SRS-16 S-2).
- **Release: D-15 and D-20.** Both depend on how the plugin is deployed: always the latest build on Vercel, with no version numbers.

**Errors in SRS-20 found while checking (not decisions, but fix them in v0.2)**
- FR-1.5 says "the **three** Opinion checks" that the cascade asks about lint findings. There are **six**: B-5, B-6, B-7, B-8, B-9 and B-10 (`src/assets/judgeQuestions.js:145-195`; `RULES_WITH_QUESTION`, `src/utils/judgeCombine.js:148`). §2.1 already says six.
- FR-9.8 says the panel shows the slug "`…-luna-decisions`". On OpenAI the slug is `gpt-6-luna` (FR-9.6). FR-11.4's one-time note says "GPT-6 Luna Decisions through OpenAI", which uses the name FR-9.8 forbids. Suggested note: "Opinion rules now use gpt-6-luna (Decisions API) through OpenAI. TypeSafe Jev needs OpenRouter as your provider."
- FR-2.1 says guardrails "send it issues to fix" and "It fixes each issue". Issue is now a level name, and lint never reports it (D-2). Use "findings" in both lines.

---

## D-1: Is the Opinion type on for a new install?

> **Decided by the product owner, 2026-12-20:** On by default for new installs. SRS-20 does not wait for S-1 or S-2; the owner validates the judge by hand. The proposal below is kept for the record.

**Question.** When someone installs the plugin, should Opinion rules run without being turned on? It matters because Opinion rules send a picture of each screen to a decision model, which costs a little money on the user's key, and the model can be wrong. Wrong advice leads the agent to "fix" good designs.

**Research.**
- SRS-16 (merged) ships the judge **off** (`judge: false`, `src/stores/settingsStore.js:451`). Its D-3a says: "Off until S-2 passes, then decide. It spends the user's money and sends pictures to a provider" (`srs-16.md:433`).
- SRS-16 S-2 is the quality test: about 40 screens labelled by you and a second designer, each question kept only if it agrees with people (`srs-16.md:464-468`). Its R-1: "General models pick the better of two screens about as often as a coin" (`srs-16.md:409`). S-2 has not run.
- SRS-20's D-1 makes only S-1 (does the API work, what does a picture cost) a release blocker. It does not mention S-2.
- Cost is small (D-17: under 1 cent per screen). Privacy does not change with Luna: the picture goes to the primary provider, which already gets the conversation (NFR-5).
- With End of turn off by default, Opinion rules run only when the agent calls `beauty-judge`. Its description tells the agent to call it "once, after check-layout passes" (`src/assets/tools/judgeTools.js:69`). So "on" means about one run per drawing message.
- Existing users: the migration keeps the old choice (FR-11.2: Opinion on = `suggest and judge`). Since `judge` defaults off, most stay off.

**Options.**
1. **On by default once S-1 passes** (the SRS). Every new user gets opinions from the first drawing. Risk: questions nobody has tested on real screens reach the agent. SRS-16 D-3a is overruled without the evidence it asked for.
2. **On by default once S-1 and S-2 pass. Until then, Off for new installs.** Same code. The default is one value in `RULE_TYPES` (FR-1.3), so changing it later is a one-line release. The Opinion card and the Rules table still show the rules, so users can find and turn them on.
3. **Off by default for good.** Safest. Few users would ever see opinions, and the log (FR-8) would have little data to tune them.

**Recommendation.** Option 2. It is what you drew, delayed until there is evidence that the questions help. The change is in the gate, not in the design. **This changes the SRS's recommendation**: it adds S-2 as a gate.

**SRS-20 changes.** FR-2.6 (Opinion default: "Off until SRS-16 S-1 and S-2 pass; then On"); R-1 mitigation; §8.1 lists SRS-16 S-2 as a prerequisite; AC-18 adds "SRS-16 S-2 passed, or the Opinion default is Off". No change to the Quint model (it samples both values).

**Only you can answer.** Can SRS-20 ship before S-2 has run, with Opinion off for new installs? Or should SRS-20 wait for S-2?

**Sources.** `srs-16.md:6, 409, 433, 464-468`; `src/stores/settingsStore.js:444-456`; `src/assets/tools/judgeTools.js:69`.

---

## D-2: Lint Issue level

**Question.** Should some lint findings be called Issue ("broken, fix it") in this SRS? It matters because Issue is the strongest word in the table. If no lint rule uses it, users never see a lint Issue.

**Research.**
- No lint rule produces anything but `warning` or `hint` (`src/utils/beautyRulesInfo.js:9-55`). Making a lint Issue means new detection code, for example splitting Q-6 "texts drawn over each other" from "text sticks out", or B-4 contrast under 3:1. That is out of scope (§3.2).
- Comparable tools fix the severity per rule, or let the user pick one severity per rule. ESLint (`off`/`warn`/`error`), Stylelint (`severity`), axe-core (`impact` fixed per rule) and SonarQube (severity fixed per rule) all work that way. None makes a rule report a severity it cannot detect.
- Effect on the list under the message box: FR-5.2 adds an "Issues" section. Only lint findings are shown (Opinion Show me is locked off), so in SRS-20 that section is always empty.
- Copy: FR-2.1 uses "issues" as an everyday word ("send it issues to fix"), which now clashes with the level name.

**Options.**
1. **No lint Issue in SRS-20** (the SRS). A later SRS adds them with tests.
2. **Map a few findings to Issue now** (Q-6 overlap, B-4 under 3:1). This needs new checks and new finding keys, and touches SRS-15 and SRS-17 tests.

**Recommendation.** Option 1, as the SRS says. Also: (a) FR-5.2 shows the "Issues" section only when it has something (it never will in SRS-20); (b) FR-2.1 says "findings" instead of "issues". **No change to the SRS's recommendation.**

**SRS-20 changes.** FR-2.1 copy; FR-5.2 ("a section is shown only when it has findings").

**Only you can answer.** Nothing for now. Which rules get an Issue level is for the later SRS.

**Sources.** `beautyRulesInfo.js:9-55`; ESLint "Configure Rules" (rule severity `off`/`warn`/`error`); Stylelint `severity` option; axe-core rule `impact`.

---

## D-3: Levels a rule does not report

> **Decided by the product owner, 2026-12-20:** hide them. Each rule shows only the levels it reports; if a rule has no level of a kind, that level does not appear. Grading every rule into three levels is possible (thresholds on `excess`, confidence bands for opinions) but is left to a later SRS.

**Question.** When a rule is expanded, should it show all three levels (Issue, Warning, Hint) with the unused ones locked, or only the levels it really produces? It matters for how long and how readable the table is.

**Research.**
- Count from Appendix A. Lint: 18 rules report one level, 4 report two (B-6, B-9, Q-1, Q-9), which makes 26 reported levels. Opinion: each of the 13 rules reports two, which makes 26. That is **52 reported levels out of 105** child rows. With the SRS's option, **53 child rows (half) would be locked rows saying "Not reported by this rule"**.
- With one reported level, the rule's tri-state control (FR-3.4) can only be on or off. The expand arrow then opens two locked rows and one row that repeats the rule row.
- Linters show one severity per rule (see D-2). Design QA plugins in Figma (for example Design Lint) list only what applies. None of them show settings that can never take effect.
- The SRS's reason for showing them is honesty and a uniform look. Honesty is better served by saying what the rule reports than by showing switches that do nothing. R-3 itself calls locked switches a risk ("mislead the user").
- The product decision says levels are per-rule child levels. It does not say every rule must show all three.

**Options.**
1. **Show all three, locked when unreported** (the SRS). It looks uniform, but half the rows are dead and there are many more focus stops at 320 px (FR-3.9).
2. **Show only reported levels.** A rule with one level has no expand arrow: its row switches are that level's switches, with a small level tag ("Warning") next to the name. A rule with two levels expands to those two. Stored values for unreported levels are still kept and decoded (FR-4.4, NFR-8), so a later version can add a level.
3. **Always show three rows, but grey out unreported levels without switches.** A middle way that keeps the length without the controls.

**Recommendation.** Option 2. The table gets half as long, nothing on screen is inert, and it matches the website (D-13). **This changes the SRS's recommendation.** Code impact is small: the registry already has `reports`. The Quint invariant `inv_unreportedInert` stays true (unreported switches still never change). The mock's board needs a redraw for single-level rules.

**SRS-20 changes.** FR-3.4 (a rule with one reported level has a plain switch per column, `role="switch"`, not a tri-state control); FR-3.7 (child rows only for reported levels; no arrow for one level; a level tag in the Rule cell); FR-4.4 (unreported levels are not shown, values kept); R-3 (resolved); AC-3; mock M-5 resolution; §10.2 (layout, not modelled).

**Only you can answer.** Does the mock's uniform three-row look matter more to you than a shorter table?

**Sources.** Appendix A of SRS-20; `beautyRulesInfo.js:9-55`; ESLint and Stylelint rule severity docs.

---

## D-4: Per-rule switches for Opinion rules and the fixed question set

**Question.** If a user turns off one Opinion rule, should the decision model still be asked that question? It matters for cost and for a subtle failure: a "breaker" (a yes ends the run) that the user turned off could still stop the run.

**Research.**
- J-1 asks all breakers in one request; a yes to any one ends the run (`src/utils/judgeCascade.js:330-343`). J-2 asks the main questions and their twins in one request (`:345-364`).
- The cache key includes the sorted question names (`judgeCascade.js:147-148, 237-238`), so a smaller request is cached on its own.
- The request budget (8 per run) counts requests, not questions (SRS-16 FR-3.6, `specs/lean/srs16/Budget.lean`). Asking fewer questions never adds a request.
- One risk: SRS-16 S-2 will calibrate thresholds on the full question set. If a decision model's answer depends on which other questions are in the same request, a subset could answer a little differently. No source says that it does. S-2 can check it cheaply by running one subset.

**Options.**
1. **Ask only the questions of rules that run** (the SRS). A turned-off breaker can never end a run. You pay less.
2. **Always ask everything and filter what is given.** Simpler code. A turned-off breaker still ends runs and hides the pairs; every question is paid for.

**Recommendation.** Option 1, as the SRS says. Add one line to SRS-16 S-2: "also run one subset request and compare with the full set". **No change.**

**SRS-20 changes.** None beyond FR-6.3 as written. §8.1: a note for SRS-16 S-2.

**Sources.** `judgeCascade.js:147-148, 237-238, 330-364`; SRS-16 FR-3.6.

---

## D-5: A lint hint that the judge confirms

**Question.** When a lint rule gives a Hint and the decision model agrees it is a real problem, what level does the agent get it at? It matters because Hints are not sent to the agent by default, so the answer decides whether these confirmed problems reach the agent.

**Research.**
- Today a confirmed hint passes the "Include hints" test through a `promoted` set (`src/utils/judgeBlock.js:197-200`; `toAgent`, `src/utils/judgeCombine.js:165-173`: a hint goes to the agent when it is `confirmed`, whatever the hints switch says). It still needs the master switch and the rule's Suggest switch.
- J-3 checks exist for six lint rules: B-5, B-6, B-7, B-8, B-9 and B-10. Of these, **B-5, B-7, B-8 and B-10 report only Hint**, and B-6 and B-9 report Warning and Hint (`beautyRulesInfo.js`).
- So under the SRS's rule, B-5, B-7, B-8 and B-10 would send a Warning, a level they do not "report". Under FR-4.4 that Warning switch is locked, with an undefined default (Appendix A lists none). This is a gap in the SRS, raised as **D-19**.

**Options.**
1. **Route it as a Warning of its rule** (the SRS). The switch means what it says: the problem is now measured *and* seen, so it is worth fixing. It keeps today's behaviour (confirmed hints reach the agent with hints off). It needs D-19.
2. **Keep it a Hint, routed by the Hint switch, tagged "Confirmed".** No new level. But Hint Send is off by default, so confirmed problems stop reaching the agent. That is a behaviour change for everyone with the judge on, and it breaks NFR-2.
3. **Keep it a Hint but let it bypass the Hint switch** (today's `promoted`). This contradicts "the switch means what it says", and the Quint routing "iff" would not hold.

**Recommendation.** Option 1, with D-19. **No change to the SRS's recommendation**, but it is incomplete without D-19.

**SRS-20 changes.** FR-5.6 (cite D-19); FR-4.2 (lint rules with a J-3 check report Warning through the judge); Appendix A rows B-5, B-7, B-8 and B-10; AC-6.

**Sources.** `judgeBlock.js:197-202`; `judgeCombine.js:148, 165-173`; `judgeQuestions.js:145-195`.

---

## D-6: Does `beauty-check` (on request) follow the per-level Send switch?

> **Decided by the product owner, 2026-12-20:** no. When the agent asks for a check, send it everything, hints included, and let the model decide what to do. SRS-15 D-14 stands.

**Question.** When the agent itself asks "what's wrong with this design?", should it get only the levels whose Send switch is on, or everything from the rules in use? It matters because Hint Send is off by default, so under the SRS the agent would stop seeing any hints, even when the user asks it to polish a design.

**Research.**
- **You decided this yesterday.** SRS-15 D-14, "updated by the user on 2026-12-19": `beauty-check` returns every finding, warnings and hints, and "'Include hints' does not" apply (`srs-15.md:6, 11`; FR-21.11; code `allFindingsForCheck`, `src/utils/beautySuggestions.js:95-133`, which has no hint filter).
- SRS-20 D-6 would reverse that decision one day later. Its reason is that the Quint routing property is an "iff". But the Quint property that matters (`inv_drawRouting`) is about channel A. The on-request channel can have its own "iff" ("listed iff the type is on and the rule is in use").
- The Send to agent header text in FR-3.3 says "While the agent draws, and when it asks for a check". That text would have to change under Option 2.
- In linters, "off" means a rule does not run at all; severity does not hide output on demand. The nearest match is "the rule is in use, so its findings are listed".

**Options.**
1. **Follow the per-level switch** (the SRS). Strict and simple to explain. The agent loses hints on request by default, against your D-14.
2. **On request, list every reported level of a rule that is in use** (any live switch on, FR-6.2), with the level shown on each line. The Send switch then means "sent automatically while drawing". Matches D-14.
3. **On request, list everything, even rules that are off.** Too much. The user turned those off on purpose.

**Recommendation.** Option 2. It keeps your 2026-12-19 decision and keeps hints available when the agent is asked to review. **This changes the SRS's recommendation.** Code: `allFindingsForCheck` uses "type on and rule in use" instead of the master and Suggest switches, and `collectJudgements` channel A works the same way for opinions. R-6 goes away. FR-11.3's second intended change goes away too, so the upgrade changes less.

**SRS-20 changes.** FR-5.1 (channel C: the rule is in use, not the per-level Send); FR-3.3 Send to agent text: "While the agent draws. When it asks for a check, it gets every level of the rules in use"; FR-10.4 note ("Not listed, rules turned off: …"); FR-11.3; R-6; AC-5; §12 SRS-15 row; §10.1 (add an invariant for channel C, or list it under §10.2 with a unit test).

**Only you can answer.** Please confirm that D-14 of SRS-15 still stands.

**Sources.** `srs-15.md:6, 11, 327, 420`; `beautySuggestions.js:95-133`; `judgeBlock.js:205-213`.

---

## D-7: End of turn and findings already given during the turn

**Question.** If the agent got a finding while drawing and neither fixed nor dismissed it, should the End of turn message send it again? It matters because the user turned on "End of turn" to get a final check. A final check that leaves out ignored findings is incomplete. Sending it again costs one more agent reply.

**Research.**
- Today `G_NO_RESEND` drops what channel A gave and adds the line "N suggestions given earlier in this turn are still open" (`src/stores/beautyReview.js:186-189, 141`). If only old findings are open, no review happens.
- The agent's standing rule is "fix it, or dismiss it with a reason" (`beautySuggestions.js` HEADER). A finding still open at the end is one the agent ignored.
- The SRS's own column text says "Sent again when the agent finishes, if still open" (FR-3.3), so resending is what the switch promises.
- End of turn is off by default (Appendix A), and there is at most one extra reply per message (FR-5.4).

**Options.**
1. **Resend open ones, tagged "(given earlier, still open)"** (the SRS). The switch does what its label says.
2. **Keep no-resend, with a count line** (today). Cheaper, but the label "Sent again" would be wrong, and an ignored finding can end a turn silently.
3. **Resend, but start the extra turn only if at least one finding is new.** Fewer extra turns. Hard to explain in one line.

**Recommendation.** Option 1, as the SRS says. **No change.** Keep the tagged lines short (no picture of their own beyond D-8's one sheet).

**SRS-20 changes.** None beyond FR-5.3 as written; §12 (SRS-15 Quint `G_NO_RESEND`) as written.

**Sources.** `beautyReview.js:137-201`; SRS-15 FR-21.4.

---

## D-8: Pictures: per finding or per block, and the cap

**Question.** How many pictures go to the agent with guardrail findings? It matters for cost on the chat model and for whether the End of turn message still gets a picture.

**Research.**
- Today the review picture is one `look-at` sheet of up to 6 shapes with the findings overlay (`beautyReview.js:149, 301-305`), counted in `lookAts: 8` (`src/stores/turnBudget.js:7-12`).
- One image costs about 1,000 to 2,000 input tokens on the chat model (SRS-15 NFR-7). The SRS's cap of 4 means at most about 8,000 tokens per message.
- The drawer calls `check-layout` after each board (R-4). With a shared cap of 4, a 4-board page uses all 4 pictures during drawing, and **the End of turn message goes without a picture**, which is the one the user chose to pay for.
- A block with no findings has nothing to picture.

**Options.**
1. **One per block, 4 per message, shared** (the SRS).
2. **One per block; 3 for drawing and on request, 1 kept for End of turn**, and no picture for a block with no findings. Same maximum cost.
3. **One per finding.** Far more tokens; no gain, since one sheet shows 6 parts.

**Recommendation.** Option 2. It costs the same as the SRS's cap and gives the End of turn message its picture. **A refinement, not a change** in direction.

**SRS-20 changes.** FR-7.3 ("`guardrailPictures: 4`, of which 1 is kept for the End of turn message"); FR-7.2 ("no picture when the block lists no finding"); AC-8.

**Sources.** `beautyReview.js:149, 301-305`; `turnBudget.js:7-12`; SRS-15 NFR-7.

---

## D-9: The Activity log

> **Decided by the product owner, 2026-12-20:** take it out. No Activity section and no Copy report in SRS-20, not even in the debug panel. The owner will write a new spec for activity, because the current one does not serve.

**Question.** The tab loses its log table (you decided: no Activity in the tab). Where do the counts go, and how does anyone read them? It matters because SRS-15 FR-8.4 sets the defaults from these counts ("over 30% false positives after 50 findings").

**Research.**
- The log is local only, "never sent anywhere" (SRS-15 FR-8.1). The table and Copy report live in `BeautyLogTable.jsx`.
- There is an E2E panel, but it is mounted only in `MODE === 'e2e'` builds (`src/main.jsx:31-37`, `src/e2e/E2EPanel.jsx`). Production users never see it.
- So under the SRS, only you and the team, testing with a dev build, can copy a report. Users of the hosted plugin cannot send you one.

**Options.**
1. **Keep counting; Copy report and Reset move to the E2E panel** (the SRS). Tuning data comes only from your own test sessions.
2. **Keep counting; add a way for production users to copy the report outside the tab**, for example a "Copy guardrails report" item in a future help menu, or a chat command. More UI, decided in a later SRS.
3. **Stop counting.** Loses SRS-15 FR-8 and SRS-16 FR-12 tuning.

**Recommendation.** Option 1 now. Revisit Option 2 only if you want tuning data from other people. **No change.**

**SRS-20 changes.** D-9 text: name the E2E panel (`src/e2e/E2EPanel.jsx`) and say that Reset moves with it; §12 SRS-15 FR-8.2.

**Only you can answer.** Is tuning from your own sessions enough, or do you want reports from users?

**Sources.** `src/main.jsx:31-37`; `src/components/SettingsPanel/Guardrails/BeautyLogTable.jsx`; `srs-15.md:233-237`.

---

## D-10: The OpenAI decision model id

**Question.** Which id does the Decisions row show and send on OpenAI? It matters because the mock shows an id that does not exist on OpenAI.

**Research (checked again today).**
- OpenAI Decisions guide: "Send requests to POST /v1/decisions using gpt-6-luna, the only currently supported model."
- OpenRouter: `openai/gpt-6-luna-decisions` exists (name "OpenAI: GPT-6 Luna Decisions", modality `text+image->decisions`). It is OpenRouter's name for the same model.
- The code already uses `gpt-6-luna` on OpenAI (`src/assets/judgeQuestions.js:29-32`).
- The same id is also a text model id (`OLD_DEFAULTS`). The label "(Decisions API)" tells them apart (FR-9.6).
- UI note: FR-9.3 uses a native `select` with **one option** on OpenAI. A menu with one choice looks broken or disabled. See D-16 for the same problem.

**Options.**
1. **`gpt-6-luna`, one-option select** (the SRS).
2. **`gpt-6-luna`, shown as static text** ("OpenAI: gpt-6-luna (Decisions API)"). Nothing to open, nothing to misread.

**Recommendation.** `gpt-6-luna`, confirmed. Show it as static text (Option 2). **The id does not change; the control does.**

**SRS-20 changes.** FR-9.3 (OpenAI: static text, not a select); FR-9.8 and FR-11.4 copy errors (see the errors list at the top); AC-10.

**Sources.** developers.openai.com/api/docs/guides/decisions ("Pricing and availability"); `GET https://openrouter.ai/api/v1/models/openai/gpt-6-luna-decisions/endpoints` (fetched 2026-12-20); `judgeQuestions.js:29-32`.

---

## D-11: Public ids and slugs of Opinion rules

**Question.** Opinion rules are stored as `J:focal_point`. Should they get new public ids such as O-1 to O-13? It matters for URLs and for what the website shows.

**Research.**
- `J:<question>` is in stored judgement logs, dismissals and `recordGiven` (`src/utils/judgeBlock.js:29`; SRS-16 FR-9.5). Renaming means a migration of stored data.
- Rule ids are not shown to the agent: its lines use rule names (`beautySuggestions.js:154-158`; `judgeBlock.js:275-279`).
- Public linters use stable, readable ids (ESLint `no-unused-vars`, axe `color-contrast`). The SRS's slugs `j-focal-point` are readable; `b-3` is not, but it is stable.
- "J" (from "judge") means nothing to a site visitor.

**Options.**
1. **Keep `J:<question>`; slugs by FR-12.2** (the SRS).
2. **New ids O-1 to O-13** with a mapping table. Consistent with B-/Q- ids, but needs a stored-data migration and loses the readable slug.

**Recommendation.** Option 1. Add one display rule: on the rule page and in the ⓘ title, Opinion rules show the type and name, not the raw `J:` id. **No change** to ids or slugs.

**SRS-20 changes.** FR-13.4 item 2 ("rule ID" shown for Lint; for Opinion, the question id in the "How it measures" section only).

**Sources.** `judgeBlock.js:29`; FR-12.2.

---

## D-12: Topics and the topic of each rule

> **Decided by the product owner, 2026-12-20:** six topics, as proposed (option 2): Spacing, Composition, Readability, Colour, Consistency, Finish.

**Question.** Which groups organise the 35 rows of the table and the website index? It matters because designers scan by topic, and one very large group is hard to scan.

**Research.**
- Appendix A: **Layout has 16 of 35 rules**; the other four topics have 3 to 7 each.
- Layout mixes two ideas designers keep apart: **spacing** (gaps, margins, edges, crowding) and **alignment and composition** (centring, alignment, balance, structure, focal point).
- Possible split:
  - **Spacing (8):** B-3, B-6, Q-1, Q-2, Q-3, Q-4, Q-5, J:proximity.
  - **Composition (8):** B-1, B-2, B-7, B-10, B-10T, J:structure, J:pragnanz, J:focal_point.
- Other placements look right: contrast and text size in Readability; Q-6 "Text that does not fit" in Finish, as the mock has it.

**Options.**
1. **Five topics, as in Appendix A** (the SRS, following the mock).
2. **Six topics: Spacing, Composition, Readability, Colour, Consistency, Finish.** Two groups of 8 instead of one of 16. Changes FR-1.4, the index anchors (FR-13.2, FR-13.5) and the mock.

**Recommendation.** Option 2, with low confidence: it is a matter of taste and the mock is yours. **This changes the SRS's recommendation.** Slugs do not change, so it can be revisited later.

**SRS-20 changes.** FR-1.4; FR-13.2 anchors (`spacing`, `composition`, …); FR-13.5; Appendix A topic column and totals.

**Only you can answer.** Five topics or six, and the names.

**Sources.** Appendix A of SRS-20.

---

## D-13: "Proposed" levels on the website

**Question.** The mock's rule pages describe levels a rule does not report yet ("proposed"). Do they go on the site? It matters because SRS-11 forbids announcing planned work.

**Research.**
- SRS-11 FR-6.1 and D-5 (decided 2026-12-19): no "coming soon", roadmap or "planned" lines. `checkContent.mjs` enforces a deny list (`penpot-ai-wizard/scripts/checkContent.mjs:36-48`).
- "This rule does not report hints" is a plain fact, not an announcement. But with D-3, the panel shows no unreported levels, and three cards of which two say "does not report" would not match.

**Options.**
1. **Show three level cards; unreported ones read "This rule does not report …"** (the SRS).
2. **Show only reported level cards, with one line at the top of the Levels section: "This rule reports warnings only."** Matches D-3.

**Recommendation.** Proposed levels are not published, as the SRS says. Use Option 2 for the layout, to match D-3. **A small change.**

**SRS-20 changes.** FR-13.4 item 4; FR-13.6; FR-13.5 (the Levels section has at least one card).

**Sources.** `srs-11.md:164-168, 229`; `checkContent.mjs:36-48`.

---

## D-14: Website content source

**Question.** How do the rule pages get their facts (thresholds, levels, the agent's exact line) from the plugin? It matters because pages that drift from the plugin give users wrong information.

**Research.**
- The website is a static export (`next.config.mjs`). SRS-20 NFR-6 says the build does not fetch from the plugin repo.
- The website already checks one plugin fact when the plugin repo sits next to it: `checkManifest` reads the plugin's `manifest.json` (`checkContent.mjs`, after line 100).
- The two repos are on different hosts (the plugin on GitHub, the site's last merge reads like GitLab), so a git submodule or a shared npm package adds setup for one JSON file.

**Options.**
1. **Committed JSON export plus hand-written prose** (the SRS).
2. **Fetch from GitHub at build time.** Breaks NFR-6; the build depends on the network.
3. **Shared npm package.** Publishing overhead for one file.

**Recommendation.** Option 1. Add a check like `checkManifest`: when `../penpot-wizard` exists, run its export and fail if it differs from `content/guardrails/rules.json`. **No change**, one addition.

**SRS-20 changes.** FR-13.5 (sibling check, skipped when the plugin repo is absent); R-8 mitigation.

**Sources.** `penpot-ai-wizard/scripts/checkContent.mjs`; `next.config.mjs`.

---

## D-15: When to delete the old `guardrails` key

> **Decided by the product owner, 2026-12-20:** 30 days after going live. The owner finds it generous; a shorter window is acceptable.

**Question.** After migrating, how long does the plugin keep the old settings? It matters only for rolling back a bad release.

**Research.**
- The plugin has no numbered releases: `package.json` is `0.0.0`, there are no git tags, and users load the latest build from `https://penpot-wizard.vercel.app/manifest.json` (README). "One release" cannot be checked.
- Users cannot downgrade themselves. Only the team can roll back a Vercel deployment. A rolled-back build reads `guardrails`; changes made after the migration are not in it, which is acceptable.
- The key is small (a few hundred bytes), and earlier migrations removed old keys in the same release (`settingsStore.js:420, 436`).

**Options.**
1. **"One release after"** (the SRS). Not testable without releases.
2. **A date: remove it in the first change merged at least 30 days after SRS-20 is live**, and note it in that SRS.
3. **Keep it for good.** Harmless but clutter.

**Recommendation.** Option 2. **Changes the SRS's wording**, not its intent.

**SRS-20 changes.** FR-11.5; D-15.

**Only you can answer.** Is 30 days the right rollback window?

**Sources.** `package.json`; README "Install"; `settingsStore.js:420, 436`.

---

## D-16: The chat picker with one level on

**Question.** If the user turns off all text levels but one, what does the level picker in the chat show? It matters because a greyed-out control looks broken or busy.

**Research.**
- The picker is a native `select` that is also disabled while a turn runs (`src/components/Chat/Footer/LevelPicker.jsx:12-31`). A disabled picker therefore already means "busy" to the user.
- A disabled native `select` cannot be focused, so screen reader users may not find it or learn why it is disabled. Common UX guidance (NN/g on disabled controls) is to avoid disabled controls with no explanation, or to replace them with plain text.
- The same "one choice" case appears in Models > Decisions on OpenAI (D-10).

**Options.**
1. **Show it disabled with that level** (the SRS).
2. **Show the level as plain text** ("Low"), with a title "Turn on more levels in Settings > Models".
3. **Hide the picker.** The user loses sight of which model answers.

**Recommendation.** Option 2. **This changes the SRS's recommendation.** It is a small change in `LevelPicker.jsx`.

**SRS-20 changes.** FR-8.4; AC-9; V-2.

**Sources.** `LevelPicker.jsx:12-31`; NN/g, "Disabled buttons" guidance.

---

## D-17: A price in the Opinion card

**Question.** What does the card say about cost? It matters because users pay, and the mock's "$0.002 per screen" was a guess.

**Research (checked again today).**

| Route | Model | Input per 1M tokens | Output | Other fees | Source |
|---|---|---|---|---|---|
| OpenRouter | `typesafe/jev-1.14` | $0.042 | $0 | none listed (no image or per-request field) | OpenRouter `/endpoints`, fetched 2026-12-20 |
| OpenRouter | `openai/gpt-6-luna-decisions` | $0.10 | $0 | cache read and write $0 | same |
| OpenAI | `gpt-6-luna` on `/v1/decisions` | $0.10 | "not charged" | cache at the normal gpt-6-luna rates ($0.01 read, $0.125 write); +10% for regional processing; 2× input above 272K tokens | OpenAI Decisions guide; gpt-6-luna model page |

- One search summary claimed a separate image rate of $1.00 per 1M for Luna Decisions. The cited page (llmreference) shows no such rate, and OpenAI's guide lists none. Treated as not real.
- Tokens per picture are still unmeasured (S-1). Image tokens for comparable OpenAI models are about 1,100 (tile method) to about 3,000 (patch method) for 1,440 × 900. The card's claim fails only above 12,500 tokens per request with Luna (8 requests), more than 4 times the high estimate. The 272K long-context surcharge cannot apply.

**Options.**
1. **"Less than 1 cent per screen"** (the SRS). True on every route with a wide margin.
2. **"About $0.002 per screen"** (the mock). Needs S-1's measurement; SRS-11 FR-6.3's spirit (numbers measured or removed) argues against it now.
3. **No price.** Hides a cost the user pays.

**Recommendation.** Option 1, as the SRS says. Optionally add "· billed to your <Provider> key", as SRS-16 FR-11.2's label did. **No change.**

**SRS-20 changes.** None. S-0 in §8.1 can cite today's re-check.

**Sources.** `https://openrouter.ai/api/v1/models/typesafe/jev-1.14/endpoints`; `https://openrouter.ai/api/v1/models/openai/gpt-6-luna-decisions/endpoints`; https://developers.openai.com/api/docs/guides/decisions; https://developers.openai.com/docs/models/gpt-6-luna; https://www.llmreference.com/model/gpt-6-luna-decisions/openai-api.

---

## D-18: "Not running: needs a key"

**Question.** Which status lines does the Opinion card show when Opinion rules are on but cannot run? It matters because a silent "on but doing nothing" state is the worst case for trust.

**Research.**
- The Guardrails tab is locked until setup is complete (`SettingsPanel.jsx:76-100`), so "needs a key" is reachable only if a key becomes invalid while the panel is open, or after a re-check fails (`checkApiKeys`).
- "Decisions is off in Models" is reachable with two clicks.
- With the judge-only key gone, there is no other reachable blocked state (both primary providers support Decisions).

**Options.**
1. **Keep both lines** (the SRS).
2. **Only "Decisions is off".** Leaves a silent failure if the key goes bad.

**Recommendation.** Option 1, as the SRS says. **No change.**

**SRS-20 changes.** None.

**Sources.** `SettingsPanel.jsx:76-100`; `settingsStore.js:385`.

---

## D-19 (new): Warning level on hint-only rules the judge can confirm

**Question.** B-5, B-7, B-8 and B-10 report only Hint, but under D-5 a confirmed hint becomes a Warning. Which Warning switch applies, and is it shown? It matters because otherwise the routing uses a switch the user cannot see or set, with no defined default.

**Research.**
- J-3 checks: B-5, B-6, B-7, B-8, B-9, B-10 (`judgeQuestions.js:145-195`). B-6 and B-9 already report Warning.
- Today a confirmed hint goes to the agent when the master and the rule's Suggest are on (`judgeBlock.js:197-202`). B-7 has Show off and Suggest on (`beautyRulesInfo.js`).
- The Show me list is fed by the lint only; judgements never appear in it, so Show me for this Warning would do nothing.

**Options.**
1. **These four rules report Warning "only when an opinion confirms it".** The level is shown with that note. Defaults: Send on, End of turn as the rule's Hint End. Show me is locked off ("Opinions go to the agent only"). Migration: Send = `o.suggest and s.suggest`, the same row as other Warnings in FR-11.2, so today's behaviour is kept. It is reported only while the Opinion type can run.
2. **Use the rule's Hint switches for the confirmed Warning.** No new row, but Warning and Hint get mixed up.

**Recommendation.** Option 1.

**SRS-20 changes.** FR-4.2; FR-5.6; FR-3.6 (Show me also locked for "confirmed" warnings); FR-11.2 table; Appendix A rows 5, 6, 18, 22 (Reports "H, W (confirmed)"); the Quint model could add the confirmed Warning to the lint rule with Hint only (it is the "1 rule with Warning only" case reversed), otherwise list it under §10.2 with AC-6.

---

## D-20 (new): When the rule pages and the plugin go live

> **Decided by the product owner, 2026-12-20:** as proposed.

**Question.** The plugin's ⓘ links point to website pages. SRS-11 FR-9.1 says the website goes live only after the plugin has what it describes. So for a while the links may point to pages that do not exist. It matters because broken links on day one look careless.

**Research.**
- SRS-11 FR-9.1 and FR-9.2: website after plugin; describe only what is live (`srs-11.md:183-184`).
- FR-13.7: until a page is built, the ⓘ links to its topic anchor on the index. That only works once the index is live.
- Both sites are on Vercel and deploy in minutes.

**Options.**
1. **Plugin first, website (index and every approved page) the same day**, right after checking the hosted plugin. Rules without an approved page link to the index anchor. The gap is minutes.
2. **Ship the plugin without ⓘ links, then turn them on in a second plugin deploy** after the site is up. No gap, but two plugin deploys.

**Recommendation.** Option 1.

**SRS-20 changes.** FR-13.7 (release order); §11 (W1 deploys right after P4 is live); AC-18.

**Only you can answer.** Are you happy to publish pages in batches by topic, with the ⓘ of the rest pointing at the index for a while?

**Sources.** `srs-11.md:183-184`; FR-13.7.
