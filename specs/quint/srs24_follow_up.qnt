// SRS-24 FR-1 to FR-5 and FR-9: the first request with its first-look questions, and the follow-up stage (J-5) of the judge cascade. After the SRS-16 stages have settled their
// judgements, one request asks what causes a problem the judge saw and where it is; a second one may zoom into the
// part the first one pointed at. How noticeable a problem is, is asked with the question itself (FR-4.2, §8.7).
// Sources: src/utils/judgeCascade.js (stage J-5, budget, the impact of J-1 and J-2), src/utils/judgeFollowUp.js (marks, reading the answers),
// src/assets/judgeQuestions.js (the question tables), src/stores/judgeStore.js (delivery).
//
// The G_* vals are guards. All are true in the product model. Flipping one to false in a scratch copy is the
// non-vacuity mutant: the invariant named next to it must then be violated.
//
// Abstractions: one run; seven items: 0 a breaker that stops the run, 1 to 3 screen questions (3 is one that a wireframe
// leaves out), 4 a lint warning, 5 a lint hint, 6 a first-look question, which stands for "clash" too; two marks per
// picture; SRS-16's stages are a request counter and one step that settles everything; all items of one follow-up request
// get the same answers; a real request asks about at most 3 judgements (PER_REQ is 2 here so that 3 screen problems
// exceed it); times and the cache are left out.
// What the code does since SRS-24 FR-9 that this model leaves out (FR-9.2 to FR-9.4 are G_STOP, G_BLANK, G_THIN,
// inv_noStop, inv_blank and inv_keep): a first request without breakers, its 53 questions, the merges of FR-9.7 and
// the information lines of FR-9.5, FR-9.11 and FR-9.13.
module srs24_follow_up {
  val G_ONLY_BAD   = true  // FR-1.2: only a settled problem of an opinion is followed up  -> inv_onlyBad
  val G_REQS       = true  // FR-1.4: at most MAX_FOLLOW follow-up requests per run        -> inv_budget
  val G_PER_REQ    = true  // FR-1.4: at most PER_REQ judgements per request               -> inv_perRequest
  val G_ZOOM       = true  // FR-3.6: the zoom goes only into a part that was pointed at   -> inv_zoom
  val G_SWITCH     = true  // FR-1.7: no request or delivery when off or stopped           -> inv_allowed
  val G_AGREE      = true  // FR-2.4, FR-3.4: two readings must agree, one of them sure   -> inv_agree
  val G_FROZEN     = true  // FR-3.3: a mark means the layer it was drawn on               -> inv_place
  val G_SAME       = true  // FR-3.3: no zoom when the part is no longer as J-0's tree has it -> inv_place
  val G_SURE       = true  // FR-4.4: without a valid answer the impact is "not judged"     -> inv_impact
  val G_LEVEL      = true  // FR-4.5: impact never changes a level                         -> inv_level
  val G_KEEP       = true  // FR-1.6: a failed follow-up loses no judgement                -> inv_keep
  val G_KEEP_PLACE = true  // FR-3.7: a zoom never removes or replaces a known detail      -> inv_keepPlace
  val G_SCOPE      = true  // FR-1.2: only what was asked about gets a cause or a place    -> inv_scope

  val G_STOP       = true  // FR-9.2: a first-look finding or a colour clash never ends a run -> inv_noStop
  val G_BLANK      = true  // FR-9.4: an almost empty picture gives no judgement           -> inv_blank
  val G_THIN       = true  // FR-9.4: "blank" ends the run only when the layers agree      -> inv_blank
  val G_ROUTE      = true  // FR-9.6: a route leaves out questions, never a lint finding   -> inv_route

  pure val OPINIONS = Set(0, 1, 2, 3, 6)
  pure val LINTS = 4.to(5)
  pure val ITEMS = 0.to(6)
  pure val MAX_CHECKS = 4
  pure val MAX_CONFIRM = 2
  pure val MAX_FOLLOW = 2
  pure val MAX_REQ = 10          // 1 breakers + 1 main + 4 checks + 2 confirm + 2 follow-up
  pure val PER_REQ = 2
  pure val UNKNOWN = -1          // cause unclear, place unclear, impact not judged
  pure val OTHER = 2             // the option "none of these"
  pure val WHOLE = 100           // the option "the whole of it"
  pure val MARKS = 0.to(1)

