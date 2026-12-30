// SRS-34 FR-7.1, FR-7.2, FR-7.4: the guides and the search model load once, a failed load is tried again,
// and the model may load in the background after an answer.
// Not modelled: handoff, Stop, an answer with an error, the greeting, one try per session, the time limit.
// Implementation: src/utils/ragUtils.js and src/utils/ragWarmUp.js. The same steps run on the real loader
// in src/utils/__tests__/ragUtils.model.test.js.
//
// State: each load (the model, two guides) is idle, loading or ready, with counts of its starts, failures
// and successes; up to 4 searches; the last answer; the background load.
// The G_* vals are guards; setting one to false in a scratch copy must violate the invariant named beside it.
// A w_* value must be violated in the unchanged model.
//
// Abstractions: no bytes, no Cache API (FR-7.3), no time, one tab. A search ends in the step in which its
// last load ends. A search waiting on a load that fails, fails with it, also when the background load had
// started that load: only searches that start later try again.
module srs34_search_model {
  val G_ONCE  = true  // FR-7.1: a load in flight is shared, not started again -> inv_one_load
  val G_RETRY = true  // FR-7.1: a failed load is forgotten -> inv_retry
  val G_SHARE = true  // FR-7.2: one model for every guide -> inv_one_model
  val G_QUIET = true  // FR-7.4: a failed background load shows nothing -> inv_silent
  val G_GATE  = true  // FR-7.4: only after an answer of an agent that can search -> inv_warm_gate

  pure val GUIDES = Set(0, 1)
  pure val SEARCHES = Set(0, 1, 2, 3)

  type Load = { state: str, starts: int, fails: int, oks: int }
  type Search = { status: str, g: int, failedOwn: bool, used: int, onWarm: bool }

  var model: Load
  var guide: int -> Load
  var searches: int -> Search
  var asked: int          // how many searches started
  var canSearch: bool     // the last answer was of an agent that can search
  var warm: bool          // the background load is waiting
  var warmed: bool        // ghost: the background load succeeded
  var shown: bool         // ghost: a failure of the background load was shown
  var early: bool         // ghost: a background load started without such an answer

  val fresh: Load = { state: "idle", starts: 0, fails: 0, oks: 0 }

  action init = all {
    model' = fresh,
    guide' = GUIDES.mapBy(_ => fresh),
    searches' = SEARCHES.mapBy(_ => { status: "none", g: 0, failedOwn: false, used: 0, onWarm: false }),
    asked' = 0, canSearch' = false, warm' = false, warmed' = false, shown' = false, early' = false,
  }

  pure def start(l: Load): Load = { ...l, state: "loading", starts: l.starts + 1 }

