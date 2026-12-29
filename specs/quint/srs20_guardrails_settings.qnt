// SRS-20 v0.3: the Guardrails / Models redesign. Per-rule, per-level settings (Show me / Send to
// agent / End of turn) for Lint and Opinion rules, rule types with an On switch, a Decisions model
// row in Models that follows the primary provider, on/off switches for the text levels, and the
// migration from the SRS-15 / SRS-16 `$guardrails` settings.
//
// v0.2 (decisions of 2026-12-20):
//   D-6  routing is split by channel. Channel A (while drawing) follows the (rule, level) Send
//        switch; channel C (on request: beauty-check, beauty-judge) gives every open finding of a
//        rule that is on (type on and some live switch on), at every level the rule reports, hints
//        included, whatever the Send switches say; End of turn follows the End switch.
//   D-3  levels a rule does not report are hidden: they have no switch (the model already had none).
//   D-5, D-19  a hint-only lint rule with a J-3 check (B-5, B-7, B-8, B-10) also reports Warning
//        when an opinion confirms the hint. Rule 2 below is such a rule. Its Warning exists only
//        while opinions can run, has live Send and End switches, and Show me locked off (changed by v0.4: live).
//
// v0.3 (as built by P2, 2026-12-21):
//   FR-5.1  channel A (while drawing, check-layout) gives lint findings only, at the lint's own level.
//        No judge runs while the agent draws: the judge's own channel 'A' is the beauty-judge tool,
//        which is on request. So an Opinion finding and a confirmed Warning (which exists only in a
//        judge run's block) reach the agent on request or at the end of the turn, never while
//        drawing; their Send switch only keeps the rule on. New guard G_DRAW_LINT; the witnesses
//        w_opinionDelivered and w_confirmedDelivered (both "while drawing") are replaced by
//        w_opinionOnRequest, w_confirmedOnRequest and w_opinionNotWhileDrawing.
//
// v0.4 (SRS-24 FR-6.8, 2026-12-25):
//   Show me is live for Opinion rules and confirmed Warnings (the lock of FR-3.6 and FR-5.2 is gone,
//   with G_SHOW_LOCK and inv_showLocked). Show me alone keeps a rule on. After the update Show me is
//   never the only switch on for those levels, so a rule that was off stays off: the migration from the
//   old settings (migVal) and the one-time change of stored v2 settings (unlockVal). New guard
//   G_KEEP_OFF, invariant inv_keepOff, the list (routeShowSpec, showListSpec), witnesses
//   w_opinionShown and w_listWithoutLint, run unlockExhaustiveTest.
//   Not covered here: the list itself (SRS-24 FR-6.5 to FR-6.7, FR-6.9), checked by unit tests.
//
// Changed by SRS-24 FR-6.8, new rules, 2026-12-26: when every older Opinion rule is off, the switches of a new rule
//   are stored off (followVal). New guard G_NEW_FOLLOW, run newFollowExhaustiveTest. The state machine keeps its
//   five rules; the new rule is checked on its own.
//
// Changed by SRS-24 FR-6.8 (v1.1), a new Hint level, 2026-12-28 (AC-35): `main_action` got a Hint level. Its stored,
//   formerly inert Hint switch of a column (Show me, Send, End) is turned off when its Warning switch of that column is
//   off, or no older Opinion rule has a Hint switch of that column on (hintVal). Guards G_HINT_FOLLOW and G_OLDER_ONLY
//   (the other new rules do not count), run hintLevelExhaustiveTest. The state machine is unchanged.
//
// Changed by SRS-24 v1.2 (FR-11.1, D-20, AC-47, AC-52), 2026-12-29: the row under the message box holds measured
//   findings only, so it exists only for a lint rule with Show me (showListSpec, inv_listLint, guard G_LIST_LINT; the
//   witness w_listWithoutLint is unreachable by design and is replaced by w_opinionShownNoList). The one-time change
//   that turns Show me on for the Hint level of the Opinion rules that run is hintShowVal (guard G_HINT_SHOW, run
//   hintShowExhaustiveTest). Like the other one-time changes it is not in the state machine, which starts from the
//   migration only.
//
// Sources the model is written against (as they are on main, 2026-12-20, and as SRS-20 changes them):
//   src/stores/settingsStore.js (GUARDRAILS_DEFAULTS, decodeGuardrails, activeRuleIds, judgeEnabled)
//   src/utils/beautySuggestions.js (eligibleSuggestions, allFindingsForCheck), src/stores/beautyReview.js (decide)
//   src/utils/judgeBlock.js (collectJudgements, promoted), src/stores/judgeStore.js (judge gate)
//   src/stores/aiSetupLogic.js (LEVELS, DEFAULT_LEVEL), src/components/Chat/Footer/LevelPicker.jsx
//   The approved mock (canvas 17432a76…, Main.dc.html, Models.dc.html).
//
// Abstractions
//   RULES 0..4: rules 0, 1 and 2 are Lint, rules 3 and 4 are Opinion (the product has 22 and 19).
//   LV 0..2: Issue, Warning, Hint. Each rule reports only some levels (REPORTS), as in the product.
//   A finding is (rule, level). Turn context (touched shapes, baseline, stale) is SRS-15's model and
//   is folded into "present": a present finding has already passed those tests. A confirmed hint
//   is modelled as the finding (2, Warning).
//   TEXT 0..3: the text levels Low, Medium, High, Ultra (0 is the cheapest, SRS-7).
//   Keys are one bit: the primary provider's key is valid or not.
//   The old settings are sampled in init (every combination is reachable; simulation samples them).
//
// The G_* vals are guards. All are true in the product model. Flipping one to false in a scratch copy
// is a non-vacuity mutant: the invariant named next to it must then be violated.
module srs20_guardrails_settings {
  val G_ROUTE_TYPE     = true  // FR-5.1: channel A gives a finding only while its rule type is on             -> inv_drawRouting
  val G_ROUTE_LEVEL    = true  // FR-5.1: channel A reads the (rule, level) Send switch, not "any level"       -> inv_drawRouting
  val G_DRAW_LINT      = true  // FR-5.1 (v0.3): channel A gives lint findings at their own level only         -> inv_drawRouting
  val G_REQ_TYPE       = true  // FR-5.9: on request, nothing of a type that is off                           -> inv_requestRouting
  val G_REQ_RULE       = true  // FR-5.9: on request, nothing of a rule that is off (every live switch off)   -> inv_requestRouting
  val G_REQ_ALL_LEVELS = true  // FR-5.9, D-6: on request every reported level, whatever Send says           -> inv_requestRouting
  val G_END_OPEN       = true  // FR-5.3: only open (not dismissed, not ignored) findings go to End of turn    -> inv_endRouting
  val G_EXTRA_IFF      = true  // FR-5.4: the extra turn happens iff a finding is marked for End of turn      -> inv_extraTurn
  val G_OPINION_GATE   = true  // FR-6.1: opinions run only with the type on, Decisions on and a valid key     -> inv_runGate
  val G_CONFIRM_GATE   = true  // FR-5.6, D-19: a confirmed Warning exists only while opinions can run        -> inv_runGate
  val G_RULE_ACTIVE    = true  // FR-6.2, D-4: a rule with every live switch off is not run                   -> inv_runGate
  val G_KEEP_OFF       = true  // SRS-24 FR-6.8: after the update Show me is never the only switch on           -> inv_keepOff
  val G_NEW_FOLLOW     = true  // SRS-24 FR-6.8: new rules start off when every old Opinion rule is off -> newFollowExhaustiveTest
  val G_HINT_FOLLOW    = true  // SRS-24 FR-6.8 (v1.1): a new Hint level never turns a rule on -> hintLevelExhaustiveTest
  val G_OLDER_ONLY     = true  // SRS-24 FR-6.8 (v1.1): the Hint switches of other new rules do not count -> hintLevelExhaustiveTest
  val G_LIST_LINT     = true  // SRS-24 FR-11.1: the row under the message box needs a lint rule with Show me -> inv_listLint
  val G_HINT_SHOW = true // SRS-24 D-20: Hint Show me is turned on only for a rule that already runs -> hintShowExhaustiveTest
  val G_UNREPORTED     = true  // FR-4.4, D-3: a level the rule does not report has no switch                  -> inv_unreportedInert
  val G_RULE_AGG       = true  // FR-3.4: a rule row's tri-state reads all its live levels                     -> inv_ruleAgg, inv_headerCompose
  val G_FILTER_ONLY    = true  // FR-3.5: a header switch acts only on the rules the filter shows              -> inv_bulkScoped
  val G_BULK_ALL       = true  // FR-3.5: a header switch sets every live level of those rules                 -> inv_bulkUniform
  val G_LAST_LEVEL     = true  // FR-8.2: the last text level that is on cannot be turned off                 -> inv_oneTextLevel
  val G_PICKER_MOVE    = true  // FR-8.3: the picker follows the start level when levels are switched          -> inv_pickerOn, inv_startLowest
  val G_RESET          = true  // FR-8.3: after a turn the picker goes back to the lowest level that is on      -> inv_startLowest
  val G_PICK_ON        = true  // FR-8.4: the picker offers only levels that are on                            -> inv_pickerOn
  val G_PROVIDER_RESET = true  // FR-9.4: another primary provider resets the decision model to Luna           -> inv_jevOpenRouter
  val G_JEV_ONLY       = true  // FR-9.3: Jev can be picked only with OpenRouter as the primary provider       -> inv_jevOpenRouter
  val G_MIGRATE_JEV    = true  // FR-11.4: OpenAI + Jev is migrated to Luna                                     -> inv_jevOpenRouter
  val G_MIG_HINTS      = true  // FR-11.2: "Include hints" off becomes Hint · Send off                         -> inv_migration
  val G_MIG_TYPE       = true  // FR-11.2: the Opinion type is on only if the master and the judge were on      -> inv_migration
  val G_MIG_CONFIRMED  = true  // FR-11.2, D-19: a confirmed Warning's End needs "Judge in the review"          -> inv_migration