  // cSure and wSure: at least one of the two readings has a confidence of 0.8 or more (FR-2.4). Only that matters to the
  // reading, so the two confidences are one flag; AC-5 tests them one by one. iSure: the impact question got a valid
  // answer; its confidence is not used (FR-4.4, SRS-24 0.7).
  type Ans = { c1: int, c2: int, cSure: bool, w1: int, w2: int, wSure: bool, im: int, iSure: bool }
  type Detail = { cause: int, place: int, impact: int }
  type Asked = { j: int, settled: str, allowed: bool }
  type Read = { ans: Ans, d: Detail, drawnId: int }
  type Given = { j: int, level: str, allowed: bool }

  type State = {
    on: bool, inTurn: bool,
    stage: str,                  // "breakers" | "main" | "checks" | "confirm" | "settled" | "waiting" | "done" | "dropped"
    reqs: int, follows: int, maxPer: int,
    settled: int -> str,         // "none" | "bad" | "fine" | "unsure"; a lint finding is always "bad"
    everBad: Set[int],           // ghost: what the SRS-16 stages found
    into: int, items: Set[int],  // the request in progress: 0 the screen, else the layer it zooms into
    zoomedInto: Set[int], pointedAt: Set[int],  // ghosts
    drawn: int -> int,           // mark -> layer id of the request in progress, the list its answer is read with
    shown: int -> int,           // ghost: mark -> the layer that really is there in the picture of that request
    tree: int -> int,            // mark -> layer id of the part in J-0's lint tree, which does not follow edits
    liveScreen: int -> int, livePart: int -> int,  // mark -> layer id if it were looked up now
    detail: int -> Detail,
    before: int -> Detail,       // ghost: the details when the request in progress was sent
    lostPlace: bool,             // ghost: a zoom removed or replaced a known cause or impact, or removed a place
    early: bool,                 // ghost: a breaker ended the SRS-16 stages after the first request
    blank: bool,                 // the first request says that the picture is almost empty
    thin: bool,                  // the lint tree has almost no visible layers, or there is no tree
    wire: bool,                  // the first request says that this is a wireframe, and routes are on
    mainAsked: bool,             // ghost
    asked: Set[Asked], reads: Set[Read], given: Set[Given],
  }
  var s: State

  pure val NO_DETAIL: Detail = { cause: UNKNOWN, place: UNKNOWN, impact: UNKNOWN }
  pure val NO_ANS: Ans = { c1: 0, c2: 0, cSure: false, w1: 0, w2: 0, wSure: false, im: 0, iSure: false }
  pure def allowed(x: State): bool = x.on and x.inTurn
  pure def may(x: State): bool = not(G_SWITCH) or allowed(x)

  // ---- reading the answers (FR-2.4, FR-3.4, FR-4.4)
  pure def readCause(a: Ans): int =
    if (G_AGREE) { if (a.cSure and a.c1 == a.c2 and a.c1 != OTHER) a.c1 else UNKNOWN } else a.c1
  pure def readMark(a: Ans): int =
    if (G_AGREE) { if (a.wSure and a.w1 == a.w2 and a.w1 != OTHER) a.w1 else UNKNOWN } else a.w1
  pure def readImpact(im: int, sure: bool): int = if (not(G_SURE) or sure) im else UNKNOWN
  pure def idOf(marks: int -> int, m: int): int = if (MARKS.contains(m)) marks.get(m) else m

  // FR-4.2: the impact of an opinion comes with the answers of its own question, and is read only when there is a
  // problem. No request is added for it.
  pure def withImpact(x: State, m: int -> str, im: int, sure: bool): State = {
    val bad = OPINIONS.filter(j => m.get(j) == "bad")
    val d: Detail = { cause: UNKNOWN, place: UNKNOWN, impact: readImpact(im, sure) }
    { ...x,
      detail: ITEMS.mapBy(j => if (bad.contains(j)) { ...x.detail.get(j), impact: d.impact } else x.detail.get(j)),
      reads: if (bad == Set()) x.reads else x.reads.union(Set({ ans: { ...NO_ANS, c1: UNKNOWN, im: im, iSure: sure }, d: d, drawnId: UNKNOWN })),
    }
  }

