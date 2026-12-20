# SRS-20: Guardrails and Models redesign

**Document ID:** SRS-20
**Title:** One Rules table for every guardrail (22 Lint rules and 13 Opinion rules), with per-rule and per-level switches (Show me, Send to agent, End of turn) and a link from each rule to its own page on the website; on/off switches for every model row in Models and a new Decisions row that follows the primary provider
**Version:** 0.2
**Status:** Draft, for review (decisions applied)
**Last updated:** 2026-12-20
**Repos:** plugin `penpot-wizard` (Settings > Guardrails, Settings > Models, the chat picker, the stores that route findings); website `penpot-ai-wizard` (an index and 35 rule pages)
**Depends on:** SRS-4 v0.6 (AI setup), SRS-7 (intelligence levels), SRS-11 (website content rules), SRS-15 v0.8 (beauty linter, suggestions, Guardrails tab), SRS-16 v0.5 (judge cascade), SRS-17 (Q rules)
**Design source:** the product decisions of 2026-12-20 and the approved mock (canvas "Guardrails tab redesign mock", https://claude.ai/artifact/3scDHXcfZSiThvU4sDYfGj: boards Settings › Guardrails, Settings › Models, Models summary, Website › Rule page)

### Changes from version 0.1
Every decision D-1 to D-20 is now taken (§8): seven by the product owner, the rest by accepting the recommendation in [srs-20-decisions.md](srs-20-decisions.md). This version applies them.
- **Opinion on by default (FR-2.6, FR-11.7, R-1, §3.2, §8.1, AC-18; D-1).** New installs get Opinion rules on. SRS-20 no longer waits for SRS-16 S-1 or S-2; the product owner validates the judge by hand. S-1 no longer blocks the release; it still measures the tokens of a picture. Existing users keep their setting.
- **Unreported levels are hidden (FR-3.4, FR-3.7, FR-4.4, M-5, R-3, AC-3; D-3).** No locked "Not reported by this rule" rows. A rule with one level has no expand arrow; its row switches are that level's switches. R-3 is removed.
- **Routing split by channel (FR-3.3, new FR-5.9, FR-5.1, FR-10.4, FR-11.3, R-6, AC-5, §10; D-6).** Send to agent governs channel A (while drawing) only; End of turn governs the end-of-turn message. On request (`beauty-check`, `beauty-judge`) the agent gets every finding of a rule that is on, at every level the rule reports, hints and unsure judgements included (SRS-15 D-14 stands). A rule or type that is off is not sent, even on request. R-6 is removed. The Quint model splits the routing invariant by channel (new `inv_requestRouting` and three guards).
- **A confirmed hint becomes a Warning that the rule shows (FR-3.6, FR-3.7, FR-4.2, FR-5.6, FR-11.2, FR-11.7, Appendix A, AC-6, §10; D-5, D-19).** B-5, B-7, B-8 and B-10 report a Warning "only when an opinion confirms the hint", with live Send and End switches and Show me locked off. It is a live level, not a locked row. The Quint model adds such a rule.
- **Activity log and Copy report removed (FR-2.7, FR-10.2, M-9, §12; D-9).** Not moved anywhere, not to the debug panel. The counting code is left as it is; a later SRS redesigns activity.
- **Six topics (FR-1.4, FR-3.2, FR-13.2, FR-13.5, Appendix A; D-12).** Layout is split into Spacing and Composition (8 rules each). Counts checked: 35 rules, 22 Lint and 13 Opinion.
- **Old key deleted 30 days after going live (FR-11.5; D-15).**
- **Release order (FR-13.7, §11, AC-18; D-20).** Plugin first, website the same day; pages in batches by topic after the owner's review; until a rule's page is published, its ⓘ links to the rules index.
- **One choice is shown as text (FR-8.4, FR-9.3, AC-9, AC-10, V-2; D-10, D-16).** The OpenAI decision model and a picker with one level are static text, not a one-option select or a disabled control.
- **Pictures (FR-7.2, FR-7.3, AC-8; D-8).** One of the 4 guardrail pictures per message is kept for End of turn; a block with no finding has no picture.
- **Smaller decisions applied.** No empty "Issues" section (FR-5.2; D-2). Subset requests noted for SRS-16 S-2 (§8.1; D-4). Rule pages show the type and name, not the raw `J:` id (FR-13.4; D-11). Rule pages show only reported levels (FR-13.4, FR-13.5, FR-13.6; D-13). A sibling-repo check of the export (FR-13.5, R-8; D-14). D-2, D-7, D-17 and D-18 confirm v0.1 as written.
- **Errors fixed.** FR-1.5 now counts six judge checks on lint findings, not three (`src/assets/judgeQuestions.js:145-195`, `RULES_WITH_QUESTION` in `src/utils/judgeCombine.js:148`). FR-9.8 and FR-11.4 name the OpenAI decision model "OpenAI: gpt-6-luna (Decisions API)". FR-2.1 says "findings" instead of "issues".
- **§10** re-run on 2026-12-20 with the v0.2 model: five rules, 25 guards, 13 witnesses, 65,536 old combinations.

---

## 1. Purpose

The Guardrails tab grew in two steps. SRS-15 added the beauty linter with a master switch, three sub-switches, a rule table and a log. SRS-16 added a second group for the design judge with its own master, a model picker, a key field and two more switches. Designers and product managers who tried it found it hard to read: two groups that look different, settings that depend on other settings, and model and key choices in two tabs.

This SRS gives the tab one mental model. Guardrails are the **design harness**: rules that keep the agent aligned with what the user wants. They advise and never block. There are two **rule types** today: **Lint** (measured, free, the same answer every time) and **Opinion** (a decision model looks at a picture and can be wrong). Every rule of both types sits in **one table**, and every rule is set the same way: for each of its levels (Issue, Warning, Hint), whether the user sees it, whether the agent gets it while it draws, and whether it is sent again at the end of the turn. There is no global switch to understand first.

Models and keys live in one place, **Settings > Models**. The AI setup keeps its flow (Provider, Key, Models, then a summary). Each model row gets an on/off switch, and a new **Decisions** row chooses the decision model that the Opinion rules use. It follows the primary provider.

Each rule gets a page on the website that explains it with a good and a bad example and what each level means, linked from an info icon (ⓘ) next to the rule's name.

## 2. Current state (before this SRS)

### 2.1 Plugin

| Aspect | Today | Evidence |
|---|---|---|
| Tab layout | Group "Beauty linter": master "Give suggestions to the agent", then "Review after each turn", "Include hints", "Attach a picture to the review", the B rule table, a "Quality" table for the Q rules, "Reset to defaults", "Show findings under the message box", "Show hints", the log. Then the group "Design judge" | `src/components/SettingsPanel/Guardrails/Guardrails.jsx:10-37`, `RuleTable.jsx:44-66`, `JudgeGroup.jsx:13-66` |
| Rule table | One row per lint rule: name, description, level text ("Warning", "Hint", "Warning and hint"), **Show** and **Suggest** switches. Suggest is disabled while the master is off | `RuleTable.jsx:8-29` |
| Lint rules | 22 entries in `BEAUTY_RULES`: B-1 to B-11, B-10T (rule of thirds, opt-in), Q-1 to Q-10. Each has `levels` (`'warning'`, `'hint'` or both), `show`, `suggest`, `description`, `group` (`beauty` or `quality`). B-7 has Show off; B-10T has both off. No rule reports anything called "issue" | `src/utils/beautyRulesInfo.js:9-55`; levels set by each rule in `src/plugin/beautyRules/*.js` |
| Opinion questions | 4 breakers (`overlap`, `unreadable`, `clash`, `broken`), 11 main questions of which 9 have a twin (`structure`, `engagement`, `colour`, `craft`, `proximity`, `similarity`, `figure_ground`, `pragnanz`, `focal_point`) and 2 are profile scores only (`calm`, `typicality`), and 6 checks tied to lint rules (B-10, B-7, B-5, B-6, B-8, B-9). One versioned set | `src/assets/judgeQuestions.js:40-196`; wording tables `src/utils/judgeBlock.js:41-58` |
| Judgement levels | Outcomes `breaker`, `confirmed`, `perceptual` ("Looks wrong"), `probablyIntended`, `unsureItem`, recorded under rule ids `J:<question>` with level `judge`. Confirmed and Probably intended are notes on a lint finding | `src/utils/judgeBlock.js:21-30, 187-254` |
| `$guardrails` | One persistent atom (key `guardrails`): 9 booleans `suggest`, `reviewAfterTurn`, `includeHints`, `attachPicture`, `showRow`, `showHints`, `judge`, `judgeInReview`, `judgeIncludeUnsure`; the string `judgeModel` (`jev`/`luna`); `rules: { [id]: { show?, suggest? } }`, overrides only. Defaults: `suggest` on, `reviewAfterTurn` off, `includeHints` off, `attachPicture` off, `showRow` on, `showHints` on, `judge` off, `judgeInReview` on, `judgeIncludeUnsure` on, `judgeModel` `luna` | `src/stores/settingsStore.js:444-489` |
| The `suggest` master gates | `beauty-check` and the `check-layout` suggestions (with the text "Suggestions to the agent are turned off in Settings > Guardrails."); `eligibleSuggestions` and `allFindingsForCheck`; the review round in `decide()`; the judge (`judgeEnabled`); the lint trigger; the review picture | `src/assets/tools/beautyTools.js:17, 31, 56`; `src/utils/beautySuggestions.js:63, 95`; `src/stores/beautyReview.js:164, 190, 218`; `src/stores/settingsStore.js:505`; `src/stores/beautyLintStore.js:232`; `src/stores/conversationActionsStore.js:181` |
| Hints | Not given to the agent in check-layout or the review unless `includeHints`; `beauty-check` lists them always; a hint the judge confirms is let through by a `promoted` set | `src/utils/beautySuggestions.js:64`; SRS-15 FR-21.11; SRS-16 FR-9.2 |
| The list under the message box | Hidden when `showRow` is off; hints hidden when `showHints` is off; a rule's Show switch hides its findings | `src/components/Chat/Footer/BeautyRow.jsx:36`, `BeautyList.jsx:80`, `src/stores/beautyLintStore.js:86-90` |
| Picture with findings | Only in the review round, only with `attachPicture` on and a chat model that reads images; it takes one of the 8 `look-at` pictures of the user message | `src/stores/conversationActionsStore.js:179-189`; `src/stores/beautyReview.js:146, 301-305`; `src/stores/turnBudget.js:7-12` |
| The judge's route and key | `judgeRoute` picks OpenRouter for Jev and the primary provider for Luna; with Jev and an OpenAI primary, OpenRouter becomes "judge-only" and its key is checked without fetching lists, through a key field shown in the Guardrails tab | `src/utils/decisionClient.js:60-72`; `src/stores/settingsStore.js:251, 278-299, 492-495`; `JudgeGroup.jsx:53-59` |
| Model slugs | `JUDGE_MODELS = { jev: { openrouter: 'typesafe/jev-1.14' }, luna: { openrouter: 'openai/gpt-6-luna-decisions', openai: 'gpt-6-luna' } }`, marked provisional until SRS-16 S-1. On the OpenAI route the slug is the same id as the old default **text** model (`OLD_DEFAULTS`, `aiSetupLogic.js:112`). `openaiPrices.js` has no Luna Decisions entry (only `gpt-6-luna-healthcare`, line 53) | `src/assets/judgeQuestions.js:29-32`; `src/assets/openaiPrices.js:53` |
| Judge cache and budget | The cache key holds the judge, route, question-set version, picture bytes, context and the **question names** of the request; a run makes at most 8 requests | `src/utils/judgeCascade.js:238`; SRS-16 FR-3.6, FR-14.1; `specs/lean/srs16/Budget.lean` |
| Models tab | SRS-4 setup: provider cards (chips Text and Images), key field, then "Text, by intelligence level" (four ModelCombobox autocompletes, Ultra to Low, help "Every message starts at Low."), Images (ModelCombobox, "Turn image generation off" text button, "Use a different provider for images"), Ready banner with Done, then a Summary with Edit | `src/components/LeftSidebar/SettingsForm/SettingsForm.jsx:38-115, 186-317, 319-356`; `providerInfo.js:14-31`; `ModelCombobox.jsx` |
| Images off | `$selectedImageModel === ''`. `applyDefaults` fills an empty selection with the provider's default at the next provider change or key check, so "off" does not survive those | `SettingsForm.jsx:271-273`; `settingsStore.js:161-171, 380-382` |
| Intelligence levels | Four levels, always all offered; every message starts at Low and the picker returns to Low after a turn; titles and summaries use the Low model | `src/stores/aiSetupLogic.js:22-35`; `settingsStore.js:64, 375-377`; `src/components/Chat/Footer/LevelPicker.jsx`; `conversationActionsStore.js:256, 632` |
| Text model lists | OpenAI: every model of `/v1/models` that is not an image, embedding, moderation, audio or realtime model, so a decision model would be listed as a text model. OpenRouter: only models with `tools` and `structured_outputs` | `src/stores/aiSetupLogic.js:121-131, 140-166` |
| Guardrails tab lock | The tab is locked until the AI setup is complete (valid primary key and a text list) | `src/components/SettingsPanel/SettingsPanel.jsx:76-100`; SRS-15 FR-23.1 |
| Traceability and README checks | `check:traceability` reads only SRS-3 §12; `check:readme` reads README.md and CONTRIBUTING.md, which do not mention Guardrails | `scripts/checkTraceability.js:23`; `scripts/checkReadme.js` |

### 2.2 Website

| Aspect | Today | Evidence |
|---|---|---|
| Stack | Next.js 16.5.3 App Router, React 19, `output: 'export'` (static, `./out`), plain CSS in `app/globals.css`, deployed on Vercel | `next.config.mjs`; `package.json`; `.claude/skills/site-structure/SKILL.md` |
| Routes | `/`, `/install`, `/authors`, `/feedback`; `app/sitemap.js` lists three | `app/` |
| Content check | `scripts/checkContent.mjs` runs after `next build`; it fails on missing anchors and on a deny list that includes "coming soon", "roadmap" and the word "soon" (SRS-11 FR-7) | `scripts/checkContent.mjs:15-90` |
| Content rule | Nothing planned or blocked is on the site: no "coming soon", "planned" or roadmap lines (SRS-11 FR-6.1, D-5) | SRS-11 §5 |
| Guardrails | Not on the site | — |

### 2.3 Where the mock and the code disagree

These are found by reading the mock against the code. Each is resolved in this SRS or raised as a decision.

| # | Mock | Code or rule | Resolution |
|---|---|---|---|
| M-1 | Decisions on OpenAI offers `gpt-6-luna-decisions` | `JUDGE_MODELS.luna.openai` is `gpt-6-luna`. The price spike (§8.1, S-0) found the code right: OpenAI's `/v1/decisions` takes only `gpt-6-luna`; `gpt-6-luna-decisions` exists only on OpenRouter (`openai/…`) | The mock is wrong; on OpenAI the row shows the static text "OpenAI: gpt-6-luna (Decisions API)" (FR-9.3, FR-9.6, FR-9.8, D-10) |
| M-2 | Opinion card: "about $0.002 per screen" | Prices are now known (S-0): $0.10 (Luna) and $0.042 (Jev) per 1M input tokens, output free. Tokens per picture are not measured, so a run costs about $0.0002 to $0.0024 with Luna | "Less than 1 cent per screen" (FR-2.4, D-17) |
| M-3 | Opinion card: "Not running: needs an OpenAI key" | Once the judge-only key is gone, Opinion rules use the primary key, and the Guardrails tab is locked until that key is valid. The state is reachable only if the key goes bad while the panel is open | Kept as a defensive status, plus a reachable one, "Decisions is off" (FR-2.5, D-18) |
| M-4 | Rule page marks levels "today" or "proposed" (B-3's Issue and Hint are proposed) | SRS-11 FR-6.1 forbids planned features on the site; `checkContent.mjs` cannot catch "proposed" today | Public pages show only levels the rule reports (FR-13.6, D-13) |
| M-5 | Every rule has Issue, Warning and Hint with live switches | No lint rule reports Issue; most lint rules report one level; breakers never give Warning, pairs never give Issue | Only the levels a rule reports are shown; a rule with one level has no expand arrow (FR-3.7, FR-4.4, D-2, D-3) |
| M-6 | Lint card: "Measures … on the shapes the agent touched" | `beauty-check` measures any shape on request, and the list under the message box covers the page or the selection | Copy fixed in FR-2.3 |
| M-7 | Header and rule-row controls look like switches with a middle state | A `role="switch"` has no mixed state in ARIA | They are `role="checkbox"` with `aria-checked="mixed"`, drawn as switches, as the mock's markup already does (FR-3.4) |
| M-8 | The "End of turn" cost line was dropped from the mock | SRS-15 FR-23.3 requires the cost of the review round to be stated | The End of turn header states it (FR-3.3) |
| M-9 | The mock has no place for the Activity log and Copy report | The log feeds SRS-15 FR-8 tuning and SRS-16 FR-12.4 | Removed (D-9): activity is out of scope of SRS-20; the counting code is left as it is and a later SRS redesigns it |

## 3. Scope

### 3.1 In scope
- A rule registry: one list of the 35 rules with type, topic, name, summary, levels, defaults and page slug (FR-1).
- The Guardrails tab: intro, Rule types cards, the Rules table with filters, groups, levels, the three columns, header and row controls, and the ⓘ link (FR-2, FR-3, FR-12).
- What Issue, Warning and Hint mean for each type, and how today's findings and judgements map to them (FR-4).
- Routing of findings to the user and to the agent under the new switches (FR-5), when each rule runs (FR-6), pictures with findings (FR-7).
- Models: a switch per text level, the Images switch, the Decisions row, the provider card chip and the summary line (FR-8, FR-9).
- Removal of the old settings and of the judge-only key (FR-10).
- Storage and a lossless migration from `$guardrails` (FR-11).
- The website: an index and one page per rule from one template, the URL scheme, the content source, build checks and who writes the content (FR-13).
- The Quint model of the settings and routing (§10).

### 3.2 Out of scope
- **New detection.** No lint rule gets a new check in this SRS, Issue level included (D-2). The rule pages' "proposed" Issue and Hint definitions (mock M-4) are inputs to a later SRS.
- **Grading every rule into Issue, Warning and Hint** (D-3). Each rule keeps the levels it reports today; a later SRS may grade them.
- **A user-facing list of opinions** (SRS-16 D-4): "Show me" stays locked off for Opinion rules and for Warnings that an opinion confirms.
- **Activity** (D-9): the Activity log and Copy report are removed from the tab and not moved anywhere, not to the debug panel. The counting code (`src/stores/beautyLog.js`, `src/utils/judgeLog.js`) is left as it is. A later SRS redesigns activity.
- New rule types. The model is built to take one (FR-1.3), but only Lint and Opinion exist.
- Changes to the judge's questions, thresholds or budget (SRS-16 FR-6, FR-13, FR-3.6).
- Running SRS-16's spikes. SRS-20 does not wait for them (D-1); S-1 is still useful to measure the tokens of a picture (§8.1).
- The Agents, Tools and Skills tabs.
- Translating the website.

## 4. Definitions

| Term | Meaning |
|---|---|
| **Guardrail** | A rule that checks what the agent drew and advises it. It never blocks the agent. |
| **Rule type** | A family of rules that run the same way. Today: **Lint** (SRS-15 and SRS-17 rules, measured in code) and **Opinion** (SRS-16 questions to a decision model). |
| **Rule** | One row of the Rules table: one lint rule, or one opinion (a breaker, or a question with its twin). 22 Lint and 13 Opinion rules (Appendix A). |
| **Level** | How serious a finding is: **Issue** (fix it), **Warning** (should fix), **Hint** (worth a look) (FR-4.1). |
| **Reported level** | A level that the rule can produce (FR-4.2, FR-4.3), including the Warning that a hint-only lint rule gives when an opinion confirms the hint (D-19). Only reported levels are shown (D-3). |
| **Column** | One of the three per-level switches: **Show me** (the list under the message box), **Send to agent** (while the agent draws, channel A), **End of turn** (sent again when the agent finishes, if still open). When the agent asks (channel C), it gets every reported level of a rule that is on, whatever these switches say (FR-5.9). |
| **Live switch** | A switch the user can change: the switch of a reported level, except Show me on an Opinion rule and on a confirmed Warning (FR-3.6). |
| **Rule that is on** | A rule whose type is on and that has at least one live switch on, in any column and level (FR-6.2). Only rules that are on run and reach the agent, also on request. |
| **Rule control, header control** | The control on a rule's row, and at the top of a column. Each shows on, off or mixed, and sets every live switch under it. On a rule with one reported level the rule control is a plain switch (FR-3.4). |
| **Filter** | All, Lint or Opinion. It decides which rules the table shows and which a header control acts on. |
| **Finding** | Something a rule reported: a lint finding (SRS-15) or a judgement (SRS-16). It has a rule and a level. |
| **Open finding** | Present in the latest lint or judge run, not dismissed by the agent, not ignored by the user, not stale. |
| **Decision model** | A model that answers typed questions about a picture with probabilities (SRS-16 §4). Chosen in Models > Decisions. |
| **Start level** | The lowest text level that is on, in the order Low, Medium, High, Ultra. |
| **Rule page** | The website page of one rule. |
| **Channel A, B, C** | As in SRS-15: during the work (`check-layout`), after the turn (review), on request (`beauty-check`; for opinions, `beauty-judge`). |

## 5. Functional requirements

### FR-1: Rule registry
- **FR-1.1** A new module `src/utils/guardrailRules.js` (panel code, no store imports) exports `RULE_TYPES`, `TOPICS` and `GUARDRAIL_RULES`. It is the only source of the table's rows, the defaults, the rule pages' slugs and the website export (FR-13.3).
- **FR-1.2** `GUARDRAIL_RULES` has one entry per rule, in table order (topic, then lint before opinion, then Appendix A order): `{ id, type, topic, name, summary, reports, defaults, slug }`. Lint entries are built from `BEAUTY_RULES` (its `id`, `name`, `description`, `levels`, `show`, `suggest`), so the lint table keeps one source. Opinion entries use the ids `J:<question>` that judgements already carry (`judgeRuleId`, `judgeBlock.js:29`), so logs, dismissals and `recordGiven` keep working.
- **FR-1.3** `RULE_TYPES` is a list, not two constants: `[{ id: 'lint', name: 'Lint', … }, { id: 'opinion', name: 'Opinion', … }]`. Each entry holds its card text, its default On value and the predicate that says whether it can run (FR-6). A new type is a new entry with its rules; no other code names the two types, except the routing code of each type.
- **FR-1.4** `TOPICS` is the ordered list Spacing, Composition, Readability, Colour, Consistency, Finish. Every rule has one topic (Appendix A, D-12): Spacing is B-3, B-6, Q-1, Q-2, Q-3, Q-4, Q-5 and J:proximity; Composition is B-1, B-2, B-7, B-10, B-10T, J:structure, J:pragnanz and J:focal_point.
- **FR-1.5** The six Opinion checks that the cascade asks about lint findings (SRS-16 J-3: `aligned` for B-10, `balance` for B-7, `levels_apart` for B-5, `grouping` for B-6, `colour_clash` for B-8, `one_set` for B-9; `src/assets/judgeQuestions.js:145-195`, `RULES_WITH_QUESTION` in `src/utils/judgeCombine.js:148`) are not rules of the table. They are notes on a lint finding and follow that finding's rule and level; a hint they confirm becomes a Warning of its rule (FR-5.6).
- **FR-1.6** `calm` and `typicality` are not rules: they feed the profile line only (SRS-16 FR-9.7), and they are asked whenever J-2 is asked.

### FR-2: Guardrails tab, intro and Rule types
- **FR-2.1** The tab opens with an eyebrow "Design harness", the heading "Guardrails", and two lines: "Rules that keep the agent aligned with what you want. They check what the agent draws and send it findings to fix." and, smaller, "They never block the agent. It fixes each finding or says why it left it, and you can undo what it dismissed in the list under the message box." The everyday word is "finding"; "Issue" is only a level name (D-2).
- **FR-2.2** A block "Rule types" lists one card per entry of `RULE_TYPES`. Each card has the type badge, the number of rules of the type, a one-line purpose, a line of facts, and one switch, **On** (`role="switch"`, label "<Type> rules on"). Nothing else: no sub-switches, no model picker, no key field.
- **FR-2.3** Lint card: "Measures spacing, alignment, contrast and sizes in what the agent draws." Facts: "Same answer every time · runs in the plugin · free".
- **FR-2.4** Opinion card: "A decision model looks at a picture of one screen and answers what measuring cannot." Facts: "Can be wrong · uses your decision model from Models". Price fact: "Less than 1 cent per screen" (D-17, from S-0). It may become "about $<n> per screen" once S-1 measures the tokens of a picture.
- **FR-2.5** When the Opinion type is on but cannot run, its card shows a status line (`role="status"`) with a link that opens the Models tab: "Not running: Decisions is off in Models." or "Not running: needs a valid <Provider> key. Add it in Models." (FR-6.1, D-18). When the Opinion type is off, no status is shown.
- **FR-2.6** Defaults for a new install: Lint on, Opinion on (D-1). Existing users keep their setting through the migration (FR-11.2). A type that is off keeps its rules' switches; they apply again when it is turned on.
- **FR-2.7** Removed from the tab (FR-10): the two group headings, the `suggest` master and its three sub-switches, "Show findings under the message box", "Show hints", "Reset to defaults", the Activity log table and its Copy report and Reset (D-9: not moved anywhere; the counting code stays as it is), the Design judge group (master, judge radio group, key field, "Judge in the review", "Include unsure judgements", same-family note).

### FR-3: The Rules table
- **FR-3.1** One table, heading "Rules", with filter buttons above it: "All · 35", "Lint · 22", "Opinion · 13" (`aria-pressed`, in a group labelled "Filter by type"). The counts come from the registry. Default filter: All. The filter is not saved.
- **FR-3.2** Rows are grouped by topic (a `rowgroup` header per topic, with its counts, for example "Spacing · 7 lint · 1 opinion"). Topics with no row under the filter are not shown.
- **FR-3.3** Columns: **Rule** (name, ⓘ, one-line summary), **Type** (badge Lint or Opinion), **Show me**, **Send to agent**, **End of turn**. Each of the last three headers has a header control and a short description (`aria-describedby`): Show me "In your list under the message box"; Send to agent "While the agent draws, with a picture of the part. When it asks for a check, it gets every level of the rules that are on" (D-6); End of turn "Sent again when the agent finishes, if still open. Costs one more agent reply per message".
- **FR-3.4 Rule control.** Each rule row has, per column, a tri-state control: `role="checkbox"`, `aria-checked` `true` when every live switch of the rule in that column is on, `false` when none is, `mixed` otherwise; its label is "<Column> <rule name>, all levels". Activating it sets every live switch of the rule in that column on, unless all were on, then off. A rule with **one reported level** has no tri-state control: its row has that level's three switches (`role="switch"`, labels as in FR-3.7) and a small level tag (for example "Warning") after its name (D-3).
- **FR-3.5 Header control.** Each column header has the same kind of control over the live switches of every rule the filter shows. Activating it sets them all on, unless all were on, then off. It never changes a rule the filter hides, or another column. Its label is "<Column>: all rules shown". With no live switch under it (Show me with the Opinion filter), it is off and disabled.
- **FR-3.6 Show me for opinions.** Show me is locked off for every Opinion rule: its rule control and level switches are disabled (`aria-disabled`, value off), with the title "Opinions go to the agent only". The same holds for the Show me switch of a confirmed Warning (FR-4.2, D-19), with the title "Confirmed warnings go to the agent only": the list under the message box shows the lint's own hint. Locked switches are not counted by the rule control or the Show me header control. This is a locked switch on a live level, not a locked row.
- **FR-3.7 Levels.** A rule that reports two or more levels has an expand button (chevron, `aria-expanded`) before its name. Expanded, the rule shows one child row per **reported** level, in the order Issue, Warning, Hint, each with a colour mark, its name and three switches (`role="switch"`, labels "Show me <rule> <level>", "Send <rule> <level> to agent", "<rule> <level> at end of turn"). Rows start collapsed. A level the rule does not report is not shown (FR-4.4, D-3). A rule with one reported level has no expand button (FR-3.4). The confirmed Warning of B-5, B-7, B-8 and B-10 is a child row like the others, with the note "Only when an opinion confirms the hint" (D-19).
- **FR-3.8** The ⓘ link (FR-12) sits right after the rule's name.
- **FR-3.9** At 320 px the table keeps its five columns; names wrap; the summary line is cut with an ellipsis and shown in full in the ⓘ title. All controls are reachable by keyboard in reading order, and the table has `caption` "Rules", column headers and row headers.
- **FR-3.10** Every change is saved at once (no Save button) and applies from the next finding given, as SRS-15 FR-23.6 says today.

### FR-4: Levels
- **FR-4.1 Meanings.** **Issue**: the design is broken or a reader is blocked; fix it. **Warning**: a measurable slip or a clear problem; it should be fixed unless it is intended. **Hint**: taste, or a finding the rule is not sure of; worth a look. The same words are used in the panel, in the agent's blocks and on the website.
- **FR-4.2 Lint mapping.** A lint finding keeps its level: `'warning'` is Warning, `'hint'` is Hint. No lint rule reports Issue in this SRS (D-2). A lint rule reports the levels in its `levels` field (`beautyRulesInfo.js`). A lint rule that reports only Hint and has a J-3 check (B-5, B-7, B-8, B-10) also reports **Warning, only when an opinion confirms the hint** (FR-5.6, D-19). That Warning exists only while Opinion rules can run (FR-6.1). B-6 and B-9 already report Warning, so their confirmed hints use their existing Warning switches.
- **FR-4.3 Opinion mapping.** A breaker that says yes (SRS-16 outcome `breaker`) is an **Issue**. A twin pair that fails (`perceptual`, "Looks wrong") is a **Warning**. A breaker or a pair that stays unsure after J-4 (`unsureItem`) is a **Hint**. So a breaker reports Issue and Hint, and a pair reports Warning and Hint.
- **FR-4.4 Levels a rule does not report.** They are not shown (D-3): no child row, no switch, no note. Their stored or default values are kept and decoded (NFR-8), and apply if a later version makes the rule report that level. The rule and header controls ignore them.
- **FR-4.5 Agent blocks.** Each line of `<beauty-suggestions>`, the `beauty-check` block and `<beauty-judgements>` states its level as one of Issue, Warning or Hint (today: warning or hint, and the outcome label for judgements, which stays). The finding's data (`level` in the finding object) keeps `'warning'` and `'hint'`; `'issue'` is added. Finding keys do not change (the key does not depend on the words shown).

### FR-5: Routing
- **FR-5.1 Send to agent (channel A, while drawing).** Routing is split by channel (D-6): Send to agent governs channel A only, End of turn governs the end-of-turn message (FR-5.3), and on request follows FR-5.9. A finding with rule *r* and level *l* is given to the agent while it draws (channel A, `check-layout` suggestions, and judgements of the judge's own runs in channel A) **iff** *r*'s type is on (for a confirmed Warning, the Opinion type too), the switch (*r*, *l*, Send to agent) is on, and SRS-15's other tests hold (not stale, not dismissed, not ignored, and the turn tests of SRS-15 FR-21.2). This replaces the master, the rule's Suggest switch and "Include hints" in `eligibleSuggestions` and in channel A of `collectJudgements`.
- **FR-5.2 Show me.** A lint finding is in the list under the message box **iff** the Lint type is on, the switch (*r*, *l*, Show me) is on, and it is not dismissed or ignored. It is listed at the lint's own level: a hint the judge confirmed stays a hint in the list. The list has a section per level, Issues, Warnings, Hints, and a section is shown only when it has findings (D-2: in SRS-20 the Issues section never has any). With nothing to show, the row under the message box is hidden as today when it has nothing.
- **FR-5.3 End of turn.** When a turn that the user started ends well and the agent that would get the review has `dismiss-suggestion` (SRS-15 FR-21.4 conditions), the panel lints the page and, if opinions can run (FR-6.1) and an Opinion rule has an End of turn switch on, runs the judge once on a changed screen (SRS-16 FR-5.3). The end-of-turn message holds **every open finding** whose type is on and whose (*r*, *l*, End of turn) switch is on, and that passes the turn tests of SRS-15 FR-21.2. The Send to agent switches play no part in it (D-6). A finding already given during the turn is included again when it is still open, marked "(given earlier, still open)" (D-7).
- **FR-5.4 The extra turn.** The end-of-turn message is sent, and the agent replies once more, **iff** that set is not empty. At most one per user message (SRS-15 FR-21.5 unchanged).
- **FR-5.5** "Review after each turn", "Judge in the review" and "Include unsure judgements" are replaced by the End of turn and Hint switches. `beauty-judge` refuses with "Opinion rules are off. The user can turn them on in Settings > Guardrails." when the Opinion type is off, and with "Decisions is off in Settings > Models." when FR-6.1 fails for that reason.
- **FR-5.6 Notes on lint findings.** A J-3 judgement (Confirmed or Probably intended) is a note on its lint finding and is given with it, under the lint rule's switches and level. A lint Hint that the judge **confirms** is routed as a **Warning** of its rule, under that Warning's switches (it replaces the `promoted` set; D-5). For B-5, B-7, B-8 and B-10, which otherwise report only Hint, this is the confirmed Warning of FR-4.2 (D-19). Probably intended keeps the lint level. The judge can still never remove a finding or lower its level (SRS-16 FR-9.1).
- **FR-5.7** Judgements of the judge's own (breakers, pairs) are given under their Opinion rule's switches at the level of FR-4.3. The 3-unsure cap and the block caps of SRS-16 FR-9.4 stay.
- **FR-5.8** The agent's standing instructions (`COMMON_AGENT_INSTRUCTIONS`) keep their rules for suggestions and judgements, with the level words of FR-4.1.
- **FR-5.9 On request (channel C, D-6).** When the agent calls `beauty-check` (or `beauty-judge`, for opinions), it gets every finding in scope of every **rule that is on** (its type is on and at least one of its live switches is on, FR-6.2), at every level the rule reports, hints and unsure judgements included, whatever the rule's Send to agent and End of turn switches say. The model decides what to do with them (SRS-15 D-14 and FR-21.11 stand). A rule that is off, or whose type is off, is not run and is not sent, even on request; `beauty-check` names such rules in its result (FR-10.4). Everything else of SRS-15 FR-21.11 and SRS-16's on-request channel is unchanged: no baseline, touched or stale filter; dismissed and ignored findings listed last without a key; the block caps of SRS-15 (40 lines, 8,000 characters) and SRS-16 FR-9.4, including the cap of 3 unsure lines. This replaces the master and the rule's Suggest switch in `allFindingsForCheck`, and "Include unsure judgements" in channel C of `collectJudgements`.

### FR-6: When rules run
- **FR-6.1 Opinion gate.** Opinion rules run (no decision request is made otherwise) only when all of these hold: the Opinion type is on; **Decisions** is on in Models (FR-9.2); the primary provider has a valid key (the decision model's route, FR-9.4); and SRS-16's other limits hold (2 runs per message, the 30 s limit, Stop). This replaces `judgeEnabled` (`settingsStore.js:505`).
- **FR-6.2 A rule runs when it can be used.** A rule runs only when its type is on and at least one of its live switches is on, in any column and level. For lint this replaces `activeRuleIds` (both purposes); a lint rule with every switch off is left out of `rules` in `lintNow`, as today.
- **FR-6.3 Opinion questions.** Only the questions of Opinion rules that run (FR-6.2) are asked: a breaker's question in J-1; a pair's question and twin in J-2. J-1 is skipped when no breaker runs. J-2 is asked when at least one pair runs; `calm` and `typicality` go with it. J-3 checks are asked for lint findings of rules that run, while the Opinion type can run. J-4 re-asks only questions that were asked. The question set and its version do not change; the request budget of SRS-16 FR-3.6 still holds (a run only asks fewer questions); the cache key already includes the question names (`judgeCascade.js:238`), so a smaller request is cached apart (D-4).
- **FR-6.4** A breaker whose rule does not run is not asked, so it can never end a run.
- **FR-6.5** The lint runs for the list under the message box when the Lint type is on and some lint rule has a Show me switch on; for the agent while drawing and at the end of the turn when some lint rule has a Send to agent or End of turn switch on (replaces `!g.showRow && !g.suggest`, `beautyLintStore.js:232`); on request (`beauty-check`) for every lint rule that is on (FR-5.9).

### FR-7: A picture with the findings
- **FR-7.1** Whenever guardrail findings are given to the agent, a picture of the parts they are about goes with them: in the `check-layout` suggestions, in the `beauty-check` result, in the `beauty-judge` result and in the end-of-turn message. There is no setting for it; `attachPicture` is removed.
- **FR-7.2 One picture per block.** Each of those carries **one** `look-at` sheet (SRS-15 FR-24.5) of the parts of the first findings listed, up to 6 parts, with the findings overlay, made by `makeLookAtPicture` as the review picture is today (`beautyReview.js:301-305`). Not one picture per finding (D-8). A block that lists no finding has no picture.
- **FR-7.3 Cap.** At most 4 guardrail pictures per user message, the review turn included, counted in a new turn-budget kind `guardrailPictures: 4` (`turnBudget.js`). One of the 4 is kept for the end-of-turn message: blocks during the turn (channel A and on request) use at most 3 (D-8). It does not take from `look-at`'s 8.
- **FR-7.4 No picture.** The block is sent as text only, with the line "No picture: <reason>.", when the chat model does not read images (`chatModelReadsImages`), the cap is reached, the export fails, or it takes longer than the picture timeout used for the review today. A missing picture never delays or fails the block.
- **FR-7.5 In tool results.** In `check-layout`, `beauty-check` and `beauty-judge` the picture goes to the model only, through the tool's `toModelOutput`, as `look-at` does (`lookAtTool.js:209-…`); the chat shows the text only.

### FR-8: Models, text levels
- **FR-8.1** Each of the four text-level rows (Ultra, High, Medium, Low) in the Models step gets a switch before its label (`role="switch"`, label "<Level> level"). All are on by default. A level's model choice (override) is kept when it is off; its ModelCombobox is disabled and dimmed, with the note "Off · not offered in the chat".
- **FR-8.2** At least one level stays on: the switch of the last level that is on is disabled, with the note "At least one level stays on".
- **FR-8.3 Start level.** Every message starts at the start level (the lowest level that is on), and the picker returns to it when a turn ends (amends SRS-7 FR-1.3, which says Low). The help line reads "Pick the level for each message in the chat. Every message starts at <start level>." When, between turns, the picker's level is turned off, the picker moves to the start level. When the start level changes and the user has not picked a level since the last turn, the picker moves to it.
- **FR-8.4** The chat's level picker lists only the levels that are on. `setIntelligenceLevel` ignores a level that is off. With one level on, the picker is replaced by that level's name as plain text, with the title "Turn on more levels in Settings > Models" (D-16); it is not a disabled select.
- **FR-8.5** Titles and summaries use the start level's model (amends SRS-7 FR-4.5, "the Low level model").
- **FR-8.6** A turn in progress keeps the model it captured (SRS-7 FR-4.1, FR-4.2), also when its level is turned off during the turn.
- **FR-8.7** The Summary lists each level with its model, or "Off".

### FR-9: Models, Images and Decisions
- **FR-9.1 Images.** The Images row gets a switch before its label (`role="switch"`, label "Images"), on by default. It replaces the "Turn image generation off" button and the "Optional" tag. Off: the model choice is kept, the combobox is disabled, the help reads "Off · the agent cannot generate images", and `generate-image` answers "Image generation is turned off in Settings > Models." (amends SRS-4 FR-6.2's message). The setting is a boolean, so a key check or provider change cannot turn images back on (§2.1, "Images off"). The Summary shows "Off".
- **FR-9.2 Decisions row.** A new row after Images: switch (`role="switch"`, label "Decisions"), the label "Decisions", the primary provider's tag, a help line and the model control. On by default. Help when on: "Used by Opinion rules in Guardrails. A separate model from your text models." Help when off: "Off · Opinion rules in Guardrails do not run."
- **FR-9.3 The model control follows the primary provider.** With **OpenAI**: static text "OpenAI: gpt-6-luna (Decisions API)" (the slug of `JUDGE_MODELS.luna.openai`), not a one-option select or a disabled picker (D-10). With **OpenRouter**: a ModelCombobox (placeholder "Search decision models…") over the OpenRouter decision models, from a list in code (`DECISION_MODELS`, next to `JUDGE_MODELS`), because these models are not in OpenRouter's `/api/v1/models` (SRS-16 §2): "OpenAI: openai/gpt-6-luna-decisions" and "TypeSafe: typesafe/jev-1.14". Default: Luna.
- **FR-9.4 One judge, one route.** The choice is stored as the judge id (`decisionModel`: `luna` or `jev`); the slug comes from `JUDGE_MODELS` for the primary provider's route. Jev can be chosen only when the primary provider is OpenRouter. An image provider override does not count. Choosing another primary provider sets the choice back to Luna, as SRS-4 FR-1.4 resets the other selections.
- **FR-9.5** The provider cards get a third capability chip, **Decisions**, for both providers (`providerInfo.js`, with its icon in `CAPABILITY_ICONS`). The Summary gets a "Decisions" line: the slug, or "Off". Setup completeness (`$isConnected`, SRS-4 FR-6.1) does not change: Decisions is not needed to chat.
- **FR-9.6 Slug.** The UI shows the slug that requests use, from `JUDGE_MODELS`, so they cannot disagree. On OpenAI the slug is `gpt-6-luna`, the only model `/v1/decisions` takes (S-0, D-10); the code is right and the mock is changed. Because the same id names the text model, the text reads "OpenAI: gpt-6-luna (Decisions API)" and FR-9.8's help line applies. Changing a slug changes the question set's version, so judgement keys and the cache change once (SRS-16 FR-13.1).
- **FR-9.7 Not a text model.** Decision models are never listed as text or image models: `buildOpenaiModels` leaves out ids that contain `decisions` (`OPENAI_NON_CHAT_PATTERN`, `aiSetupLogic.js:121`); S-2 checks the OpenRouter filter.
- **FR-9.8 Copy.** The panel never names the decision model "GPT-6 Luna" alone: it shows the slug as the request uses it, "OpenAI: gpt-6-luna (Decisions API)" on OpenAI and "OpenAI: openai/gpt-6-luna-decisions" on OpenRouter, and the help line says it is separate from the text models (FR-9.2). Longer explanations (which model reads pictures reliably, prices, the same-family leniency of SRS-16 FR-11.6) are not in the panel; they go on the website's Opinion pages (FR-13.4).

### FR-10: What is removed
- **FR-10.1** Settings: `suggest`, `reviewAfterTurn`, `includeHints`, `attachPicture`, `showRow`, `showHints`, `judge`, `judgeInReview`, `judgeIncludeUnsure`, `judgeModel` and `rules: { show, suggest }` are no longer read (FR-11 migrates them).
- **FR-10.2** Code paths: `judgeEnabled`, `judgeOnlyProvider`, `checkJudgeKey` and the judge-only branch of `checkProviderKey` and `checkApiKeys` (`settingsStore.js:251, 278-299, 391`); the key check that `setGuardrail` starts (`settingsStore.js:492-495`); `judgeGroupView`, `JUDGE_OPTIONS` and `sameFamily` (`judgeSettingsView.js`); `JudgeGroup.jsx`; `RuleTable.jsx`; `BeautyLogTable.jsx` (the Activity table, Copy report and Reset), which nothing else renders (D-9: activity is out of scope; `beautyLog.js` and `judgeLog.js` keep counting, unchanged); `resetGuardrailRules`; `promoted` in `eligibleSuggestions` (FR-5.6).
- **FR-10.3** `judgeRoute` keeps its pure route logic but has one route per judge: the primary provider's. Its message for a missing key names the primary provider.
- **FR-10.4** Texts that name removed settings are replaced: `OFF_TEXT` (`beautyTools.js:17`) by "Lint rules are off in Settings > Guardrails."; the `beauty-check` note "Not checked, switched off in Settings > Guardrails: …" by "Not checked, turned off in Settings > Guardrails: <rules>" (the rules that are off, FR-5.9); `JUDGE_MESSAGES.off` and `.key` (`judgeBlock.js:327-328`) by the texts of FR-5.5; SRS-15's `leftOutNote` words for "hints" and "rules switched off" by "set not to be sent" (channel A and End of turn only).
- **FR-10.5** The OpenRouter key that a user entered only for the judge stays in storage (it is the user's data, and it may serve an image override) but is no longer checked or used for decisions.

### FR-11: Storage and migration
- **FR-11.1 New shape.** A new persistent atom `$guardrailsV2` (localStorage key `guardrails.v2`): `{ v: 2, types: { [typeId]: { on: boolean } }, rules: { [ruleId]: { [level]: { show?: boolean, send?: boolean, end?: boolean } } } }`. Only values that differ from the registry's defaults are stored, so a later release can change a default (as SRS-15 FR-8.4 does today). The decoder keeps only known type ids, rule ids, levels and fields with boolean values, and falls back to the defaults for anything else.
- **FR-11.2 Migration, once.** On first load with `guardrails` present and `guardrails.v2` absent, the old value (decoded by today's `decodeGuardrails`) is turned into the new one by this table, and written as overrides. With *o* the old settings and *s* = `switchesFor(o.rules, id)` for a lint rule:

| New setting | Value |
|---|---|
| Lint type On | `o.showRow or o.suggest` (today the lint runs iff one of them is on) |
| Opinion type On | `o.suggest and o.judge` |
| Lint (*r*, Issue and Warning, Show me) | `o.showRow and s.show` |
| Lint (*r*, Hint, Show me) | `o.showRow and s.show and o.showHints` |
| Lint (*r*, Issue and Warning, Send) | `o.suggest and s.suggest` |
| Lint (*r*, Hint, Send) | `o.suggest and s.suggest and o.includeHints` |
| Lint (*r*, *l*, End of turn) | Lint (*r*, *l*, Send) `and o.reviewAfterTurn` |
| Lint (*r*, confirmed Warning, Show me), for B-5, B-7, B-8, B-10 | off (locked, FR-3.6) |
| Lint (*r*, confirmed Warning, Send) | `o.suggest and s.suggest` (the `promoted` set let a confirmed hint past "Include hints"; the judge itself needs the Opinion type) |
| Lint (*r*, confirmed Warning, End of turn) | Lint (*r*, confirmed Warning, Send) `and o.reviewAfterTurn and o.judgeInReview` (the review asked the judge only with "Judge in the review" on) |
| Opinion (*r*, Show me) | off (locked) |
| Opinion (*r*, Issue and Warning, Send) | on |
| Opinion (*r*, Hint, Send) | `o.judgeIncludeUnsure` |
| Opinion (*r*, *l*, End of turn) | Opinion (*r*, *l*, Send) `and o.reviewAfterTurn and o.judgeInReview` |

- **FR-11.3 Same behaviour.** For every rule and every reported level, the effective value after the migration (type On, for a confirmed Warning also the Opinion type, and the switch) equals what the old settings did: shown to the user, given while drawing, given at the end of the turn (proven for every old combination of the model by the Quint test of §10). Two changes are intended and are not preserved: (a) a picture now always goes with findings (FR-7); (b) on request (FR-5.9, D-6) the agent gets every reported level of the rules that are on, so `beauty-judge` now gives unsure judgements also when "Include unsure judgements" was off, and `beauty-check` now answers when "Give suggestions to the agent" was off but the list under the message box was on (the Lint type and the rules' Show me switches keep those rules on). Change (b) was accepted by the product owner on 2026-12-20.
- **FR-11.4 Decision model.** `decisionModel` = `jev` when the old `judgeModel` was `jev` **and** the primary provider is OpenRouter; otherwise `luna`. A user with OpenAI and Jev is moved to Luna and sees, once, under the Opinion card: "Opinion rules now use gpt-6-luna (Decisions API) through OpenAI. TypeSafe Jev needs OpenRouter as your provider." (FR-9.8) `decisionsEnabled` starts on.
- **FR-11.5 No data loss.** The old `guardrails` key is left untouched, so a rolled-back deployment still reads it. It is deleted by the first change merged 30 days after SRS-20 goes live (D-15: there are no numbered releases; the product owner may shorten the window). The judge-only OpenRouter key stays (FR-10.5).
- **FR-11.6 Models settings.** New persistent atoms in `settingsStore.js`: `$levelEnabled` (`{ ultra, high, medium, low }`, all true by default; a stored value with every level off decodes to all on), `$imagesEnabled` (true; migrated to false when `selectedImageModel` is `''` while the image provider has a non-empty image list, and the selection is then set to the provider's default), `$decisionsEnabled` (true), `$decisionModel` (`luna`).
- **FR-11.7** A fresh install has no `guardrails` key and gets the registry defaults: lint rules as `BEAUTY_RULES` sets Show and Suggest (Warning and Issue Send = Suggest, Hint Send off), End of turn off; a confirmed Warning (D-19) Send = Suggest, Show me locked off, End of turn off; Opinion rules Send on for every reported level, End of turn off; types Lint on and Opinion on (FR-2.6, D-1).

### FR-12: The ⓘ link to the rule page
- **FR-12.1** Next to each rule's name, an info icon (heroicons `InformationCircleIcon`, 16 px) is a link: `href` = `ruleUrl(id)`, `target="_blank"`, `rel="noopener noreferrer"`, `aria-label` "About <rule name>: opens the rule page in a new tab", `title` = the rule's summary. As other external links in the panel (`KeyField.jsx:100`).
- **FR-12.2 URL scheme.** `ruleUrl(id)` = `https://aipenpotwizard.app/guardrails/rules/<slug>`, where `slug` is the id in lower case with every run of characters other than `a-z` and `0-9` replaced by `-`, and no leading or trailing `-`: `B-3` → `b-3`, `B-10T` → `b-10t`, `Q-6` → `q-6`, `J:focal_point` → `j-focal-point` (D-11). The index is `https://aipenpotwizard.app/guardrails`.
- **FR-12.3** Slugs are unique (a unit test) and stable: renaming a rule never changes its slug.

### FR-13: Website, the rule pages
- **FR-13.1 Routes.** `app/guardrails/page.jsx` (the index) and `app/guardrails/rules/[slug]/page.jsx` (one page per rule) with `generateStaticParams()` returning every slug of the registry export, `export const dynamicParams = false`, and `generateMetadata` per rule (title "<Rule name> · Guardrails", description = summary). With `output: 'export'` this writes 35 static pages; dynamic params without `generateStaticParams` are not allowed in a static export (`node_modules/next/dist/docs/app/guides/static-exports.md`, "Unsupported features"). `app/sitemap.js` lists the index and the 35 pages. `trailingSlash` stays as it is.
- **FR-13.2 Index.** `/guardrails`: what guardrails are (the FR-2.1 lines), the two rule types, what Issue, Warning and Hint mean (FR-4.1), what the three columns do, then every rule grouped by topic (anchors `spacing`, `composition`, `readability`, `colour`, `consistency`, `finish`; D-12), each a link with its type badge and summary. Linked from the site navigation.
- **FR-13.3 Content source.** Facts come from the plugin; prose is written for the site.
  - A plugin script `scripts/exportGuardrailRules.js` (`npm run export:guardrail-rules`) writes `guardrail-rules.json` from `GUARDRAIL_RULES`, `RULE_TYPES`, `TOPICS`, the lint thresholds (`TOL` in `src/plugin/beautyRules/shared.js`), the Opinion questions, twins and thresholds (`QUESTION_SET`), and, for each reported level, a **sample of the exact line the agent receives**, produced by running the real block formatters (`formatSuggestionsBlock`, the judgement line of `judgeBlock.js`) on fixture findings. It adds `{ version, plugin: { commit } }`, where `version` is a hash of the content.
  - The website keeps a copy at `content/guardrails/rules.json` (generated, committed, never edited by hand), and one hand-written file per rule at `content/guardrails/rules/<slug>.mjs`: long summary, good and bad captions, per reported level "when it fires" and "suggested fix", "what the agent does" with a sample dismissal, related rule ids.
  - Good and bad visuals are SVG files `public/img/guardrails/<slug>-good.svg` and `-bad.svg` (≤ 20 KB each, the site's SVG budget), drawn with the site's tokens.
  - A plugin unit test pins the export's `version`, so a change to the registry, a threshold or a block format fails until the pin is updated on purpose and the export is copied to the website (as `judgeQuestions.test.js` pins the question set).
- **FR-13.4 Template.** Every rule page has, in order, with these section ids:
  1. **Breadcrumb** (`nav aria-label="Breadcrumb"`): Guardrails › Rules › <topic>, linking to `/guardrails` and `/guardrails#<topic>`.
  2. **Header**: type badge (Lint or Opinion), topic, for Lint the rule ID (Opinion pages show the type and name, not the raw `J:` id, which appears only under "How it measures"; D-11), the rule's name as `h1`, the one-line summary, and for Lint "measured, same answer every time" or for Opinion "a decision model's opinion, can be wrong".
  3. **Good and bad** (`id="examples"`): two figures side by side, each with a caption that says why.
  4. **Levels** (`id="levels"`): one line that says which levels the rule reports (for example "This rule reports warnings only." or "This rule reports hints, and a warning when an opinion confirms the hint."), then one card per **reported** level only, in the order Issue, Warning, Hint (D-3, D-13): when it fires; the exact line the agent receives (from the export, in a code block, with "A picture of the part goes with it"); the suggested fix; the defaults ("shown to you · sent to the agent · not at end of turn"). Levels the rule does not report have no card (FR-13.6).
  5. **How it measures** (`id="how"`): Lint, the exact check with its thresholds from the export. Opinion, the question asked (and its twin, or for breakers that a yes ends the run), and how sure the model must be (yes at 0.8 or more, no at 0.2 or less, otherwise asked again and then unsure).
  6. **What the agent does** (`id="agent"`): fix or explain, with a sample dismissal; that the user can undo a dismissal in the list under the message box.
  7. **Related rules** (`id="related"`): links across types, with badges.
  8. **Previous / All rules / Next** (`nav aria-label="Rules"`), in table order.
  Opinion pages also carry, under "How it measures", the helper text that is kept out of the panel: which decision models answer it (Luna through either provider, Jev through OpenRouter), that the decision model is not the text model, and that a model may go easy on work of its own family.
- **FR-13.5 Build checks.** `scripts/checkContent.mjs` gains: every slug of `rules.json` has a page in `out/` and a content file, and every content file has a slug; every page has the section ids of FR-13.4 and at least one level card, and no card for a level the export does not list; related ids exist; the index has the six topic anchors; the deny list applies to the new pages, with "proposed" and "planned" added. When the plugin repo sits next to the website (`../penpot-wizard`), the check runs its export and fails if it differs from `content/guardrails/rules.json`, as `checkManifest` does for the manifest; without the plugin repo that check is skipped (D-14).
- **FR-13.6 Only what is built.** A page shows only levels the rule reports in the plugin version the export came from. Proposed definitions (mock M-4) are not published (SRS-11 FR-6.1, D-13).
- **FR-13.7 Who writes it.** Facts (ids, names, levels, thresholds, questions, agent lines, defaults) come only from the export. The prose files and visuals are drafted by an agent from the export and from SRS-15, SRS-16 and SRS-17, and each page is reviewed and approved by the product owner before it is published. **Release order (D-20):** the plugin goes live first and the website the same day, with the index and every page approved so far. Pages are then published in batches by topic, each after the product owner reviews it. Until a rule's page is published, its ⓘ links to the rules index, at the rule's topic anchor (`/guardrails#<topic>`); the registry keeps the list of published slugs, and the list is dropped when all 35 are up.

## 6. Non-functional requirements

- **NFR-1 Cost.** Pictures add at most 4 images per user message, about 1,000 to 2,000 input tokens each (SRS-15 NFR-7), so at most about 8,000 input tokens per message on the chat model, and none when the model does not read images (FR-7.3, FR-7.4). Opinion rules cost nothing more than SRS-16 (at most 8 requests per run, 2 runs per message); turning rules off only lowers it (FR-6.3).
- **NFR-2 No behaviour change on upgrade.** Except for the two intended changes in FR-11.3 and the decision model move in FR-11.4, a user's guardrails behave as before the upgrade (§10).
- **NFR-3 Accessibility.** Level switches are `role="switch"`; rule and header controls are `role="checkbox"` with `aria-checked="mixed"` when mixed (a rule with one reported level has plain switches, FR-3.4); disabled controls use `aria-disabled` and stay focusable; the table has caption, column and row headers; expand buttons have `aria-expanded`; the ⓘ link has an accessible name; everything works by keyboard at 320 px (FR-3.9). The website pages meet the site's existing rules (landmarks, one `h1`, alt text on the figures).
- **NFR-4 Panel code only.** Nothing is added to the plugin bundle (`src/plugin/`); `npm run check:plugin` passes.
- **NFR-5 Privacy.** No new recipient: pictures go to the chat model's provider, which already gets the conversation; decision requests go to the primary provider, and to TypeSafe through OpenRouter only when the user picks Jev. The Opinion pages on the website say so.
- **NFR-6 Static site.** The rule pages are static HTML with no request at run time; the build does not fetch from the plugin repo (the export is a committed copy).
- **NFR-7 Copy.** Panel text is short and plain; no paragraph over two lines; technical detail goes to the website (FR-9.8).
- **NFR-8 Forward compatible.** A stored rule id, level or type id the code does not know is ignored, never an error (FR-11.1).

## 7. Constraints and risks

| ID | Risk | Mitigation |
|---|---|---|
| R-1 | Opinion rules on by default spend the user's money and send pictures to a decision model whose request shapes and answers are not yet tested with a real key (SRS-16 S-1 and S-2 not run) | D-1: the product owner validates the judge by hand before release; slugs and prices are known (S-0) and a screen costs less than 1 cent (D-17); existing users keep their setting (FR-11.2); one switch on the Opinion card turns them off |
| R-2 | Removing the master makes "turn everything off" harder | Each type has one On switch; each column header acts on all rules at once (FR-3.5) |
| R-3 | Removed (D-3): levels a rule does not report are not shown, so there are no switches that do nothing (FR-4.4) | — |
| R-4 | Pictures in every block add tokens on busy turns (the drawer calls `check-layout` after each board) | One sheet per block, 4 per message, a separate budget (FR-7.2, FR-7.3) |
| R-5 | End of turn resends findings the agent already saw | Only open ones, tagged "given earlier, still open" (FR-5.3); End of turn is off by default |
| R-6 | Removed (D-6): `beauty-check` keeps listing hints on request (FR-5.9) | — |
| R-7 | The migration misreads an old setting and changes what the agent gets | Exhaustive Quint test of the mapping (§10); the old key is kept (FR-11.5); unit tests on stored samples |
| R-8 | The website drifts from the plugin (a threshold or a message changes) | Facts only from the export; the plugin pins the export's version (FR-13.3); the site's build checks, including the sibling-repo export check (FR-13.5, D-14) |
| R-9 | Publishing "proposed" levels breaks SRS-11's no-announcement rule | Only reported levels are published (FR-13.6) |
| R-10 | Two Opinion rules share a family with a lint rule, so the agent hears twice about one problem | SRS-16 FR-9.6 folding stays |
| R-11 | Writing 35 pages is a large content job | Generated facts, drafted prose, review in batches by topic (FR-13.7) |
| R-12 | The OpenAI decision slug is also the text model's id, so users may take Decisions for a text model | Resolved by S-0: the id is right; the label says "(Decisions API)" (FR-9.6, D-10) |
| R-13 | Tests assert on today's copy and ids and will fail | Listed in §12; updated in the same parts |
| R-14 | On request the agent gets every reported level of the rules that are on, so a busy page gives a long list (D-6) | SRS-15's block caps (40 lines, 8,000 characters) and SRS-16 FR-9.4's caps, including 3 unsure lines, still apply (FR-5.9); the agent decides what to act on |
| R-15 | Until every rule page is published, some ⓘ links lead to the index, not to the rule (D-20) | They open the rule's topic on the index; pages ship in batches by topic (FR-13.7) |

## 8. Decisions, spikes and checks

All decisions are taken. The research behind each is in [srs-20-decisions.md](srs-20-decisions.md).

| ID | Question | Decision | Status |
|---|---|---|---|
| D-1 | Is the Opinion type on for a new install? | **On.** SRS-20 does not wait for SRS-16 S-1 or S-2: the product owner validates the judge by hand. Existing users keep their current setting through the migration (`judge` was off by default, so most stay off) (FR-2.6, FR-11.7) | **Decided** (product owner, 2026-12-20) Existing user = a provider or key is already stored, even with no `guardrails` key; only a true fresh install gets Opinion on (confirmed by the owner, 2026-12-20, during P1) |
| D-2 | Lint Issue level | No lint rule reports Issue in SRS-20. A later SRS defines lint issues (for example Q-6 texts drawn over each other, B-4 contrast under 3:1). The list under the message box shows a level section only when it has findings, and the copy says "findings", not "issues" (FR-2.1, FR-5.2) | **Decided** (recommendation accepted by the product owner, 2026-12-20) |
| D-3 | Levels a rule does not report | **Hidden.** Each rule shows only the levels it reports; a rule with one level has no expand arrow. No locked rows. Grading every rule into Issue / Warning / Hint is left to a later SRS (FR-3.4, FR-3.7, FR-4.4) | **Decided** (product owner, 2026-12-20) |
| D-4 | Per-rule switches for Opinion rules and the fixed question set | Ask only the questions of rules that run (FR-6.3). The set, its version and the budget do not change; the cache already keys on question names. SRS-16 S-2 also runs one subset request and compares it with the full set (§8.1) | **Decided** (recommendation accepted by the product owner, 2026-12-20) |
| D-5 | A lint hint that the judge confirms | Route it as a Warning of its rule (replaces `promoted`), with D-19 for hint-only rules (FR-5.6) | **Decided** (recommendation accepted by the product owner, 2026-12-20) |
| D-6 | Does `beauty-check` (on request) follow the per-level Send switch? | **No.** On request (`beauty-check`, `beauty-judge`) the agent gets every finding at every level the rule reports, hints included, and decides what to do (SRS-15 D-14 stands). Only rules that are on: a rule or type the user turned off is not sent, even on request. Send to agent governs channel A only; End of turn governs the end-of-turn message (FR-5.1, FR-5.3, FR-5.9; Quint `inv_requestRouting`) | **Decided** (product owner, 2026-12-20) |
| D-7 | End of turn and findings already given during the turn | Include them again if still open, tagged "(given earlier, still open)" (FR-5.3). This drops SRS-15's no-resend guard (`G_NO_RESEND`) for this message | **Decided** (recommendation accepted by the product owner, 2026-12-20) |
| D-8 | Pictures: per finding or per block, and the cap | One sheet per block, up to 6 parts; at most 4 per user message in its own budget, of which 1 is kept for End of turn; no picture for a block with no finding (FR-7.2, FR-7.3) | **Decided** (recommendation accepted by the product owner, 2026-12-20) |
| D-9 | Activity log and Copy report | **Out of scope.** SRS-20 removes the Activity section and Copy report from the tab and does not move them anywhere (not to the debug panel). The counting code is left as it is, untouched. A new SRS will redesign activity | **Decided** (product owner, 2026-12-20) |
| D-10 | The OpenAI decision slug | `gpt-6-luna`, as in the code (S-0: OpenAI's Decisions guide, "the only currently supported model"). The mock's `gpt-6-luna-decisions` is OpenRouter's name for the same model. On OpenAI the row shows static text "OpenAI: gpt-6-luna (Decisions API)", not a one-option select (FR-9.3, FR-9.6) | **Decided** (recommendation accepted by the product owner, 2026-12-20) |
| D-11 | Public ids and slugs of Opinion rules | Keep `J:<question>` (it is in stored logs and dismissals); slug by FR-12.2 (`j-focal-point`). Rule pages show the type and name, not the raw `J:` id (FR-13.4) | **Decided** (recommendation accepted by the product owner, 2026-12-20) |
| D-12 | Topics and the topic of each rule | **Six topics: Spacing, Composition, Readability, Colour, Consistency, Finish.** Spacing = B-3, B-6, Q-1, Q-2, Q-3, Q-4, Q-5, J:proximity; Composition = B-1, B-2, B-7, B-10, B-10T, J:structure, J:pragnanz, J:focal_point (FR-1.4, FR-13.2, FR-13.5, Appendix A) | **Decided** (product owner, 2026-12-20) |
| D-13 | "Proposed" levels on the website | Not published (SRS-11 FR-6.1). A page shows cards only for reported levels, after one line that says which levels the rule reports (FR-13.4, FR-13.6) | **Decided** (recommendation accepted by the product owner, 2026-12-20) |
| D-14 | Website content source | Generated JSON export from the plugin plus hand-written prose files in the website (FR-13.3), and a sibling-repo check that the copy matches the export when the plugin repo is present (FR-13.5) | **Decided** (recommendation accepted by the product owner, 2026-12-20) |
| D-15 | When the old settings key is deleted | **30 days after going live** (there are no numbered releases). The owner finds even that generous; it may be shortened (FR-11.5) | **Decided** (product owner, 2026-12-20) |
| D-16 | The chat picker with one level on | Shown as plain text with that level, not a disabled select (FR-8.4) | **Decided** (recommendation accepted by the product owner, 2026-12-20) |
| D-17 | A price in the Opinion card | "Less than 1 cent per screen". It holds for both models unless a request exceeds 12,500 input tokens (Luna, 8 requests). It may become a number once S-1 measures a picture (FR-2.4). No "billed to your <Provider> key" line: the owner does not want provider or model details in Guardrails | **Decided** (recommendation accepted by the product owner, 2026-12-20) |
| D-18 | "Not running: needs a key" | Keep it (defensive), and add "Decisions is off in Models", which is the reachable case (FR-2.5, §2.3 M-3) | **Decided** (recommendation accepted by the product owner, 2026-12-20) |
| D-19 | Warning level on hint-only lint rules that the judge can confirm (B-5, B-7, B-8, B-10) | They report Warning "only when an opinion confirms the hint". It is a live level with Send and End of turn switches; Show me is locked off. Defaults: Send = the rule's Suggest, End of turn off. Migration: Send = `o.suggest and s.suggest` (FR-3.6, FR-3.7, FR-4.2, FR-5.6, FR-11.2, Appendix A) | **Decided** (recommendation accepted by the product owner, 2026-12-20) |
| D-20 | Release order of plugin and website | Plugin first, website the same day. Rule pages are published in batches by topic, each after the product owner reviews it; until a rule's page is published, its ⓘ links to the rules index (FR-13.7) | **Decided** (product owner, 2026-12-20) |

### 8.1 Spikes
- **S-0 Decision model prices (desk spike, no key). Run 2026-12-20. Status: done.**

  | Route | Model id | Input, per 1M tokens | Cached input | Output | Source |
  |---|---|---|---|---|---|
  | OpenRouter | `typesafe/jev-1.14` (provider TypeSafe, one endpoint) | $0.042 | none listed | free ($0) | `GET https://openrouter.ai/api/v1/models/typesafe/jev-1.14/endpoints` |
  | OpenRouter | `openai/gpt-6-luna-decisions` (provider OpenAI) | $0.10 | $0 read, $0 write | free ($0) | `GET https://openrouter.ai/api/v1/models/openai/gpt-6-luna-decisions/endpoints` |
  | OpenAI | `gpt-6-luna` on `POST /v1/decisions` | $0.10 | $0.01 read, $0.125 write | not charged | developers.openai.com: Decisions guide, "Pricing and availability"; gpt-6-luna model page |

  - **Slugs.** All three exist. OpenAI's Decisions guide: "using `gpt-6-luna`, the only currently supported model". `gpt-6-luna-decisions` does not exist on OpenAI. Both OpenRouter decision models are left out of `/api/v1/models` (479 models; modality `text+image->decisions`), but their `/endpoints` pages answer without a key. This confirms FR-9.3's static list.
  - **Not stated anywhere.** How many tokens a picture costs in a decision request; any batch or flex rate for `/v1/decisions`; any fee per request or per question. OpenAI does say that regional and long-context multipliers apply.
  - **Cost estimate.** Assumes 1,000 to 3,000 input tokens a request (picture plus questions, unmeasured). The request counts come from SRS-16 FR-3.6 and NFR-2.

    | | Clean screen (2 requests) | Most per screen (8) | Most per message (16) |
    |---|---|---|---|
    | Luna, both routes | $0.0002 to $0.0006 | $0.0008 to $0.0024 | $0.0016 to $0.0048 |
    | Jev | $0.00008 to $0.00025 | $0.00034 to $0.0010 | $0.00067 to $0.0020 |

    Every case stays under 1 cent per screen unless a request takes more than 12,500 tokens with Luna (30,000 with Jev). SRS-16 NFR-2's "about 2,000 tokens" falls inside the range.
  - **SRS-14 cost source.** On the OpenAI route, the estimate looks up `openai/gpt-6-luna` in OpenRouter's list, which has $0.10 input and $0.50 output. That is right as long as decisions report 0 output tokens. S-1 checks this; if they report any, the estimate needs a decisions entry with output $0.
  - **Left to S-1.** The tokens of a 1,440 × 900 picture on each route, from the `usage` of a real request. That needs a key.
  - **Re-checked** the same day for the decisions review (srs-20-decisions.md, D-10 and D-17): same ids and prices.
- **S-1 (SRS-16 S-1). Not a release blocker (D-1).** With real keys: the decision slugs on both routes, whether OpenAI's Luna Decisions slug is `gpt-6-luna-decisions`, its price, and whether the request shapes work. Slugs and prices are answered by S-0; what remains is the request shapes, the tokens of a picture, and whether decision answers report 0 output tokens. It is still useful: it measures the tokens of a picture, which turns FR-2.4's price into a number. **Updates:** FR-2.4, D-17, `openaiPrices.js` (only if output tokens are reported). **Status:** not run.
- **SRS-16 S-2 (quality), not run by this SRS.** Not a release blocker either (D-1): the product owner validates the judge by hand. When it runs, it also sends one subset request (only some questions) and compares the answers with the full set, because SRS-20 asks only the questions of rules that run (FR-6.3, D-4).
- **S-2 Model lists.** Does OpenAI's `/v1/models` list decision models, and does OpenRouter's list ever include them with `tools` and `structured_outputs`? **Exit:** the filter of FR-9.7 confirmed or widened. **Status:** not run.
- **S-3 Pictures in tool results.** For an OpenAI and an OpenRouter chat model: does a picture returned through `toModelOutput` from `check-layout` (a function tool) reach the model, as it does for `look-at`? How many input tokens does a 6-part sheet cost? **Exit:** FR-7.5 confirmed, NFR-1's numbers measured. **Status:** not run.

### 8.2 Checks to do in Penpot (manual)

| ID | Check | Status |
|---|---|---|
| V-1 | Upgrade a profile with old settings (`suggest` on, `includeHints` off, `reviewAfterTurn` on, `judge` on with Jev, OpenAI provider): the table shows Hint Send off, End of turn on for sent levels, Opinion on, Models > Decisions on Luna, and the one-time note | Not run |
| V-2 | Turn Low off: the picker starts at Medium, titles use Medium's model; turn levels off until one is left: its switch is locked and the chat shows that level as plain text, not a select | Not run |
| V-3 | Images off, then change the key and come back: still off | Not run |
| V-4 | OpenRouter, pick Jev, switch provider to OpenAI and back: Decisions shows Luna | Not run |
| V-5 | Ask for a pricing page: the `check-layout` result carries a picture (network panel), at most 4 in the message | Not run |
| V-6 | Turn End of turn on for one rule with an open finding: one extra reply; with nothing open: none | Not run |
| V-7 | Click every ⓘ in the table: each opens the right page in a new tab | Not run |
| V-8 | 320 px and keyboard only: filters, header and rule controls, expanding a rule, every switch | Not run |
| V-9 | With a hint whose Send switch is off: `check-layout` does not give it, and `beauty-check` lists it; turn the rule's every switch off: `beauty-check` names it as turned off and lists none of its findings | Not run |

## 9. Acceptance criteria

| ID | Criterion | Covers |
|---|---|---|
| AC-1 | Unit tests of the registry: 35 rules, 22 Lint and 13 Opinion; every lint rule of `BEAUTY_RULES` present once with its levels, plus the confirmed Warning for exactly B-5, B-7, B-8 and B-10; every Opinion rule is a breaker or a twin pair of `QUESTION_SET`; every rule has one of the six `TOPICS`, with the counts of Appendix A; slugs follow FR-12.2 and are unique; `RULE_TYPES` drives the cards | FR-1, FR-12.2, FR-12.3 |
| AC-2 | Component tests of the tab: the intro (with "findings", not "issues"); one card per type with only an On switch, both on for a new install; no Activity log or Copy report; the Opinion status lines; none of the removed controls is rendered | FR-2, FR-10.1 |
| AC-3 | Component tests of the table: filters and counts; six topic groups; columns and their descriptions; rule and header controls show on, off and mixed, set every live switch, and a header click changes only filtered rules and its column; Show me locked for opinions and for confirmed Warnings; expand shows only the reported levels, a rule with one level has no expand button and plain switches, and no row reads "Not reported"; the confirmed Warning row of B-5, B-7, B-8, B-10 has its note; roles and labels | FR-3, FR-4.4, NFR-3 |
| AC-4 | Unit tests: level mapping for lint findings and every judgement outcome; agent block lines use Issue, Warning, Hint; finding keys unchanged | FR-4.1 to FR-4.5 |
| AC-5 | Store and tool tests, per channel: channel A gives a finding iff its type and (rule, level) Send are on; `beauty-check` and `beauty-judge` give every finding of every reported level, hints and unsure ones included, iff the rule and its type are on, whatever Send says, and name the rules that are off; the list shows iff Lint and Show me are on, and an empty level section is not shown; the end-of-turn message holds exactly the open findings marked End of turn, resent ones tagged; the extra turn happens iff that set is not empty | FR-5.1 to FR-5.5, FR-5.7, FR-5.9 |
| AC-6 | Unit tests: a confirmed lint hint is routed as a Warning of its rule, under that Warning's switches (B-6 and B-9: their Warning; B-5, B-7, B-8, B-10: the confirmed Warning); no confirmed Warning without an Opinion run; the list keeps it as a hint; Probably intended keeps its level; no judgement removes a finding | FR-4.2, FR-5.6 |
| AC-7 | Cascade tests: no request with the Opinion type off, Decisions off or no valid key; only questions of running rules are asked; J-1 skipped with no breaker running; a breaker of a rule that does not run never ends a run; at most 8 requests | FR-6 |
| AC-8 | Tests: one picture per block, up to 6 parts, none for a block with no finding; at most 4 per user message in `guardrailPictures`, at most 3 before the end-of-turn message; text only with the reason when the model reads no images, the cap is hit, or the export fails or times out | FR-7 |
| AC-9 | Store and component tests of text levels: switches, last level locked, start level and picker moves, picker lists only levels that are on and is plain text with one level on, titles use the start level, a running turn keeps its model | FR-8 |
| AC-10 | Store and component tests of Images and Decisions: the Images switch survives a key check and a provider change; `generate-image` message; Decisions row per provider (static text "OpenAI: gpt-6-luna (Decisions API)" on OpenAI, combobox with two models on OpenRouter); Jev only with OpenRouter; provider change resets to Luna; chip and summary line; decision ids never in the text lists | FR-9 |
| AC-11 | Tests: the judge-only key path is gone (`checkApiKeys` never checks OpenRouter only for the judge); `judgeRoute` uses the primary provider; removed texts replaced | FR-10 |
| AC-12 | Store tests of the migration on stored samples (defaults; everything off; hints on; review on; judge on with Jev on each provider; judge on with "Judge in the review" off, for the confirmed Warnings; a corrupt value); the one-time note's text; the old key left untouched; decoder ignores unknown ids; a fresh install has both types on | FR-11 |
| AC-13 | Component test: each ⓘ has the FR-12.1 attributes and `ruleUrl(id)` | FR-12.1 |
| AC-14 | Website build: 35 rule pages and the index in `out/` with six topic anchors, `checkContent` passes with the FR-13.5 checks; a page with a missing section, a card for an unreported level, an unknown related id or the word "proposed" fails it; with the plugin repo next to it, a stale `rules.json` fails it | FR-13 (website) |
| AC-15 | The plugin's export test: `version` pinned; agent sample lines produced by the real formatters | FR-13.3 |
| AC-16 | `npm run test:formal:srs20` passes; each witness of §10.3 is reachable; each guard's mutant breaks its invariant | §10 |
| AC-17 | Tests that asserted on removed copy and ids are updated or removed (§12) and `npm run test:all` passes | FR-10, §12 |
| AC-18 | S-2 and S-3 run; V-1 to V-9 pass in Penpot; the product owner has validated the judge by hand (D-1); the plugin goes live before the website, the same day, and the product owner approves each rule page before it is published (D-20). S-1 is not needed for release (D-1) | §8, FR-13.7 |

## 10. Formal verification

Model: [`specs/quint/srs20_guardrails_settings.qnt`](../../../specs/quint/srs20_guardrails_settings.qnt) (Quint 0.33.1). `npm run test:formal:srs20` typechecks it, simulates `all_inv`, and runs the exhaustive migration test; it is part of `npm run test:formal`.

State: the per-rule, per-level switches for three columns; the two type switches; the filter; Models' Decisions switch, key validity, primary provider and decision model; the four text-level switches, the picker, whether a turn runs and whether the user picked a level since the last turn; the findings present and dismissed; ghosts for the last delivery while drawing (channel A), the last answer on request (channel C), the last end of turn, the last header and row clicks, the old settings the state was migrated from, and whether a setting changed since. Five rules: three Lint (one with Warning only, one with Warning and Hint, one with Hint plus the Warning an opinion confirms, as B-7), one breaker (Issue and Hint) and one pair (Warning and Hint). Actions: every control of the tab and of the Models rows, choosing a provider and a decision model, invalidating the key, sending a message, a rule producing a finding, delivery while drawing, an answer on request, the agent dismissing or fixing, and the turn ending. Init samples one of the 65,536 old setting combinations and migrates it.

**v0.2 changes to the model.** (1) Routing is split by channel (D-6): `inv_drawRouting` is channel A only, and a new action `deliverOnRequest` with `inv_requestRouting` states channel C: a finding is given iff its type is on, its rule is on (a live switch on) and the rule reports its level, whatever Send says. Three new guards make it non-vacuous: `G_REQ_TYPE` and `G_REQ_RULE` (a rule or type that is off is never sent) and `G_REQ_ALL_LEVELS` (whose mutant is v0.1's "on request follows Send"). (2) A fifth rule with a confirmed Warning (D-5, D-19): Show me is locked for it (`inv_opinionShowOff` becomes `inv_showLocked`), it is produced only while opinions can run (`G_CONFIRM_GATE`), and its migration is checked, with `G_MIG_CONFIRMED` for the "Judge in the review" condition at the end of the turn. (3) "Rule is on" counts live switches only; in v0.1 it also counted the stored values of unreported levels. (4) D-3 (hidden levels) needs no change: unreported levels never had a switch in the model; `inv_unreportedInert` still checks that their stored values never change.

### 10.1 Requirements covered

| Requirement | Invariant (all in `all_inv`) | Guard |
|---|---|---|
| FR-5.1 | `inv_drawRouting`: what reaches the agent while drawing (channel A) is exactly the open findings whose type is on (both types for a confirmed Warning) and whose (rule, level) Send is on | `G_ROUTE_TYPE`, `G_ROUTE_LEVEL` |
| FR-5.9 (D-6) | `inv_requestRouting`: what the agent gets on request (channel C) is exactly the open findings whose type is on and whose rule is on, at every level the rule reports, whatever Send says | `G_REQ_TYPE`, `G_REQ_RULE`, `G_REQ_ALL_LEVELS` |
| FR-5.3 | `inv_endRouting`: the end-of-turn set is exactly the open findings whose type is on and whose End of turn is on | `G_END_OPEN` |
| FR-5.4 | `inv_extraTurn`: the extra turn happens iff that set is not empty | `G_EXTRA_IFF` |
| FR-6.1, FR-6.2, FR-6.4, FR-4.2, FR-5.6 | `inv_runGate`: no rule runs with its type off or every live switch off; no Opinion rule and no confirmed Warning without the Opinion type, Decisions and a valid key | `G_OPINION_GATE`, `G_CONFIRM_GATE`, `G_RULE_ACTIVE` |
| FR-3.6 | `inv_showLocked`: Show me is off for every Opinion rule and every confirmed Warning | `G_SHOW_LOCK` |
| FR-4.4 (D-3) | `inv_unreportedInert`: the stored values of levels a rule does not report never change (they have no switch) | `G_UNREPORTED` |
| FR-3.4 | `inv_ruleAgg`: a rule control is on iff every live level is on, off iff none is | `G_RULE_AGG` |
| FR-3.5 | `inv_headerCompose`: a header control agrees with the rule controls under it | `G_RULE_AGG` |
| FR-3.5 | `inv_bulkScoped`: a header click changes only its column and only rules the filter shows | `G_FILTER_ONLY` |
| FR-3.5 | `inv_bulkUniform`: after a header click its column is all on or all off over the filtered rules | `G_BULK_ALL` |
| FR-3.4 | `inv_rowUniform`: after a rule click every live level of the rule matches | (structural) |
| FR-8.2 | `inv_oneTextLevel`: at least one text level is on | `G_LAST_LEVEL` |
| FR-8.3, FR-8.4 | `inv_pickerOn`: between turns the picker is on a level that is on | `G_PICKER_MOVE`, `G_PICK_ON` |
| FR-8.3 | `inv_startLowest`: between turns, unless the user picked, the picker is the lowest level that is on | `G_RESET` (also `G_PICKER_MOVE`) |
| FR-9.4, FR-11.4 | `inv_jevOpenRouter`: Jev is only ever selected with OpenRouter as the primary provider, after a provider change and after the migration | `G_PROVIDER_RESET`, `G_JEV_ONLY`, `G_MIGRATE_JEV` |
| FR-11.2, FR-11.3 | `inv_migration`: until a setting changes, every (column, rule, reported level) behaves as the old settings did, the confirmed Warning included | `G_MIG_HINTS`, `G_MIG_TYPE`, `G_MIG_CONFIRMED` |
| FR-11.2 to FR-11.4 | `run migrationExhaustiveTest` (`quint test`): the same property, plus Show me off wherever it is locked and the Jev rule, for **every** one of the 65,536 old combinations (8 old globals, Show and Suggest of three lint rules, two old judges, two providers) | `G_MIG_HINTS`, `G_MIG_TYPE`, `G_MIG_CONFIRMED`, `G_MIGRATE_JEV` |

### 10.2 Not covered (not formalized)

- **Layout and copy.** FR-2.1 to FR-2.5 texts, FR-3.1 to FR-3.3 and FR-3.7 to FR-3.9 (filters, groups, columns, which levels are shown, expand arrows, level tags, 320 px), FR-8.1 notes, FR-8.4's plain-text picker, FR-9.1 to FR-9.3 and FR-9.5 (rows, help lines, static text, chip, summary), FR-9.8, NFR-3, NFR-7: component tests (AC-2, AC-3, AC-9, AC-10) and V-8. That unreported levels are hidden (D-3) is layout; the model only checks they have no switch.
- **The registry, topics and slugs** (FR-1, FR-12): data, unit tests (AC-1, AC-13). The topic counts were checked by hand against Appendix A (Appendix A, totals).
- **Levels** (FR-4.1 to FR-4.3, FR-4.5): the model takes each rule's reported levels as given; the mapping from judgement outcomes is a unit test (AC-4). The confirmed Warning is modelled for one hint-only rule (its gate, its locked Show me, its routing and its migration); that the judge turns exactly a confirmed hint into it, and that B-6 and B-9 use their own Warning, are unit tests (AC-6). SRS-16's Lean `Combine` theorems still hold for the maths side.
- **The list under the message box** (FR-5.2): Show me switches are modelled, the list's sections are not; component test (AC-5).
- **SRS-15's eligibility tests** (stale, baseline, touched) are folded into "present"; SRS-15's own Quint model covers them, minus `G_NO_RESEND`, which D-7 changes (§12). Channel C's tags (new, older, dismissed listed without a key) and block caps are SRS-15's and SRS-16's; unit tests (AC-5).
- **The judge's questions and budget** (FR-6.3): the model has one Opinion rule per kind and no requests; that a subset of questions stays within 8 requests follows from SRS-16's `Budget.within_budget` (the count never grows when questions are removed). Unit test AC-7.
- **Pictures** (FR-7): counts, the one kept for End of turn and the fallbacks are unit tests (AC-8); whether the model receives the image is S-3.
- **Models' other state** (keys, lists, overrides, image override): SRS-4's and SRS-7's models, which this SRS amends (§12). The text levels here have no models; a running turn's captured model is SRS-7's `inv_turnUsesOneModel`.
- **Persistence and decoding** (FR-11.1, FR-11.5 to FR-11.7, NFR-8): unit tests (AC-12). The model checks the mapping, not JSON. The 30-day deletion (D-15) is a release task.
- **Defaults of a new install** (FR-2.6, FR-11.7, D-1): data, unit test (AC-12). The model starts from migrated states only; a fresh install is the migration of the old defaults with the Opinion type set on, which the simulation reaches by `toggleType`.
- **The website and the release order** (FR-13, D-20): content, visuals, page structure and the order of deploys are not formalizable; the build check (AC-14) and the product owner's review (AC-18) cover them.
- **Cost and privacy** (NFR-1, NFR-5): S-3 and review.

### 10.3 Checks (run from the repo root, 2026-12-20, v0.2 model)

| Check | Command | Bounds | Result |
|---|---|---|---|
| Typecheck | `quint typecheck specs/quint/srs20_guardrails_settings.qnt` | none | Pass |
| Simulation | `quint run specs/quint/srs20_guardrails_settings.qnt --invariant=all_inv --max-samples=5000 --max-steps=25` (in `npm run test:formal:srs20`) | 5,000 traces of 25 steps; 5 rules, 3 levels, 4 text levels, 2 providers | No violation (about 6 s) |
| Exhaustive migration | `quint test specs/quint/srs20_guardrails_settings.qnt` (in `npm run test:formal:srs20`) | all 65,536 old combinations, 3 lint and 2 opinion rules, 3 columns, reported levels | Pass (`migrationExhaustiveTest`, about 6 s) |
| Whole script | `npm run test:formal:srs20` | as above | Pass (about 14 s) |
| Traceability | `npm run check:traceability` | SRS-3 §12 only (§12: SRS-20's ACs are not machine-traced) | Pass ("18 ACs, 17 covered, 1 allowlisted", all SRS-3) |
| Apalache | `quint verify specs/quint/srs20_guardrails_settings.qnt --invariant=all_inv --max-steps=3` | 3 steps from any migrated state (every one of the 65,536 old combinations is a possible initial state) | No violation (about 4 min 15 s; not run deeper) |
| Witnesses | `quint run … --invariant=<w> --max-samples=20000 --max-steps=25` for `w_extraTurn`, `w_openButNoExtra`, `w_opinionDelivered`, `w_hintHeldBack`, `w_hintOnRequest`, `w_ruleOffOnRequest`, `w_confirmedDelivered`, `w_mixedHeader`, `w_filteredBulk`, `w_jev`, `w_jevMigratedToLuna`, `w_startNotLow`, `w_opinionOnAfterMigration` | as shown | Each of the 13 is violated, so each state is reachable: an extra turn; an open finding with no extra turn; an opinion delivered; a hint held back while drawing while other findings are delivered; a hint given on request although its Send is off; on request, a finding of a rule that is off held back while others are given; a confirmed Warning delivered while drawing; a mixed header; a header click under a filter; Jev selected; OpenAI + Jev migrated to Luna; a start level other than Low; the Opinion type on after the migration |
| Non-vacuity (mutants) | `sed -E "s/val G_x( *)= true/val G_x\1= false/"` into a scratch copy, then `quint run <copy> --invariant=<inv> --max-samples=20000 --max-steps=25`; for the four migration guards also `quint test <copy>` | as above | Each of the 25 guards, when removed, violates its invariant in simulation (25 of 25), including the three channel C guards; the 4 migration guards also fail the exhaustive test (4 of 4) |

A passing bounded check is evidence, not proof. The simulation explores 5,000 random traces of 25 steps over a model of 5 rules, not 35; Apalache checks 3 steps. The exhaustive test is complete for the migration mapping of three lint rules and two opinion rules (the mapping is per rule, so more rules add no new case), but it checks the model's mapping, not the JavaScript: AC-12 links them.

## 11. Implementation notes

Every part follows the four-role pattern of CLAUDE.md on a feature branch, with `npm run test:all` and `npm run test:formal:srs20` passing. Proposed parts:

| Part | What | Needs | Covers |
|---|---|---|---|
| P1 | `guardrailRules.js`, `$guardrailsV2`, decoder, migration, `ruleUrl` | D-2, D-3, D-11, D-12, D-15, D-19 | FR-1, FR-11, FR-12.2; AC-1, AC-12 |
| P2 | Routing and run gates, by channel: `eligibleSuggestions`, `allFindingsForCheck`, `collectJudgements`, `decide()`, `beautyLintStore`, `judgeStore`, cascade question subsets, texts | P1; D-4 to D-7, D-19 | FR-4, FR-5, FR-6, FR-10.4; AC-4 to AC-7 |
| P3 | Pictures | P2; D-8, S-3 | FR-7; AC-8 |
| P4 | Guardrails tab | P1, P2; D-9, D-18 | FR-2, FR-3, FR-12.1; AC-2, AC-3, AC-13 |
| P5 | Models: level, Images and Decisions switches, Decisions row, chip, summary; picker; removal of the judge-only key | P1; S-2, D-10, D-16 | FR-8, FR-9, FR-10; AC-9 to AC-11 |
| P6 | Export script and pinned test (plugin) | P1 | FR-13.3; AC-15 |
| W1 | Website routes, template, index, checks, sitemap | P6 | FR-13.1, FR-13.2, FR-13.4, FR-13.5; AC-14 |
| W2 | Content and visuals, by topic, each approved | W1 | FR-13.6, FR-13.7; AC-18 |

Release (D-20): the plugin parts go live first; W1 and the pages approved so far deploy the same day, right after the hosted plugin is checked; the rest of W2 ships in batches by topic.

The website parts are done in `penpot-ai-wizard`, following its `site-structure` and `web-app-design` skills and reading `node_modules/next/dist/docs/` first (its AGENTS.md).

## 12. Changes this SRS makes to other documents and code

| Document or code | Change |
|---|---|
| SRS-15 FR-10.1, FR-10.2, FR-23.2 to FR-23.6 | Replaced by FR-2, FR-3, FR-5.2: no master, no sub-switches, no "Show findings…" or "Show hints", no Reset. Per-rule Show and Suggest become per-level Show me and Send to agent |
| SRS-15 FR-8.2, FR-23.5 (the log table, Copy report, Reset) | Removed from the tab and not moved anywhere (D-9). FR-8.1's counting is unchanged. FR-8.4 (defaults from the counts) has no reader until a later SRS redesigns activity |
| SRS-15 FR-21.3, FR-21.4, FR-21.10, FR-21.11 | Channel A eligibility reads the per-level Send switch and the type (FR-5.1); the review sends open findings marked End of turn, resent ones included (FR-5.3, D-7); a picture always goes with findings (FR-7); `beauty-check` keeps FR-21.11 (every finding, hints included, D-14 stands), with "the rule and its type are on" in place of the master and Suggest switches (FR-5.9, D-6) |
| SRS-15 Quint model `specs/quint/srs15_guardrails.qnt` | `masterOn` and `reviewOn` are replaced by the type switch and per-key End switches; channel C is gated by "rule on", not by Send (D-6); `G_NO_RESEND` and `inv_noResend` are dropped for findings still open (D-7). To be updated with the SRS-15 document when SRS-20 is accepted; until then `test:formal:srs15` keeps checking SRS-15 as built |
| SRS-16 FR-2.2, FR-11.1 to FR-11.7, FR-9.2, FR-5.3 | No Design judge group; the judge is chosen in Models (FR-9); Jev only with OpenRouter as the primary provider (amends FR-11.3, FR-11.4); no judge-only key; "Judge in the review" and "Include unsure judgements" become End of turn and Hint switches; `beauty-judge` gives unsure judgements whenever its rule is on (FR-5.9, D-6); `promoted` becomes the Warning routing of FR-5.6 and the confirmed Warnings of B-5, B-7, B-8, B-10 (D-19); the Opinion type is on by default (amends D-3a, D-1); same-family note moves to the website (FR-9.8, amends FR-11.6 and D-11) |
| SRS-16 Quint model `specs/quint/srs16_judge_cascade.qnt` | `masterOn and judgeOn` becomes the FR-6.1 gate; the model is otherwise unchanged (the cascade itself does not change) |
| SRS-16 S-2 | Also runs one subset request and compares it with the full set (D-4). It no longer gates the Opinion default (D-1) |
| SRS-17 FR-12.2 | The "Quality" heading goes; Q rules are in the six topic groups (Appendix A, D-12) |
| SRS-4 FR-1.2, FR-6.2 | Provider cards list Decisions; images off is a switch with its own message |
| SRS-4 Quint model `srs4_ai_setup.qnt` | Unchanged in substance (Decisions is not part of setup completeness); a note that the decision model is reset with the other selections on a provider change |
| SRS-7 FR-1.2, FR-1.3, FR-2.1, FR-4.5 | Levels can be off; the start level replaces Low; titles use the start level |
| SRS-7 Quint model `srs7_intelligence_levels.qnt` | `inv_lowUnlessChosen` becomes "the lowest level that is on unless chosen"; SRS-20's `inv_startLowest` and `inv_pickerOn` state it. To be updated with SRS-7 when SRS-20 is accepted |
| SRS-11 FR-7.2 | The deny list of `checkContent.mjs` gains "proposed" and "planned"; new checks for the rule pages and the sibling-repo export check (FR-13.5, D-14) |
| SRS-11 FR-9.1 | Holds: the plugin goes live before the website, the same day (D-20) |
| `src/stores/settingsStore.js` | `$guardrailsV2`, migration, new Models atoms; `judgeEnabled`, `judgeOnlyProvider`, `checkJudgeKey`, `setJudgeModel`, `setRuleSwitch`, `resetGuardrailRules`, `activeRuleIds` replaced |
| `src/utils/beautySuggestions.js`, `src/utils/judgeBlock.js`, `src/stores/beautyReview.js`, `src/stores/beautyLintStore.js`, `src/stores/judgeStore.js`, `src/utils/judgeCascade.js`, `src/assets/tools/beautyTools.js`, `src/assets/tools/judgeTools.js`, `src/stores/conversationActionsStore.js`, `src/stores/turnBudget.js` | FR-5 to FR-7, FR-10 |
| `src/utils/decisionClient.js`, `src/assets/judgeQuestions.js` | `judgeRoute` one route per judge (FR-10.3); `DECISION_MODELS` (FR-9.3); the OpenAI slug stays `gpt-6-luna` (D-10) |
| `src/stores/aiSetupLogic.js`, `src/components/LeftSidebar/SettingsForm/*`, `src/components/Chat/Footer/LevelPicker.jsx` | FR-8, FR-9 |
| `src/components/SettingsPanel/Guardrails/*` | New tab (FR-2, FR-3, FR-12); `JudgeGroup.jsx`, `RuleTable.jsx`, `BeautyLogTable.jsx` removed (D-9 for the last) |
| `src/stores/beautyLog.js`, `src/utils/judgeLog.js` | No change (D-9): they keep counting; nothing in the panel shows the counts until the activity SRS |
| `src/assets/openaiPrices.js` | A Luna Decisions entry only if S-1 finds that decisions report output tokens (§8.1) |
| Tests to update or replace | `src/components/SettingsPanel/Guardrails/__tests__/Guardrails.test.jsx`, `JudgeGroup.test.jsx` (removed with the group); `src/utils/__tests__/judgeSettingsView.test.js` (removed with the module); `src/stores/__tests__/guardrailsSettings.test.js`, `settingsStore.judgeKey.test.js`, `settingsStore.aiSetup.test.js` (judge key action), `aiSetupLogic.test.js`; `src/components/Chat/Footer/__tests__/LevelPicker.test.jsx`, `BeautyRow.test.jsx`; `src/utils/__tests__/beautySuggestions.test.js`, `beautySuggestions.model.test.js`, `judgeBlock.test.js`, `judgeBlock.model.test.js`; `src/stores/__tests__/beautyLintStore.test.js`, `beautyReview.test.js`, `beautyReview.model.test.js`, `beautyReview.judge.test.js`, `judgeChannels.model.test.js`, `judgeStore.log.test.js`, `srs15.reviewTurn.test.js`; `src/assets/tools/__tests__/beautyTools.test.js`, `judgeTools.test.js`; `src/assets/__tests__/srs15.review.integration.test.js`; `src/plugin/__tests__/beautyQuality.test.js` (reads the rule table). The SettingsForm has no component test today: AC-10 adds one |
| `scripts/checkTraceability.js` | No change: it checks SRS-3 §12 only, so SRS-20's ACs are not machine-traced. If SRS-20's ACs should be, the script needs an SRS list and its tests need `@covers SRS-20 AC-n` (the script already skips ids qualified by another SRS, line 42) |
| `README.md` | No change needed (`check:readme` passes; README does not mention Guardrails) |
| `package.json` | `test:formal:srs20`, added to `test:formal` (done with this document) |
| Website `penpot-ai-wizard` | `app/guardrails/…`, `content/guardrails/…`, `public/img/guardrails/…`, `components/guardrails/…`, `app/sitemap.js`, `components/SiteNav.jsx`, `scripts/checkContent.mjs` (FR-13) |

The SRS-4, SRS-7, SRS-11, SRS-15, SRS-16 and SRS-17 documents are not edited yet; they are updated when this SRS is accepted.

## Appendix A: the 35 rules

Defaults: **S** Show me, **A** Send to agent, **E** End of turn, for each reported level (W warning, H hint, I issue; "W (confirmed)" is the Warning an opinion confirms, D-19). Only reported levels are listed and shown (D-3). Show me is locked off for Opinion rules and confirmed Warnings. Lint defaults come from `BEAUTY_RULES` (`show`, `suggest`); a confirmed Warning's Send is the rule's Suggest; Opinion defaults from SRS-16's defaults (unsure judgements included). Topics are decided (D-12): the mock's Layout is split into Spacing and Composition. The mock placed Uneven spacing and Related elements together in Layout (now Spacing), Off centre, Balance and Focal point in Layout (now Composition), Low contrast and Unreadable text in Readability, Colour harmony and Colours work together in Colour, Text that does not fit and Broken layout in Finish.

| # | Id | Slug | Type | Topic | Name | Reports | Defaults |
|---|---|---|---|---|---|---|---|
| 1 | B-3 | b-3 | Lint | Spacing | Uneven spacing | W | W: S A |
| 2 | B-6 | b-6 | Lint | Spacing | Grouping | W, H | W: S A; H: S |
| 3 | Q-1 | q-1 | Lint | Spacing | Side margins | W, H | W: S A; H: S |
| 4 | Q-2 | q-2 | Lint | Spacing | Too close to the edge | W | W: S A |
| 5 | Q-3 | q-3 | Lint | Spacing | Empty space | W | W: S A |
| 6 | Q-4 | q-4 | Lint | Spacing | Spacing rhythm | H | H: S |
| 7 | Q-5 | q-5 | Lint | Spacing | Crowded neighbours | W | W: S A |
| 8 | J:proximity | j-proximity | Opinion | Spacing | Related items apart | W, H | W: A; H: A |
| 9 | B-1 | b-1 | Lint | Composition | Off centre | W | W: S A |
| 10 | B-2 | b-2 | Lint | Composition | Nearly aligned | W | W: S A |
| 11 | B-7 | b-7 | Lint | Composition | Balance | W (confirmed), H | W: A; H: (none) |
| 12 | B-10 | b-10 | Lint | Composition | Alignment lines | W (confirmed), H | W: A; H: S |
| 13 | B-10T | b-10t | Lint | Composition | Rule of thirds | H | H: (none) |
| 14 | J:structure | j-structure | Opinion | Composition | Unclear structure | W, H | W: A; H: A |
| 15 | J:pragnanz | j-pragnanz | Opinion | Composition | Hard to read at a glance | W, H | W: A; H: A |
| 16 | J:focal_point | j-focal-point | Opinion | Composition | No focal point | W, H | W: A; H: A |
| 17 | B-4 | b-4 | Lint | Readability | Low contrast | W | W: S A |
| 18 | B-5 | b-5 | Lint | Readability | Type sizes too close | W (confirmed), H | W: A; H: S |
| 19 | Q-9 | q-9 | Lint | Readability | Small targets and text | W, H | W: S A; H: S |
| 20 | J:unreadable | j-unreadable | Opinion | Readability | Unreadable text | I, H | I: A; H: A |
| 21 | J:figure_ground | j-figure-ground | Opinion | Readability | Blends into the background | W, H | W: A; H: A |
| 22 | B-8 | b-8 | Lint | Colour | Colour harmony | W (confirmed), H | W: A; H: S |
| 23 | J:clash | j-clash | Opinion | Colour | Colours clash | I, H | I: A; H: A |
| 24 | J:colour | j-colour | Opinion | Colour | Mismatched colours | W, H | W: A; H: A |
| 25 | B-9 | b-9 | Lint | Consistency | Near-duplicate values | W, H | W: S A; H: S |
| 26 | B-11 | b-11 | Lint | Consistency | Repeated parts | W | W: S A |
| 27 | Q-8 | q-8 | Lint | Consistency | Card paddings | H | H: S |
| 28 | J:similarity | j-similarity | Opinion | Consistency | Inconsistent look for the same role | W, H | W: A; H: A |
| 29 | Q-6 | q-6 | Lint | Finish | Text that does not fit | W | W: S A |
| 30 | Q-7 | q-7 | Lint | Finish | Incomplete repeats | H | H: S |
| 31 | Q-10 | q-10 | Lint | Finish | Nested corner radii | H | H: S |
| 32 | J:overlap | j-overlap | Opinion | Finish | Hidden content | I, H | I: A; H: A |
| 33 | J:broken | j-broken | Opinion | Finish | Broken layout | I, H | I: A; H: A |
| 34 | J:engagement | j-engagement | Opinion | Finish | Generic look | W, H | W: A; H: A |
| 35 | J:craft | j-craft | Opinion | Finish | Rough details | W, H | W: A; H: A |

Totals: Spacing 8 (7 Lint, 1 Opinion), Composition 8 (5, 3), Readability 5 (3, 2), Colour 3 (1, 2), Consistency 4 (3, 1), Finish 7 (3, 4); 35 rules, 22 Lint and 13 Opinion. Checked against `BEAUTY_RULES` (22 entries, B-10T included, `src/utils/beautyRulesInfo.js`) and the 4 breakers and 9 pairs of `QUESTION_SET`. Reported levels: 30 Lint (14 rules with one level, 4 with Warning and Hint, 4 with a confirmed Warning and Hint) and 26 Opinion, 56 in all; the 14 one-level rules have no expand arrow. Opinion names for pairs and breakers are new; they follow the wording tables in `judgeBlock.js:41-58` and the mock where it named them. End of turn is off for every rule by default.