  type Key = (str, int, int)   // (column, rule, level)
  type F = (int, int)          // a finding: (rule, level)
  type Old = {
    suggest: bool, showRow: bool, showHints: bool, includeHints: bool, review: bool,
    judge: bool, judgeInReview: bool, unsure: bool,
    ruleShow: int -> bool, ruleSuggest: int -> bool, judgeModel: str, provider: str,
  }
  type Delivery = { valid: bool, delivered: Set[F], expected: Set[F] }

  pure val BOOLS = Set(true, false)
  pure val RULES = 0.to(4)
  pure val LINT = 0.to(2)
  pure val LV = 0.to(2)
  pure val ISSUE = 0
  pure val WARN = 1
  pure val HINT = 2
  pure val COLS = Set("show", "send", "end")
  pure val TYPES = Set("lint", "opinion")
  pure val FILTERS = Set("all", "lint", "opinion")
  pure val TEXT = 0.to(3)
  pure val PROVS = Set("openai", "openrouter")
  pure val DECS = Set("luna", "jev")
  pure val KEYS = tuples(COLS, RULES, LV)
  // The levels each rule reports (FR-4.2, FR-4.3, D-19). Rule 0: a lint rule with warnings only
  // (B-1); rule 1: a lint rule with warnings and hints (B-6); rule 2: a hint-only lint rule with a
  // J-3 check (B-7), whose Warning is a hint the judge confirmed; rule 3: a breaker (Issue when yes,
  // Hint when unsure); rule 4: a twin pair (Warning when it fails, Hint when unsure).
  pure val REPORTS: int -> Set[int] =
    Map(0 -> Set(WARN), 1 -> Set(WARN, HINT), 2 -> Set(WARN, HINT), 3 -> Set(ISSUE, HINT), 4 -> Set(WARN, HINT))
  pure val CONFIRMED: Set[F] = Set((2, WARN))
  pure val FINDINGS = tuples(RULES, LV).filter(f => REPORTS.get(f._1).contains(f._2))

  pure def isLint(r: int): bool = LINT.contains(r)
  pure def typeOf(r: int): str = if (isLint(r)) "lint" else "opinion"
  pure def confirmed(r: int, l: int): bool = CONFIRMED.contains((r, l))
  pure def needsJudge(r: int, l: int): bool = not(isLint(r)) or confirmed(r, l)
  pure def inFilter(f: str, r: int): bool = f == "all" or (f == "lint" and isLint(r)) or (f == "opinion" and not(isLint(r)))
  pure def reported(r: int, l: int): bool = REPORTS.get(r).contains(l)
  // FR-4.4, D-3: a level the rule does not report is not shown and has no switch (G_UNREPORTED)
  pure def levelsOf(r: int): Set[int] = LV.filter(l => not(G_UNREPORTED) or reported(r, l))
  pure def liveSpec(c: str, r: int): Set[int] = LV.filter(l => reported(r, l))
  pure def minOf(s: Set[int]): int = s.fold(100, (a, b) => if (b < a) b else a)
  pure def lowestOn(lo: int -> bool): int = minOf(TEXT.filter(i => lo.get(i)))