  // FR-3.7: what the zoom adds. The impact stays the one of the question; "the whole of it" in a zoom is
  // the part itself, so the place stays.
  pure def merged(old: Detail, new: Detail): Detail =
    if (not(G_KEEP_PLACE)) new else {
      cause: if (old.cause != UNKNOWN) old.cause else new.cause,
      place: if (new.place == UNKNOWN or new.place == WHOLE) old.place else new.place,
      impact: old.impact,
    }
  pure def loses(old: Detail, new: Detail): bool = or {
    old.cause != UNKNOWN and new.cause != old.cause,
    old.place != UNKNOWN and (new.place == UNKNOWN or new.place == WHOLE),
    old.impact != new.impact,
  }

  action init = {
    nondet t = Set(true, false).oneOf()
    s' = {
    on: true, inTurn: true, stage: "breakers", reqs: 1, follows: 0, maxPer: 0,
    settled: ITEMS.mapBy(j => if (LINTS.contains(j)) "bad" else "none"), everBad: LINTS,
    into: 0, items: Set(), zoomedInto: Set(), pointedAt: Set(),
    drawn: Map(0 -> 10, 1 -> 11), liveScreen: Map(0 -> 10, 1 -> 11), livePart: Map(0 -> 20, 1 -> 21),
    shown: Map(0 -> 10, 1 -> 11), tree: Map(0 -> 20, 1 -> 21),
    detail: ITEMS.mapBy(_ => NO_DETAIL), before: ITEMS.mapBy(_ => NO_DETAIL), lostPlace: false, early: false,
    blank: false, thin: t, wire: false, mainAsked: false,
    asked: Set(), reads: Set(), given: Set(),
    }
  }

  // SRS-16 FR-3.3: a breaker skips the later SRS-16 stages; the follow-up may still ask about it (FR-1.3). What the same
  // request found with a first-look question is kept (FR-9.3).
  action breakerFires = {
    nondet f = Set("bad", "none").oneOf()
    nondet im = 0.to(3).oneOf()
    nondet sure = Set(true, false).oneOf()
    val m = s.settled.set(0, "bad").set(6, f)
    all {
      s.stage == "breakers", may(s),
      s' = withImpact({ ...s, stage: "settled", early: true, settled: m, everBad: ITEMS.filter(j => m.get(j) == "bad") }, m, im, sure),
    }
  }
  // FR-9.4: nothing to judge. The answers of the same request are not used. When the layers disagree, the run goes on
  // (askMain or breakerFires).
  action blankPicture = {
    nondet r0 = Set("bad", "fine").oneOf()
    all {
      s.stage == "breakers", may(s), s.thin or not(G_THIN),
      s' = { ...s, stage: "settled", blank: true, settled: if (G_BLANK) s.settled else s.settled.set(0, r0),
        everBad: if (not(G_BLANK) and r0 == "bad") s.everBad.union(Set(0)) else s.everBad },
    }
  }
  action askMain = {
    nondet f = Set("bad", "fine", "unsure").oneOf()
    nondet w = Set(true, false).oneOf()
    val m = s.settled.set(6, f)
    all {
      s.stage == "breakers", may(s),
      if (not(G_STOP) and f == "bad") s' = { ...s, stage: "settled", settled: m, everBad: s.everBad.union(Set(6)) }
      else s' = { ...s, stage: "main", reqs: s.reqs + 1, mainAsked: true, wire: w, settled: m },
    }
  }
  // FR-4.2: the impact of a lint finding is asked in the same request as its unit's checks
  action askChecks = {
    nondet n = 0.to(MAX_CHECKS).oneOf()
    nondet im = 0.to(3).oneOf()
    nondet sure = Set(true, false).oneOf()
    val d: Detail = { cause: UNKNOWN, place: UNKNOWN, impact: if (n > 0) readImpact(im, sure) else UNKNOWN }
    all { s.stage == "main", may(s),
      s' = { ...s, stage: "checks", reqs: s.reqs + n, detail: s.detail.set(4, d).set(5, d),
        reads: if (n > 0) s.reads.union(Set({ ans: { ...NO_ANS, c1: UNKNOWN, im: im, iSure: sure }, d: d, drawnId: UNKNOWN })) else s.reads } }
  }
  action askConfirm = {
    nondet n = 0.to(MAX_CONFIRM).oneOf()
    all { s.stage == "checks", may(s), s' = { ...s, stage: "confirm", reqs: s.reqs + n } }
  }
  action settle = {
    nondet r0 = Set("bad", "fine", "unsure").oneOf()   // a breaker that J-1 left unsure and J-4 settled
    nondet r1 = Set("bad", "fine", "unsure").oneOf()
    nondet r2 = Set("bad", "fine", "unsure").oneOf()
    nondet r3 = Set("bad", "fine", "unsure").oneOf()
    nondet r6 = Set("bad", "fine", "unsure").oneOf()   // only when the first request left it unsure
    nondet im = 0.to(3).oneOf()
    nondet sure = Set(true, false).oneOf()
    val m = s.settled.set(0, r0).set(1, r1).set(2, r2).set(3, if (s.wire) "none" else r3)
      .set(6, if (s.settled.get(6) == "unsure") r6 else s.settled.get(6))
    all { s.stage == "confirm",
      s' = withImpact({ ...s, stage: "settled", settled: m, everBad: ITEMS.filter(j => m.get(j) == "bad") }, m, im, sure) }
  }

  pure def sent(x: State, its: Set[int], layer: int, marks: int -> int, pictured: int -> int): State = {
    ...x, stage: "waiting", reqs: x.reqs + 1, follows: x.follows + 1, items: its, into: layer, drawn: marks, shown: pictured,
    maxPer: if (its.size() > x.maxPer) its.size() else x.maxPer, before: x.detail,
    asked: x.asked.union(its.map(j => { j: j, settled: if (LINTS.contains(j)) "lint" else x.settled.get(j), allowed: allowed(x) })),
  }
  // FR-1.2 to FR-1.4: the first request, on the marked picture of the screen
  action sendScreen = {
    nondet its = (if (G_ONLY_BAD) OPINIONS else ITEMS).powerset().oneOf()
    all {
      s.stage == "settled", may(s), s.follows == 0,
      its != Set(),
      its.forall(j => if (G_ONLY_BAD) s.settled.get(j) == "bad" else s.settled.get(j) != "none"),
      not(G_PER_REQ) or its.size() <= PER_REQ,
      s' = sent(s, its, 0, s.liveScreen, s.liveScreen),
    }
  }
  // FR-3.6: the zoom, on a part the first request pointed at, about the judgements that pointed there. Its picture is
  // of the layers as they are now, its marks come from J-0's tree: the layers are read again, and there is no zoom
  // when they differ (FR-3.3)
  action sendZoom = {
    nondet layer = 10.to(12).oneOf()
    val its = OPINIONS.filter(j => s.asked.exists(e => e.j == j) and (not(G_ZOOM) or s.detail.get(j).place == layer))
    all {
      s.stage == "settled", may(s), s.follows >= 1,
      not(G_REQS) or s.follows < MAX_FOLLOW,
      its != Set(),
      not(G_SAME) or s.livePart == s.tree,
      s' = { ...sent(s, its, layer, s.tree, s.livePart), zoomedInto: s.zoomedInto.union(Set(layer)) },
    }
  }
  action receive = {
    nondet c1 = 0.to(2).oneOf()
    nondet c2 = 0.to(2).oneOf()
    nondet w1 = Set(0, 1, OTHER, WHOLE).oneOf()
    nondet w2 = Set(0, 1, OTHER, WHOLE).oneOf()
    nondet cSure = Set(true, false).oneOf()
    nondet wSure = Set(true, false).oneOf()
    val a: Ans = { c1: c1, c2: c2, cSure: cSure, w1: w1, w2: w2, wSure: wSure, im: 0, iSure: false }
    val now = if (s.into == 0) s.liveScreen else s.livePart
    val d: Detail = { cause: readCause(a), place: idOf(if (G_FROZEN) s.drawn else now, readMark(a)), impact: UNKNOWN }
    val target = if (G_SCOPE) s.items else ITEMS.filter(j => s.settled.get(j) != "none")
    val newDetail = ITEMS.mapBy(j => if (not(target.contains(j))) s.detail.get(j) else if (s.into == 0) { ...d, impact: s.detail.get(j).impact } else merged(s.detail.get(j), d))
    all {
      s.stage == "waiting", may(s),
      s' = { ...s, stage: "settled", detail: newDetail,
        pointedAt: if (s.into == 0) s.pointedAt.union(Set(d.place)) else s.pointedAt,
        lostPlace: s.lostPlace or (s.into != 0 and s.items.exists(j => loses(s.before.get(j), newDetail.get(j)))),
        reads: s.reads.union(Set({ ans: a, d: d, drawnId: idOf(s.shown, readMark(a)) })) },
    }
  }
  // FR-1.6: the request fails or times out; its judgements stay, with what was already known
  action followFails = all {
    s.stage == "waiting",
    s' = { ...s, stage: "settled",
      settled: if (G_KEEP) s.settled else s.items.fold(s.settled, (acc, j) => acc.set(j, "none")) },
  }

  // FR-4.5: the level comes from SRS-16 and SRS-20: a breaker is an Issue, a screen question a Warning, lint its own
  pure def baseLevel(j: int): str = if (j == 0) "issue" else if (j == 5) "hint" else "warning"
  pure def levelOf(x: State, j: int): str =
    if (not(G_LEVEL) and x.detail.get(j).impact == 0) "hint" else baseLevel(j)
  action deliver = all {
    s.stage == "settled", may(s),
    s' = { ...s, stage: "done",
      given: ITEMS.filter(j => s.settled.get(j) == "bad" and (G_ROUTE or not(s.wire) or OPINIONS.contains(j))).map(j => { j: j, level: levelOf(s, j), allowed: allowed(s) }) },
  }
  // The run is dropped. Lint findings do not depend on the run: SRS-15 gives them on its own path.
  action drop = all { s.stage != "done", s.stage != "dropped", not(allowed(s)), s' = { ...s, stage: "dropped" } }

  // the world: the user edits layers, turns the rules off or presses Stop at any time
  action userEdit = {
    nondet a = 10.to(12).oneOf()
    nondet b = 20.to(22).oneOf()
    all { Set("waiting", "settled").contains(s.stage), s' = { ...s, liveScreen: s.liveScreen.set(0, a), livePart: s.livePart.set(0, b) } }
  }
  action switchOff = all { s.on, s' = { ...s, on: false } }
  action stop = all { s.inTurn, s' = { ...s, inTurn: false } }

  action step = any {
    breakerFires, blankPicture, askMain, askChecks, askConfirm, settle, sendScreen, sendZoom, receive, followFails, deliver, drop,
    userEdit, switchOff, stop,
  }

  // ---- invariants
  val inv_onlyBad = s.asked.forall(e => e.settled == "bad")
  val inv_budget = s.reqs <= MAX_REQ and s.follows <= MAX_FOLLOW
  val inv_perRequest = s.maxPer <= PER_REQ
  val inv_zoom = s.zoomedInto.forall(l => s.pointedAt.contains(l))
  val inv_allowed = s.asked.forall(e => e.allowed) and s.given.forall(g => g.allowed)
  val inv_agree = s.reads.forall(r => and {
    r.d.cause != UNKNOWN implies (r.ans.cSure and r.ans.c1 == r.ans.c2 and r.d.cause == r.ans.c1 and r.d.cause != OTHER),
    r.d.place != UNKNOWN implies (r.ans.wSure and r.ans.w1 == r.ans.w2 and r.ans.w1 != OTHER),
  })
  val inv_place = s.reads.forall(r => r.d.place == r.drawnId)
  val inv_impact = s.reads.forall(r => if (r.ans.iSure) r.d.impact == r.ans.im else r.d.impact == UNKNOWN)
  val inv_level = s.given.forall(g => g.level == baseLevel(g.j))
  val inv_keep = s.stage == "done" implies s.given.map(g => g.j) == s.everBad
  val inv_keepPlace = not(s.lostPlace)
  // FR-1.2, FR-1.4: a lint finding, or a judgement that was not asked about, has no cause and no place
  val inv_scope = ITEMS.forall(j => (LINTS.contains(j) or not(s.asked.exists(e => e.j == j))) implies
    (s.detail.get(j).cause == UNKNOWN and s.detail.get(j).place == UNKNOWN))
  // §12: after a breaker in J-1, its own request and at most two follow-ups
  val inv_breakerBudget = s.early implies s.reqs <= 1 + MAX_FOLLOW
  // FR-9.2: only a breaker or an empty picture ends the run before the main questions
  val inv_noStop = (s.stage == "settled" and not(s.early) and not(s.blank)) implies s.mainAsked
  // FR-9.4: one request, no follow-up, and only lint findings are given
  val inv_blank = s.blank implies (s.thin and s.reqs == 1 and s.given.forall(g => LINTS.contains(g.j)))
  // FR-9.6: the question that a wireframe leaves out gives nothing; both lint findings are always given
  val inv_route = s.stage == "done" implies and {
    LINTS.subseteq(s.given.map(g => g.j)),
    s.wire implies not(s.given.exists(g => g.j == 3)),
  }
  val all_inv = and {
    inv_onlyBad, inv_budget, inv_perRequest, inv_zoom, inv_allowed, inv_agree, inv_place, inv_impact, inv_level,
    inv_keep, inv_keepPlace, inv_scope, inv_breakerBudget,
    inv_noStop, inv_blank, inv_route,
  }

  // ---- witnesses (each must be violated, so the state is reachable)
  val w_fullBudget = s.reqs != MAX_REQ
  val w_zoomDone = not(s.stage == "done" and s.follows == 2)
  val w_breakerFollowed = not(s.stage == "done" and s.everBad.contains(0) and s.follows == 1)
  val w_noProblem = not(s.stage == "done" and s.everBad == LINTS and s.follows == 0)
  val w_allKnown = ITEMS.forall(j => s.detail.get(j).cause == UNKNOWN or s.detail.get(j).place == UNKNOWN or s.detail.get(j).impact == UNKNOWN)
  val w_unknown = s.reads.forall(r => r.d != NO_DETAIL)
  val w_innerPlace = OPINIONS.forall(j => s.detail.get(j).place < 20 or s.detail.get(j).place == WHOLE)
  val w_editWhileWaiting = not(s.stage == "waiting" and s.into == 0 and s.liveScreen != s.drawn)
  val w_editBeforeZoom = not(s.stage == "settled" and s.follows == 1 and s.livePart != s.tree)
  val w_failedThenGiven = not(s.stage == "done" and s.follows == 1 and s.reads.forall(r => r.ans.c1 == UNKNOWN))
  val w_lateBreaker = not(s.stage == "done" and s.everBad.contains(0) and not(s.early))
  val w_firstLookGiven = not(s.stage == "done" and s.mainAsked and s.everBad.contains(6))
  val w_breakerAndFirstLook = not(s.stage == "done" and s.early and s.everBad.contains(6))
  val w_blank = not(s.stage == "done" and s.blank)
  val w_wireframe = not(s.stage == "done" and s.wire and s.everBad.contains(1))
  val w_dropped = s.stage != "dropped"

  // ---- scripted tests (quint test)
  run failedFollowUpKeepsBreakerTest =
    init.then(breakerFires).then(sendScreen).then(followFails).then(deliver)
      .expect(Set(0, 4, 5).subseteq(s.given.map(g => g.j)))
  // the largest run: 1 + 1 + 4 + 2 + 2 = 10 requests, and no third follow-up
  run fullBudgetTest =
    init.then(s' = { ...s, stage: "settled", reqs: 8, settled: s.settled.set(1, "bad"), everBad: Set(1, 4, 5) })
      .then(sendScreen)
      .then(s' = { ...s, stage: "settled", detail: s.detail.set(1, { cause: 0, place: 11, impact: 2 }), pointedAt: Set(11) })
      .then(sendZoom).expect(s.reqs == MAX_REQ and s.into == 11)
      .then(followFails).expect(s.detail.get(1) == { cause: 0, place: 11, impact: 2 })
      .then(sendZoom).fail()
  // FR-9.4: an empty picture costs one request, has no follow-up, and the lint is still given
  run blankTest =
    init.then(s' = { ...s, thin: true }).then(blankPicture).expect(s.reqs == 1).then(deliver).expect(s.given.map(g => g.j) == LINTS)
  run readingTest = {
    val a: Ans = { c1: 1, c2: 1, cSure: true, w1: 0, w2: 0, wSure: true, im: 0, iSure: true }
    all {
      assert(readCause(a) == 1),
      assert(readCause({ ...a, c2: 0 }) == UNKNOWN),
      assert(readCause({ ...a, cSure: false }) == UNKNOWN),
      assert(readCause({ ...a, c1: OTHER, c2: OTHER }) == UNKNOWN),
      assert(readMark({ ...a, w2: 1 }) == UNKNOWN),
      assert(readMark({ ...a, w1: OTHER, w2: OTHER }) == UNKNOWN),
      assert(readImpact(3, false) == UNKNOWN),
      assert(merged({ cause: 1, place: 10, impact: 3 }, NO_DETAIL) == { cause: 1, place: 10, impact: 3 }),
      assert(merged({ cause: 1, place: 10, impact: 3 }, { cause: 0, place: WHOLE, impact: 0 }) == { cause: 1, place: 10, impact: 3 }),
      assert(merged({ cause: UNKNOWN, place: 10, impact: 3 }, { cause: 0, place: 20, impact: 0 }) == { cause: 0, place: 20, impact: 3 }),
      init,
    }
  }
}