  // initializeOramaDb: asks for the guide and the model together.
  action search = {
    nondet g = GUIDES.oneOf()
    val startModel = model.state == "idle"
      or (not(G_ONCE) and model.state == "loading")
      or (not(G_SHARE) and model.state == "ready" and guide.get(g).state != "ready")
    val startGuide = guide.get(g).state == "idle" or (not(G_ONCE) and guide.get(g).state == "loading")
    val m = if (startModel) start(model) else model
    val l = if (startGuide) start(guide.get(g)) else guide.get(g)
    // a kept failure answers at once: only without G_RETRY
    val broken = m.state == "failed" or l.state == "failed"
    val done = m.state == "ready" and l.state == "ready"
    all {
      asked < SEARCHES.size(),
      model' = m,
      guide' = guide.set(g, l),
      searches' = searches.set(asked, {
        status: if (broken) "err" else if (done) "ok" else "waiting",
        g: g, failedOwn: false, used: if (done) m.oks else 0,
        onWarm: warm and m.state == "loading",
      }),
      asked' = asked + 1,
      canSearch' = canSearch, warm' = warm, warmed' = warmed, shown' = shown, early' = early,
    }
  }

  action modelOk = {
    val m = { ...model, state: "ready", oks: model.oks + 1 }
    all {
      model.state == "loading",
      model' = m,
      searches' = SEARCHES.mapBy(s => {
        val q = searches.get(s)
        if (q.status == "waiting" and guide.get(q.g).state == "ready") { ...q, status: "ok", used: m.oks } else q
      }),
      warm' = false, warmed' = (warmed or warm),
      guide' = guide, asked' = asked, canSearch' = canSearch, shown' = shown, early' = early,
    }
  }

  action modelFail = all {
    model.state == "loading",
    model' = { ...model, state: if (G_RETRY) "idle" else "failed", fails: model.fails + 1 },
    searches' = SEARCHES.mapBy(s => {
      val q = searches.get(s)
      if (q.status == "waiting") { ...q, status: "err", failedOwn: true } else q
    }),
    shown' = (shown or (not(G_QUIET) and warm)),
    warm' = false,
    guide' = guide, asked' = asked, canSearch' = canSearch, warmed' = warmed, early' = early,
  }

  action guideOk = {
    nondet g = GUIDES.oneOf()
    all {
      guide.get(g).state == "loading",
      guide' = guide.set(g, { ...guide.get(g), state: "ready", oks: guide.get(g).oks + 1 }),
      searches' = SEARCHES.mapBy(s => {
        val q = searches.get(s)
        if (q.status == "waiting" and q.g == g and model.state == "ready") { ...q, status: "ok", used: model.oks } else q
      }),
      model' = model, asked' = asked, canSearch' = canSearch, warm' = warm, warmed' = warmed, shown' = shown, early' = early,
    }
  }

  action guideFail = {
    nondet g = GUIDES.oneOf()
    all {
      guide.get(g).state == "loading",
      guide' = guide.set(g, { ...guide.get(g), state: if (G_RETRY) "idle" else "failed", fails: guide.get(g).fails + 1 }),
      searches' = SEARCHES.mapBy(s => {
        val q = searches.get(s)
        if (q.status == "waiting" and q.g == g) { ...q, status: "err", failedOwn: true } else q
      }),
      model' = model, asked' = asked, canSearch' = canSearch, warm' = warm, warmed' = warmed, shown' = shown, early' = early,
    }
  }

  // An answer ends; whether its agent can search a guide is free.
  action answer = {
    nondet can = Set(true, false).oneOf()
    all {
      canSearch' = can,
      model' = model, guide' = guide, searches' = searches, asked' = asked, warm' = warm, warmed' = warmed, shown' = shown, early' = early,
    }
  }

  // warmUpSearchModel: the model only, never a guide.
  action warmStart = all {
    not(warm), not(warmed),
    any { canSearch, not(G_GATE) },
    model.state != "failed",
    model' = if (model.state == "idle") start(model) else model,
    warm' = (model.state != "ready"),
    warmed' = (model.state == "ready"),
    early' = (early or not(canSearch)),
    guide' = guide, searches' = searches, asked' = asked, canSearch' = canSearch, shown' = shown,
  }

  action step = any { search, modelOk, modelFail, guideOk, guideFail, answer, warmStart }

  val loads = Set(model).union(GUIDES.map(g => guide.get(g)))

  val inv_one_load = loads.forall(l => l.starts <= l.fails + 1)
  val inv_retry = loads.forall(l => l.state != "failed")
    and SEARCHES.forall(s => searches.get(s).status == "err" implies searches.get(s).failedOwn)
  val inv_one_model = model.oks <= 1 and SEARCHES.forall(s => searches.get(s).status == "ok" implies searches.get(s).used == 1)
  val inv_silent = not(shown)
  val inv_warm_gate = not(early)

  val all_inv = and { inv_one_load, inv_retry, inv_one_model, inv_silent, inv_warm_gate }

  val w_both_guides = not(GUIDES.forall(g => SEARCHES.exists(s => searches.get(s).status == "ok" and searches.get(s).g == g)))
  val w_retry_worked = not(model.fails > 0 and SEARCHES.exists(s => searches.get(s).status == "ok"))
  val w_warm_first = not(warmed and asked == 0)
  val w_waited_on_warm = not(SEARCHES.exists(s => searches.get(s).status == "ok" and searches.get(s).onWarm))
  val w_warm_failed = not(model.fails > 0 and asked == 0)
}