  // ---- tri-state aggregates (FR-3.4, FR-3.5)
  pure def aggOf(vals: Set[bool]): str = if (vals == Set(true)) "on" else if (vals.contains(true)) "mixed" else "off"
  pure def compose(aggs: Set[str]): str = if (aggs == Set("on")) "on" else if (aggs == Set() or aggs == Set("off")) "off" else "mixed"
  pure def ruleAggSpec(sw: Key -> bool, c: str, r: int): str = aggOf(liveSpec(c, r).map(l => sw.get((c, r, l))))
  pure def ruleAgg(sw: Key -> bool, c: str, r: int): str =
    val ls = levelsOf(r)
    // the mutant reads one level only; with no live level it says "off"
    if (G_RULE_AGG) aggOf(ls.map(l => sw.get((c, r, l)))) else if (ls == Set()) "off" else (if (sw.get((c, r, minOf(ls)))) "on" else "off")
  pure def headerRules(c: str, f: str): Set[int] = RULES.filter(r => inFilter(f, r) and liveSpec(c, r).size() > 0)
  pure def headerAgg(sw: Key -> bool, c: str, f: str): str =
    aggOf(tuples(RULES.filter(r => inFilter(f, r)), LV).filter(t => reported(t._1, t._2))
      .map(t => sw.get((c, t._1, t._2))))
  pure def setAll(m: Key -> bool, ks: Set[Key], v: bool): Key -> bool = KEYS.mapBy(k => if (ks.contains(k)) v else m.get(k))

  // ---- routing (FR-5), split by channel (D-6)
  // The types a finding needs: its own, and for a confirmed Warning the Opinion type too.
  pure def typeOk(ty: str -> bool, f: F): bool = ty.get(typeOf(f._1)) and (not(confirmed(f._1, f._2)) or ty.get("opinion"))
  // a rule is on when one of its live switches is on, in any column and level (FR-6.2)
  pure def ruleActive(sw: Key -> bool, r: int): bool = tuples(COLS, LV).exists(t => reported(r, t._2) and sw.get((t._1, r, t._2)))
  // channel A, while drawing (FR-5.1). Only lint findings at the lint's own level (v0.3): no judge
  // runs while the agent draws, and a confirmed Warning exists only in a judge run's block.
  pure def drawable(f: F): bool = isLint(f._1) and not(confirmed(f._1, f._2))
  pure def routeDrawSpec(sw: Key -> bool, ty: str -> bool, f: F): bool = typeOk(ty, f) and sw.get(("send", f._1, f._2))
  pure def routeDraw(sw: Key -> bool, ty: str -> bool, f: F): bool = and {
    not(G_ROUTE_TYPE) or typeOk(ty, f),
    if (G_ROUTE_LEVEL) sw.get(("send", f._1, f._2)) else LV.exists(l => sw.get(("send", f._1, l))),
  }
  // channel C, on request (FR-5.9, D-6): the rule and its type are on, and the level is reported
  pure def routeReqSpec(sw: Key -> bool, ty: str -> bool, f: F): bool = typeOk(ty, f) and ruleActive(sw, f._1) and reported(f._1, f._2)
  pure def routeReq(sw: Key -> bool, ty: str -> bool, f: F): bool = and {
    not(G_REQ_TYPE) or typeOk(ty, f),
    not(G_REQ_RULE) or ruleActive(sw, f._1),
    reported(f._1, f._2),
    G_REQ_ALL_LEVELS or sw.get(("send", f._1, f._2)),
  }
  // end of turn (FR-5.3)
  pure def routeEndSpec(sw: Key -> bool, ty: str -> bool, f: F): bool = typeOk(ty, f) and sw.get(("end", f._1, f._2))

  // the list under the message box (SRS-24 FR-6.8): Show me, for both types
  pure def routeShowSpec(sw: Key -> bool, ty: str -> bool, f: F): bool = typeOk(ty, f) and sw.get(("show", f._1, f._2))
  // the row itself (SRS-24 FR-11.1): measured findings only
  pure def showListSpec(sw: Key -> bool, ty: str -> bool): bool = FINDINGS.exists(f => isLint(f._1) and routeShowSpec(sw, ty, f))
  pure def showList(sw: Key -> bool, ty: str -> bool): bool =
    FINDINGS.exists(f => (not(G_LIST_LINT) or isLint(f._1)) and routeShowSpec(sw, ty, f))

  // ---- SRS-24 FR-6.8: the one-time change of stored v2 settings. Stored settings hold no Show value for an
  // Opinion level or a confirmed Warning, so they read the new default (on, Hint off) unless switched off here.
  pure def unlockVal(m: Key -> bool, k: Key): bool =
    if (k._1 == "show" and needsJudge(k._2, k._3) and reported(k._2, k._3))
      k._3 != HINT and (not(G_KEEP_OFF) or m.get(("send", k._2, k._3)) or m.get(("end", k._2, k._3)))
    else m.get(k)

  // SRS-24 FR-6.8, new rules: one new finding rule that reports Warning and Hint; rules 3 and 4 are the older
  // Opinion rules. Its switches are (column, level). Called after unlockVal, as the store does.
  pure val NEW_KEYS = tuples(COLS, Set(WARN, HINT))
  pure val NEW_DEFAULT: (str, int) -> bool = NEW_KEYS.mapBy(k => (k._1 == "show" and k._2 == WARN) or k._1 == "send")
  pure val NEW_OFF: (str, int) -> bool = NEW_KEYS.mapBy(k => false)
  pure def oldOff(m: Key -> bool): bool = Set(3, 4).forall(r => not(ruleActive(m, r)))
  pure def followVal(m: Key -> bool, n: (str, int) -> bool, k: (str, int)): bool =
    if (G_NEW_FOLLOW and oldOff(m)) false else n.get(k)

  // ---- SRS-24 FR-6.8 (v1.1): a rule of NEW_KEYS whose Hint level is new (newHintFollows). `n` is what is stored for
  // it, the Hint part being the formerly inert value; rules 3 and 4 are the other Opinion rules (`m`).
  pure def warnOn(n: (str, int) -> bool): bool = COLS.exists(c => n.get((c, WARN)))
  // `newer`: the columns in which another new finding question has its Hint switch on
  pure def olderHintOn(m: Key -> bool, newer: Set[str], c: str): bool =
    Set(3, 4).exists(r => m.get((c, r, HINT))) or (not(G_OLDER_ONLY) and newer.contains(c))
  pure def hintVal(m: Key -> bool, newer: Set[str], n: (str, int) -> bool, k: (str, int)): bool =
    if (k._2 == HINT and G_HINT_FOLLOW and (not(n.get((k._1, WARN))) or not(olderHintOn(m, newer, k._1)))) false else n.get(k)

  // ---- migration from the SRS-15 / SRS-16 settings (FR-11)
  // What the old settings did for (column, rule, level). A confirmed hint reached the agent while
  // drawing when the master, the rule's Suggest and the judge were on (the `promoted` set let it past
  // "Include hints"); at the end of the turn only with "Judge in the review" on as well.
  pure def oldEff(o: Old, c: str, r: int, l: int): bool =
    val draw = if (confirmed(r, l)) (o.suggest and o.ruleSuggest.get(r) and o.judge)
               else if (isLint(r)) (o.suggest and o.ruleSuggest.get(r) and (l != HINT or o.includeHints))
               else (o.suggest and o.judge and (l != HINT or o.unsure))
    if (c == "show") not(needsJudge(r, l)) and o.showRow and o.ruleShow.get(r) and (l != HINT or o.showHints)
    else if (c == "send") draw
    else draw and o.review and (not(needsJudge(r, l)) or o.judgeInReview)
  pure def migVal(o: Old, c: str, r: int, l: int): bool =
    val send = if (confirmed(r, l)) (o.suggest and o.ruleSuggest.get(r))
               else if (isLint(r)) (o.suggest and o.ruleSuggest.get(r) and (l != HINT or not(G_MIG_HINTS) or o.includeHints))
               else (l != HINT or o.unsure)
    val endNeedsJudge = if (confirmed(r, l)) G_MIG_CONFIRMED else not(isLint(r))
    val end = send and o.review and (not(endNeedsJudge) or o.judgeInReview)
    if (c == "show")
      // SRS-24 FR-6.8: an Opinion level or a confirmed Warning is shown only when Send or End is on too
      if (needsJudge(r, l)) o.showRow and (isLint(r) implies o.ruleShow.get(r)) and l != HINT and (not(G_KEEP_OFF) or send or end)
      else o.showRow and o.ruleShow.get(r) and (l != HINT or o.showHints)
    else if (c == "send") send
    else end
  pure def migType(o: Old): str -> bool =
    Map("lint" -> (o.showRow or o.suggest), "opinion" -> ((o.suggest or not(G_MIG_TYPE)) and o.judge))
  pure def migDec(o: Old): str =
    if (o.judgeModel == "jev" and (o.provider == "openrouter" or not(G_MIGRATE_JEV))) "jev" else "luna"
  pure def newEff(sw: Key -> bool, ty: str -> bool, k: Key): bool = typeOk(ty, (k._2, k._3)) and sw.get(k)

  // ---- state
  var sw: Key -> bool              // the per-rule, per-level switches
  var typeOn: str -> bool          // Rule types: Lint, Opinion
  var filt: str                    // All / Lint / Opinion
  var decisionsOn: bool            // Models > Decisions
  var keyValid: bool               // the primary provider's key
  var provider: str                // the primary provider
  var decModel: str                // "luna" | "jev"
  var levelOn: int -> bool         // Models > text levels
  var picker: int                  // the chat's level picker
  var busy: bool                   // a turn is running
  var chose: bool                  // ghost: the user picked a level since the last turn ended
  var present: Set[F]              // findings the lint or the judge produced and that still hold
  var dismissed: Set[F]            // dismissed by the agent or ignored by the user
  var lastDraw: Delivery           // ghost: the last channel A delivery
  var lastReq: { valid: bool, delivered: Set[F], expected: Set[F], sendOff: Set[F] }  // ghost: the last channel C answer
  var lastEnd: { valid: bool, delivered: Set[F], expected: Set[F], extra: bool }
  var lastBulk: { valid: bool, col: str, f: str, before: Key -> bool, after: Key -> bool }
  var lastRow: { valid: bool, col: str, r: int, after: Key -> bool }
  var runBreach: bool              // ghost: a rule ran when it must not
  var old: Old                     // ghost: the settings before the migration
  var untouched: bool              // ghost: no setting changed since the migration

  action keepGuard = all { sw' = sw, typeOn' = typeOn, filt' = filt }
  action keepModels = all { decisionsOn' = decisionsOn, keyValid' = keyValid, provider' = provider, decModel' = decModel }
  action keepLevels = all { levelOn' = levelOn, picker' = picker, busy' = busy, chose' = chose }
  action keepTurn = all { present' = present, dismissed' = dismissed, lastDraw' = lastDraw, lastReq' = lastReq, lastEnd' = lastEnd, runBreach' = runBreach }
  action keepGhost = all { lastBulk' = lastBulk, lastRow' = lastRow, old' = old }

  action init = {
    nondet suggest = BOOLS.oneOf()
    nondet showRow = BOOLS.oneOf()
    nondet showHints = BOOLS.oneOf()
    nondet includeHints = BOOLS.oneOf()
    nondet review = BOOLS.oneOf()
    nondet judge = BOOLS.oneOf()
    nondet judgeInReview = BOOLS.oneOf()
    nondet unsure = BOOLS.oneOf()
    nondet rs0 = BOOLS.oneOf()
    nondet rs1 = BOOLS.oneOf()
    nondet rs2 = BOOLS.oneOf()
    nondet ss0 = BOOLS.oneOf()
    nondet ss1 = BOOLS.oneOf()
    nondet ss2 = BOOLS.oneOf()
    nondet jm = DECS.oneOf()
    nondet p = PROVS.oneOf()
    val o: Old = {
      suggest: suggest, showRow: showRow, showHints: showHints, includeHints: includeHints, review: review,
      judge: judge, judgeInReview: judgeInReview, unsure: unsure,
      ruleShow: Map(0 -> rs0, 1 -> rs1, 2 -> rs2, 3 -> false, 4 -> false),
      ruleSuggest: Map(0 -> ss0, 1 -> ss1, 2 -> ss2, 3 -> false, 4 -> false),
      judgeModel: jm, provider: p,
    }
    val m = KEYS.mapBy(k => migVal(o, k._1, k._2, k._3))
    all {
      sw' = m, typeOn' = migType(o), filt' = "all",
      decisionsOn' = true, keyValid' = true, provider' = p, decModel' = migDec(o),
      levelOn' = TEXT.mapBy(i => true), picker' = 0, busy' = false, chose' = false,
      present' = Set(), dismissed' = Set(),
      lastDraw' = { valid: false, delivered: Set(), expected: Set() },
      lastReq' = { valid: false, delivered: Set(), expected: Set(), sendOff: Set() },
      lastEnd' = { valid: false, delivered: Set(), expected: Set(), extra: false },
      lastBulk' = { valid: false, col: "send", f: "all", before: m, after: m },
      lastRow' = { valid: false, col: "send", r: 0, after: m },
      runBreach' = false, old' = o, untouched' = true,
    }
  }

  // ---- Guardrails tab (FR-2, FR-3)
  action toggleType = {
    nondet t = TYPES.oneOf()
    all {
      typeOn' = typeOn.set(t, not(typeOn.get(t))), sw' = sw, filt' = filt, untouched' = false,
      keepModels, keepLevels, keepTurn, keepGhost,
    }
  }
  action setFilter = {
    nondet f = FILTERS.oneOf()
    all { filt' = f, sw' = sw, typeOn' = typeOn, untouched' = untouched, keepModels, keepLevels, keepTurn, keepGhost }
  }
  action toggleLevel = {
    nondet k = KEYS.oneOf()
    all {
      sw' = if (not(levelsOf(k._2).contains(k._3))) sw else sw.set(k, not(sw.get(k))),
      typeOn' = typeOn, filt' = filt, untouched' = false,
      keepModels, keepLevels, keepTurn, keepGhost,
    }
  }
  action clickRow = {
    nondet c = COLS.oneOf()
    nondet r = RULES.oneOf()
    val ks = levelsOf(r).map(l => (c, r, l))
    val v = not(ruleAgg(sw, c, r) == "on")
    val after = setAll(sw, ks, v)
    all {
      sw' = after, typeOn' = typeOn, filt' = filt, untouched' = false,
      lastRow' = { valid: true, col: c, r: r, after: after },
      lastBulk' = lastBulk, old' = old,
      keepModels, keepLevels, keepTurn,
    }
  }
  action clickHeader = {
    nondet c = COLS.oneOf()
    val rs = RULES.filter(r => not(G_FILTER_ONLY) or inFilter(filt, r))
    val ls = if (G_BULK_ALL) LV else Set(WARN)
    val ks = tuples(rs, ls).filter(t => levelsOf(t._1).contains(t._2)).map(t => (c, t._1, t._2))
    val v = not(headerAgg(sw, c, filt) == "on")
    val after = setAll(sw, ks, v)
    all {
      sw' = after, typeOn' = typeOn, filt' = filt, untouched' = false,
      lastBulk' = { valid: true, col: c, f: filt, before: sw, after: after },
      lastRow' = lastRow, old' = old,
      keepModels, keepLevels, keepTurn,
    }
  }

  // ---- Models tab (FR-8, FR-9)
  action toggleDecisions = all {
    decisionsOn' = not(decisionsOn), keyValid' = keyValid, provider' = provider, decModel' = decModel,
    keepGuard, keepLevels, keepTurn, keepGhost, untouched' = false,
  }
  action flipKey = all {
    keyValid' = not(keyValid), decisionsOn' = decisionsOn, provider' = provider, decModel' = decModel,
    keepGuard, keepLevels, keepTurn, keepGhost, untouched' = false,
  }
  action chooseProvider = {
    nondet p = PROVS.oneOf()
    all {
      p != provider, provider' = p,
      decModel' = if (G_PROVIDER_RESET) "luna" else decModel,
      decisionsOn' = decisionsOn, keyValid' = keyValid,
      keepGuard, keepLevels, keepTurn, keepGhost, untouched' = false,
    }
  }
  action pickDecisionModel = {
    nondet d = DECS.oneOf()
    all {
      not(G_JEV_ONLY) or d == "luna" or provider == "openrouter",
      decModel' = d, decisionsOn' = decisionsOn, keyValid' = keyValid, provider' = provider,
      keepGuard, keepLevels, keepTurn, keepGhost, untouched' = false,
    }
  }
  action toggleTextLevel = {
    nondet i = TEXT.oneOf()
    val count = TEXT.filter(x => levelOn.get(x)).size()
    val refuse = G_LAST_LEVEL and levelOn.get(i) and count == 1
    val lo = if (refuse) levelOn else levelOn.set(i, not(levelOn.get(i)))
    val move = not(busy) and G_PICKER_MOVE and (not(lo.get(picker)) or not(chose))
    all {
      levelOn' = lo,
      picker' = if (move) lowestOn(lo) else picker,
      chose' = if (not(busy) and not(lo.get(picker))) false else chose,
      busy' = busy,
      keepGuard, keepModels, keepTurn, keepGhost, untouched' = untouched,
    }
  }
  action pickLevel = {
    nondet i = TEXT.oneOf()
    all {
      not(busy), not(G_PICK_ON) or levelOn.get(i),
      picker' = i, chose' = true, levelOn' = levelOn, busy' = busy,
      keepGuard, keepModels, keepTurn, keepGhost, untouched' = untouched,
    }
  }

  // ---- a turn (FR-5, FR-6)
  action userSends = all {
    not(busy), busy' = true, levelOn' = levelOn, picker' = picker, chose' = chose,
    keepGuard, keepModels, keepTurn, keepGhost, untouched' = untouched,
  }
  action produce = {
    nondet f = FINDINGS.oneOf()
    val r = f._1
    val opinionsRun = typeOn.get("opinion") and decisionsOn and keyValid
    val ok = typeOn.get(typeOf(r)) and ruleActive(sw, r) and (not(needsJudge(r, f._2)) or opinionsRun)
    val allowed = and {
      not(G_RULE_ACTIVE) or (typeOn.get(typeOf(r)) and ruleActive(sw, r)),
      isLint(r) or not(G_OPINION_GATE) or opinionsRun,
      not(confirmed(r, f._2)) or not(G_CONFIRM_GATE) or opinionsRun,
    }
    all {
      busy, allowed,
      present' = present.union(Set(f)), dismissed' = dismissed.exclude(Set(f)),
      runBreach' = (runBreach or not(ok)),
      lastDraw' = lastDraw, lastReq' = lastReq, lastEnd' = lastEnd,
      keepGuard, keepModels, keepLevels, keepGhost, untouched' = untouched,
    }
  }
  action deliverWhileDrawing = all {
    busy,
    val open = present.filter(f => not(dismissed.contains(f)))
    lastDraw' = {
      valid: true,
      delivered: open.filter(f => (not(G_DRAW_LINT) or drawable(f)) and routeDraw(sw, typeOn, f)),
      expected: open.filter(f => drawable(f) and routeDrawSpec(sw, typeOn, f)),
    },
    present' = present, dismissed' = dismissed, lastReq' = lastReq, lastEnd' = lastEnd, runBreach' = runBreach,
    keepGuard, keepModels, keepLevels, keepGhost, untouched' = untouched,
  }
  // channel C: the agent calls beauty-check or beauty-judge (D-6)
  action deliverOnRequest = all {
    busy,
    val open = present.filter(f => not(dismissed.contains(f)))
    val delivered = open.filter(f => routeReq(sw, typeOn, f))
    lastReq' = {
      valid: true,
      delivered: delivered,
      expected: open.filter(f => routeReqSpec(sw, typeOn, f)),
      sendOff: delivered.filter(f => not(sw.get(("send", f._1, f._2)))),
    },
    present' = present, dismissed' = dismissed, lastDraw' = lastDraw, lastEnd' = lastEnd, runBreach' = runBreach,
    keepGuard, keepModels, keepLevels, keepGhost, untouched' = untouched,
  }
  action dismissOrFix = {
    nondet f = FINDINGS.oneOf()
    nondet fixed = BOOLS.oneOf()
    all {
      present.contains(f),
      present' = if (fixed) present.exclude(Set(f)) else present,
      dismissed' = if (fixed) dismissed else dismissed.union(Set(f)),
      lastDraw' = lastDraw, lastReq' = lastReq, lastEnd' = lastEnd, runBreach' = runBreach,
      keepGuard, keepModels, keepLevels, keepGhost, untouched' = untouched,
    }
  }
  action turnEnds = all {
    busy,
    val open = present.filter(f => not(dismissed.contains(f)))
    val cand = if (G_END_OPEN) open else present
    val delivered = cand.filter(f => routeEndSpec(sw, typeOn, f))
    val expected = open.filter(f => routeEndSpec(sw, typeOn, f))
    lastEnd' = {
      valid: true, delivered: delivered, expected: expected,
      extra: if (G_EXTRA_IFF) delivered.size() > 0 else open.size() > 0,
    },
    busy' = false, levelOn' = levelOn,
    picker' = if (G_RESET) lowestOn(levelOn) else picker,
    chose' = false,
    present' = present, dismissed' = dismissed, lastDraw' = lastDraw, lastReq' = lastReq, runBreach' = runBreach,
    keepGuard, keepModels, keepGhost, untouched' = untouched,
  }

  action step = any {
    toggleType, setFilter, toggleLevel, clickRow, clickHeader,
    toggleDecisions, flipKey, chooseProvider, pickDecisionModel, toggleTextLevel, pickLevel,
    userSends, produce, deliverWhileDrawing, deliverOnRequest, dismissOrFix, turnEnds,
  }

  // ---- invariants
  // FR-5.1: channel A gives a finding iff it is a lint finding at the lint's own level, its type is on
  // and its (rule, level) Send is on.
  val inv_drawRouting = lastDraw.valid implies lastDraw.delivered == lastDraw.expected
  // FR-5.9 (D-6): channel C gives a finding iff its type and its rule are on and the rule reports its level.
  val inv_requestRouting = lastReq.valid implies lastReq.delivered == lastReq.expected
  // FR-5.3: at the end of the turn, a finding is in the message iff it is open, its type is on and its End is on.
  val inv_endRouting = lastEnd.valid implies lastEnd.delivered == lastEnd.expected
  // FR-5.4: the extra turn happens iff at least one open finding is marked for End of turn.
  val inv_extraTurn = lastEnd.valid implies (lastEnd.extra == (lastEnd.expected.size() > 0))
  // FR-6.1, FR-6.2, FR-5.6: no rule runs with its type off or every live switch off; no opinion and
  // no confirmed Warning without the Opinion type, Decisions and a key.
  val inv_runGate = not(runBreach)
  // SRS-24 FR-6.8: right after the update Show me is never the only switch of an Opinion level or a confirmed Warning.
  val inv_keepOff = untouched implies KEYS.filter(k => k._1 == "show" and needsJudge(k._2, k._3) and reported(k._2, k._3))
    .forall(k => sw.get(k) implies (sw.get(("send", k._2, k._3)) or sw.get(("end", k._2, k._3))))
  // FR-3.4: a rule row's control is on iff every live level is on, off iff none is.
  val inv_ruleAgg = tuples(COLS, RULES).forall(t => liveSpec(t._1, t._2).size() > 0 implies and {
    (ruleAgg(sw, t._1, t._2) == "on") == liveSpec(t._1, t._2).forall(l => sw.get((t._1, t._2, l))),
    (ruleAgg(sw, t._1, t._2) == "off") == liveSpec(t._1, t._2).forall(l => not(sw.get((t._1, t._2, l)))),
  })
  // FR-3.5: a header's control agrees with the rule rows under it.
  val inv_headerCompose = COLS.forall(c =>
    headerAgg(sw, c, filt) == compose(headerRules(c, filt).map(r => ruleAgg(sw, c, r))))
  // FR-3.5: a header click changes only its column and only rules the filter shows.
  val inv_bulkScoped = lastBulk.valid implies KEYS.forall(k =>
    (k._1 != lastBulk.col or not(inFilter(lastBulk.f, k._2))) implies lastBulk.before.get(k) == lastBulk.after.get(k))
  // FR-3.5: after a header click the column, over the filtered rules, is all on or all off.
  val inv_bulkUniform = lastBulk.valid implies headerAgg(lastBulk.after, lastBulk.col, lastBulk.f) != "mixed"
  // FR-3.4: after a row click every live level of that rule matches.
  val inv_rowUniform = (lastRow.valid and liveSpec(lastRow.col, lastRow.r).size() > 0) implies
    ruleAggSpec(lastRow.after, lastRow.col, lastRow.r) != "mixed"
  // FR-8.2: at least one text level is on.
  val inv_oneTextLevel = TEXT.exists(i => levelOn.get(i))
  // FR-8.3, FR-8.4: between turns the picker is on a level that is on, and it is the lowest one unless the user chose.
  val inv_pickerOn = not(busy) implies levelOn.get(picker)
  val inv_startLowest = (not(busy) and not(chose)) implies picker == lowestOn(levelOn)
  // FR-9.3, FR-9.4, FR-11.4: Jev only with OpenRouter as the primary provider.
  val inv_jevOpenRouter = decModel == "jev" implies provider == "openrouter"
  // FR-11.2, FR-11.3: right after the migration, every (column, rule, level) behaves as before.
  // SRS-24 FR-6.8: except Show me on an Opinion level or a confirmed Warning, which the old settings never showed.
  val inv_migration = untouched implies KEYS.filter(k => reported(k._2, k._3) and not(k._1 == "show" and needsJudge(k._2, k._3)))
    .forall(k => newEff(sw, typeOn, k) == oldEff(old, k._1, k._2, k._3))
  // FR-4.4, D-3: the switches of a level a rule does not report never change (they keep the migrated or default value).
  val inv_unreportedInert = KEYS.filter(k => not(reported(k._2, k._3))).forall(k => sw.get(k) == migVal(old, k._1, k._2, k._3))

  // SRS-24 FR-11.1, AC-47: the row under the message box exists only for measured findings.
  val inv_listLint = showList(sw, typeOn) == showListSpec(sw, typeOn) and (showList(sw, typeOn) implies typeOn.get("lint"))

  val all_inv = and {
    inv_listLint,
    inv_drawRouting, inv_requestRouting, inv_endRouting, inv_extraTurn, inv_runGate, inv_keepOff,
    inv_ruleAgg, inv_headerCompose, inv_bulkScoped, inv_bulkUniform, inv_rowUniform,
    inv_oneTextLevel, inv_pickerOn, inv_startLowest, inv_jevOpenRouter, inv_migration, inv_unreportedInert,
  }

  // ---- witnesses (expected to be violated: the state is reachable)
  val w_extraTurn = not(lastEnd.valid and lastEnd.extra)
  val w_openButNoExtra = not(lastEnd.valid and not(lastEnd.extra) and present.exists(f => not(dismissed.contains(f))))
  // v0.3: an opinion reaches the agent on request (beauty-judge)
  val w_opinionOnRequest = not(lastReq.valid and lastReq.delivered.exists(f => not(isLint(f._1))))
  // v0.3, FR-5.1: an open opinion with Send on is held back while drawing while a lint finding is given
  val w_opinionNotWhileDrawing = not(lastDraw.valid and lastDraw.delivered.size() > 0 and
    present.exists(f => not(isLint(f._1)) and not(dismissed.contains(f)) and typeOk(typeOn, f) and sw.get(("send", f._1, f._2))))
  val w_hintHeldBack = not(lastDraw.valid and present.exists(f => f._2 == HINT and not(dismissed.contains(f))) and
    not(lastDraw.delivered.exists(f => f._2 == HINT)) and lastDraw.delivered.size() > 0)
  // D-6: on request a hint is given although its Send switch is off
  val w_hintOnRequest = not(lastReq.valid and lastReq.sendOff.exists(f => f._2 == HINT))
  // D-6: on request an open finding of a rule that is off is held back while others are given
  val w_ruleOffOnRequest = not(lastReq.valid and lastReq.delivered.size() > 0 and
    present.exists(f => not(dismissed.contains(f)) and not(ruleActive(sw, f._1))))
  // D-5, D-19: a confirmed Warning reaches the agent (v0.3: on request, in the judge run's block)
  val w_confirmedOnRequest = not(lastReq.valid and lastReq.delivered.exists(f => confirmed(f._1, f._2)))
  val w_mixedHeader = not(headerAgg(sw, "send", filt) == "mixed")
  val w_filteredBulk = not(lastBulk.valid and lastBulk.f != "all" and lastBulk.before != lastBulk.after)
  val w_jev = not(decModel == "jev")
  val w_jevMigratedToLuna = not(untouched and old.judgeModel == "jev" and old.provider == "openai")
  val w_startNotLow = not(not(busy) and lowestOn(levelOn) != 0)
  val w_opinionOnAfterMigration = not(untouched and typeOn.get("opinion"))
  // SRS-24 FR-6.8: an Opinion rule has Show me on after the update. FR-11.1: an opinion is shown (in the chat) while
  // there is no row
  val w_opinionShown = not(untouched and KEYS.exists(k => k._1 == "show" and not(isLint(k._2)) and sw.get(k)))
  val w_opinionShownNoList = not(not(showList(sw, typeOn)) and FINDINGS.exists(f => not(isLint(f._1)) and routeShowSpec(sw, typeOn, f)))

  // ---- exhaustive check of the migration (FR-11.2 to FR-11.4), run with `quint test`.
  // Every one of the 2^14 combinations of the old switches (8 globals, Show and Suggest of the three
  // lint rules), for both old judges and both providers: 65,536 old states.
  pure val ALL_OLD: Set[Old] =
    tuples(BOOLS, BOOLS, BOOLS, BOOLS, BOOLS, BOOLS, BOOLS, BOOLS).map(g =>
      tuples(BOOLS, BOOLS, BOOLS, BOOLS, BOOLS, BOOLS, DECS, PROVS).map(t => {
        suggest: g._1, showRow: g._2, showHints: g._3, includeHints: g._4, review: g._5,
        judge: g._6, judgeInReview: g._7, unsure: g._8,
        ruleShow: Map(0 -> t._1, 1 -> t._2, 2 -> t._3, 3 -> false, 4 -> false),
        ruleSuggest: Map(0 -> t._4, 1 -> t._5, 2 -> t._6, 3 -> false, 4 -> false),
        judgeModel: t._7, provider: t._8,
      })).flatten()
  pure def migratedOk(o: Old): bool =
    val m = KEYS.mapBy(k => migVal(o, k._1, k._2, k._3))
    val ty = migType(o)
    and {
      KEYS.filter(k => reported(k._2, k._3) and not(k._1 == "show" and needsJudge(k._2, k._3)))
        .forall(k => newEff(m, ty, k) == oldEff(o, k._1, k._2, k._3)),
      KEYS.filter(k => k._1 == "show" and needsJudge(k._2, k._3) and reported(k._2, k._3))
        .forall(k => m.get(k) implies (m.get(("send", k._2, k._3)) or m.get(("end", k._2, k._3)))),
      migDec(o) == "jev" implies o.provider == "openrouter",
      (o.judgeModel == "jev" and o.provider == "openrouter") implies migDec(o) == "jev",
    }
  run migrationExhaustiveTest = all { assert(ALL_OLD.size() == 65536), assert(ALL_OLD.forall(o => migratedOk(o))) }

  // ---- exhaustive check of the one-time change (SRS-24 FR-6.8, AC-16), run with `quint test`: rules 2, 3 and 4,
  // all 64 assignments of Send and End over the three levels, every judged Show off before the update.
  pure def beforeSw(r: int, g: (bool, bool, bool, bool, bool, bool)): Key -> bool =
    KEYS.mapBy(k => if (k._2 != r) false
      else if (k._1 == "send") (if (k._3 == ISSUE) g._1 else if (k._3 == WARN) g._2 else g._3)
      else if (k._1 == "end") (if (k._3 == ISSUE) g._4 else if (k._3 == WARN) g._5 else g._6)
      else false)
  pure def unlockOk(r: int, g: (bool, bool, bool, bool, bool, bool)): bool =
    val before = beforeSw(r, g)
    val after = KEYS.mapBy(k => unlockVal(before, k))
    and {
      ruleActive(after, r) == ruleActive(before, r),
      LV.forall(l => after.get(("end", r, l)) == before.get(("end", r, l))),
      LV.filter(l => l != HINT and needsJudge(r, l) and reported(r, l) and (before.get(("send", r, l)) or before.get(("end", r, l))))
        .forall(l => after.get(("show", r, l))),
    }
  // all 4,096 assignments of the 12 reported switches of rules 3 and 4, with the new rule at its defaults and all off
  pure val OLD_SWITCHES: Set[Key] = KEYS.filter(k => (k._2 == 3 or k._2 == 4) and reported(k._2, k._3))
  pure def followOk(on: Set[Key], n: (str, int) -> bool): bool =
    val m = KEYS.mapBy(k => on.contains(k))
    val after = NEW_KEYS.mapBy(k => followVal(m, n, k))
    and {
      oldOff(m) implies NEW_KEYS.forall(k => not(after.get(k))),
      not(oldOff(m)) implies after == n,
      NEW_KEYS.mapBy(k => followVal(m, after, k)) == after,
    }
  run newFollowExhaustiveTest = all {
    assert(OLD_SWITCHES.size() == 12),
    assert(OLD_SWITCHES.powerset().forall(on => followOk(on, NEW_DEFAULT) and followOk(on, NEW_OFF))),
  }

  pure val HINT_SWITCHES: Set[Key] = KEYS.filter(k => (k._2 == 3 or k._2 == 4) and k._3 == HINT and reported(k._2, k._3))
  pure def hintOk(on: Set[Key], newer: Set[str], nOn: Set[(str, int)]): bool =
    val m = KEYS.mapBy(k => on.contains(k))
    val n = NEW_KEYS.mapBy(k => nOn.contains(k))
    val after = NEW_KEYS.mapBy(k => hintVal(m, newer, n, k))
    and {
      NEW_KEYS.filter(k => k._2 == WARN).forall(k => after.get(k) == n.get(k)),
      NEW_KEYS.forall(k => after.get(k) implies n.get(k)),
      // per column: the route asks the rule after the change exactly when its Warning switch was on (End included)
      COLS.forall(c => (after.get((c, WARN)) or after.get((c, HINT))) == n.get((c, WARN))),
      // per column: the Hint stays only with the Warning on and an older Opinion Hint on
      COLS.forall(c => after.get((c, HINT))
        == (n.get((c, HINT)) and n.get((c, WARN)) and Set(3, 4).exists(r => m.get((c, r, HINT))))),
      NEW_KEYS.mapBy(k => hintVal(m, newer, after, k)) == after,
    }
  run hintLevelExhaustiveTest = all {
    assert(HINT_SWITCHES.size() == 6 and NEW_KEYS.size() == 6),
    assert(HINT_SWITCHES.powerset().forall(on => NEW_KEYS.powerset().forall(nOn =>
      Set(Set(), COLS).forall(newer => hintOk(on, newer, nOn))))),
  }

  run unlockExhaustiveTest = all {
    assert(tuples(BOOLS, BOOLS, BOOLS, BOOLS, BOOLS, BOOLS).size() == 64),
    assert(Set(2, 3, 4).forall(r => tuples(BOOLS, BOOLS, BOOLS, BOOLS, BOOLS, BOOLS).forall(g => unlockOk(r, g)))),
  }

  // ---- SRS-24 D-20: the one-time change that turns Show me on for the Hint level of every Opinion rule that runs
  // (hintShowOnce). AC-52: it asks no question that was not asked before. All 4,096 assignments of rules 3 and 4.
  pure def hintShowVal(m: Key -> bool, k: Key): bool =
    if (k._1 == "show" and k._3 == HINT and not(isLint(k._2)) and reported(k._2, HINT) and (not(G_HINT_SHOW) or ruleActive(m, k._2)))
      true
    else m.get(k)
  // the Opinion rules whose questions a route asks (askSet)
  pure def askRules(m: Key -> bool, mode: str): Set[int] =
    Set(3, 4).filter(r => ruleActive(m, r) and (mode != "end" or LV.exists(l => reported(r, l) and m.get(("end", r, l)))))
  pure def hintShowOk(on: Set[Key]): bool =
    val m = KEYS.mapBy(k => on.contains(k))
    val after = KEYS.mapBy(k => hintShowVal(m, k))
    and {
      Set("request", "end").forall(mode => askRules(after, mode) == askRules(m, mode)),
      RULES.forall(r => ruleActive(after, r) == ruleActive(m, r)),
      KEYS.forall(k => (k._1 != "show" or k._3 != HINT or isLint(k._2)) implies after.get(k) == m.get(k)),
      Set(3, 4).forall(r => after.get(("show", r, HINT)) == (m.get(("show", r, HINT)) or ruleActive(m, r))),
      KEYS.mapBy(k => hintShowVal(after, k)) == after,
    }
  run hintShowExhaustiveTest = all {
    assert(OLD_SWITCHES.size() == 12),
    assert(OLD_SWITCHES.powerset().forall(on => hintShowOk(on))),
  }
}
