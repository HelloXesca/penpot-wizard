// SRS-24 version 1.2, FR-10 to FR-12: AI review (chat) and Page check (under the message box).
// Each rule has a guard. With a guard at false the matching invariant must fail (a mutant).
module srs24_two_places {
  type Finding = { screen: str, q: str }
  type Review = {
    screen: str, auto: bool, ok: bool, picRev: int,
    issues: Set[str],      // Issues and Warnings found
    unsure: Set[str],      // Hints
    carried: Set[str],     // from the review before, not asked this time
    unconfirmed: Set[str]  // carried over from the review before, asked again without a usable answer
  }
  type Ask = { place: str, opinions: Set[Finding], measured: Set[str] }

  pure val G_SEPARATE = true     // opinions stay out of Page check
  pure val G_IGNORE = true       // one Ignore for all places
  pure val G_CHANGED = true      // an edit marks the finished reviews
  pure val G_CHANGED_RUN = true  // an edit during a review marks it when it ends
  pure val G_LATEST = true       // only the latest finished review of a screen can be acted on
  pure val G_FAILED = true       // a failed review replaces nothing
  pure val G_ASK = true          // no unconfirmed and no unsure opinion in the request
  pure val G_COLLAPSE = true     // an automatic review starts collapsed
  pure val G_TOGGLE = true       // the user's own open or close wins
  pure val G_FREE = true         // no button on a card or in the list starts a review
  pure val G_RELOAD = true       // after a reload nobody knows, so every review is marked

  pure val SCREENS = Set("s1", "s2")
  pure val QS = Set("clash", "clutter")
  pure val RULES = Set("centre", "contrast")
  pure val MAX_REVIEWS = 4

  var reviews: List[Review]
  var running: { on: bool, screen: str, auto: bool, picRev: int, edited: bool }
  var rev: int                       // ghost: the true state of the page
  var marked: Set[int]               // reviews that say the page has changed
  var ignored: Set[Finding]          // the shared store
  var localIgnored: Set[(int, str)]  // used by the mutant only
  var ghostIgnored: Set[Finding]     // what the user last chose
  var toggled: int -> bool
  var ghostToggled: int -> bool
  var measured: Set[str]
  var ask: Ask
  var askOk: bool
  var starts: int                    // reviews started
  var asked: int                     // ghost: reviews the user or a turn asked for

  val idx = reviews.indices()
  // specification of "latest": the last finished one of its screen
  def specLatest(i) = reviews[i].ok and
    idx.forall(j => (j > i and reviews[j].screen == reviews[i].screen) implies not(reviews[j].ok))
  // what the product computes
  def isLatest(i) =
    if (not(G_LATEST)) reviews[i].ok
    else if (G_FAILED) specLatest(i)
    else reviews[i].ok and idx.forall(j => j > i implies reviews[j].screen != reviews[i].screen)
  def isIgnored(i, q) =
    if (G_IGNORE) ignored.contains({ screen: reviews[i].screen, q: q }) else localIgnored.contains((i, q))
  def listed(i) = reviews[i].issues.union(reviews[i].carried).union(reviews[i].unconfirmed)
  def openOn(i) = listed(i).filter(q => not(isIgnored(i, q)))
  def isOpen(i) =
    if (G_TOGGLE and toggled.keys().contains(i)) toggled.get(i)
    else if (G_COLLAPSE) not(reviews[i].auto) and isLatest(i) else true
  val box = idx.filter(i => isLatest(i)).map(i => openOn(i).map(q => { screen: reviews[i].screen, q: q })).flatten()
  val pageCheckOpinions: Set[Finding] = if (G_SEPARATE) Set() else box

  def specOpen(i) = listed(i)
    .filter(q => not(ghostIgnored.contains({ screen: reviews[i].screen, q: q })))
  def specAsk(i) = reviews[i].issues.union(reviews[i].carried).filter(q => not(ghostIgnored.contains({ screen: reviews[i].screen, q: q })))
    .map(q => { screen: reviews[i].screen, q: q })

  action init = all {
    reviews' = List(), rev' = 0, marked' = Set(), ignored' = Set(), localIgnored' = Set(), ghostIgnored' = Set(),
    running' = { on: false, screen: "s1", auto: false, picRev: 0, edited: false },
    toggled' = Map(), ghostToggled' = Map(), measured' = RULES,
    ask' = { place: "none", opinions: Set(), measured: Set() }, askOk' = true, starts' = 0, asked' = 0,
  }
  action sameCards = all { ignored' = ignored, localIgnored' = localIgnored, ghostIgnored' = ghostIgnored,
    toggled' = toggled, ghostToggled' = ghostToggled }
  action sameAsk = all { ask' = ask, askOk' = askOk }
  action sameRuns = all { running' = running, starts' = starts, asked' = asked }

  action start = all {
    not(running.on), reviews.length() < MAX_REVIEWS,
    nondet s = SCREENS.oneOf()
    nondet a = Set(true, false).oneOf()
    running' = { on: true, screen: s, auto: a, picRev: rev, edited: false },
    starts' = starts + 1, asked' = asked + 1,
    reviews' = reviews, rev' = rev, marked' = marked, measured' = measured, sameCards, sameAsk,
  }
  action finish = all {
    running.on,
    nondet ok = Set(true, false).oneOf()
    nondet found = QS.powerset().oneOf()
    nondet hints = QS.powerset().oneOf()
    nondet silent = QS.powerset().oneOf()   // asked again without a usable answer
    nondet notAsked = QS.powerset().oneOf()
    val prev = idx.filter(i => isLatest(i) and reviews[i].screen == running.screen)
    val old = prev.map(i => listed(i)).flatten()
    val oldUnconfirmed = prev.map(i => reviews[i].unconfirmed).flatten()
    val f = found.exclude(silent).exclude(notAsked)
    val r = { screen: running.screen, auto: running.auto, ok: ok, picRev: running.picRev,
      issues: if (ok) f else Set(), unsure: if (ok) hints.exclude(f).exclude(silent).exclude(notAsked) else Set(),
      // not asked: the entry and its tag stay as they were
      carried: if (ok) old.intersect(notAsked).exclude(oldUnconfirmed) else Set(),
      unconfirmed: if (ok) old.intersect(silent).exclude(notAsked).union(oldUnconfirmed.intersect(notAsked)) else Set() }
    all {
      reviews' = reviews.append(r),
      marked' = if (running.edited and G_CHANGED_RUN) marked.union(Set(reviews.length())) else marked,
    },
    running' = running.with("on", false), starts' = starts, asked' = asked,
    rev' = rev, measured' = measured, sameCards, sameAsk,
  }
  action edit = all {
    rev < 5, rev' = rev + 1,
    marked' = if (G_CHANGED) idx else marked,
    running' = running.with("edited", running.on), starts' = starts, asked' = asked,
    nondet m = RULES.powerset().oneOf()
    measured' = m,
    reviews' = reviews, sameCards, sameAsk,
  }
  action reload = all {
    not(running.on),
    // the page may have been edited while the plugin was closed
    nondet e = Set(0, 1).oneOf()
    rev' = if (rev < 5) rev + e else rev,
    marked' = if (G_RELOAD) idx else marked,
    toggled' = Map(), ghostToggled' = Map(),
    ignored' = ignored, localIgnored' = localIgnored, ghostIgnored' = ghostIgnored,
    reviews' = reviews, measured' = measured, sameAsk, sameRuns,
  }
  action ignoreOrRestore = all {
    idx.size() > 0,
    nondet i = idx.oneOf()
    nondet q = QS.oneOf()
    val k = { screen: reviews[i].screen, q: q }
    val on = isIgnored(i, q)
    all {
      isLatest(i), specOpen(i).contains(q) or ghostIgnored.contains(k),
      ignored' = if (on) ignored.exclude(Set(k)) else ignored.union(Set(k)),
      localIgnored' = if (on) localIgnored.exclude(Set((i, q))) else localIgnored.union(Set((i, q))),
      ghostIgnored' = if (on) ghostIgnored.exclude(Set(k)) else ghostIgnored.union(Set(k)),
    },
    toggled' = toggled, ghostToggled' = ghostToggled,
    reviews' = reviews, rev' = rev, marked' = marked, measured' = measured, sameAsk, sameRuns,
  }
  action toggle = all {
    idx.size() > 0,
    nondet i = idx.oneOf()
    val want = not(isOpen(i))
    all { toggled' = toggled.put(i, want), ghostToggled' = ghostToggled.put(i, want) },
    ignored' = ignored, localIgnored' = localIgnored, ghostIgnored' = ghostIgnored,
    reviews' = reviews, rev' = rev, marked' = marked, measured' = measured, sameAsk, sameRuns,
  }
  // the button on a card; "Review again" and "Try again" are the same kind: they only write a message
  action askInChat = all {
    idx.size() > 0,
    nondet i = idx.oneOf()
    val qs = if (G_ASK) reviews[i].issues.union(reviews[i].carried) else listed(i).union(reviews[i].unsure)
    val req = qs.filter(q => not(isIgnored(i, q))).map(q => { screen: reviews[i].screen, q: q })
    all {
      isLatest(i), req.size() > 0,
      ask' = { place: "chat", opinions: req, measured: Set() },
      askOk' = (specLatest(i) and req == specAsk(i)),
    },
    starts' = if (G_FREE) starts else starts + 1, asked' = asked, running' = running,
    reviews' = reviews, rev' = rev, marked' = marked, measured' = measured, sameCards,
  }
  action askInPageCheck = all {
    measured.size() > 0,
    ask' = { place: "page", opinions: pageCheckOpinions, measured: measured },
    askOk' = (pageCheckOpinions == Set()),
    reviews' = reviews, rev' = rev, marked' = marked, measured' = measured, sameCards, sameRuns,
  }
  action step = any { start, finish, edit, reload, ignoreOrRestore, toggle, askInChat, askInPageCheck }

  // FR-10.1, FR-11.1
  val inv_separate = pageCheckOpinions == Set() and (ask.place == "chat" implies ask.measured == Set())
  // FR-12.1: every card and the box agree with what the user last chose
  val inv_ignore = idx.forall(i => openOn(i) == specOpen(i))
  // FR-11.6: the box is exactly the open findings of the latest finished reviews
  val inv_box = box == idx.filter(i => specLatest(i)).map(i => specOpen(i).map(q => { screen: reviews[i].screen, q: q })).flatten()
  // FR-10.7: a card without the mark shows the page as it is
  val inv_changed = idx.forall(i => not(marked.contains(i)) implies reviews[i].picRev == rev)
  // FR-10.6, FR-10.8: at most one card per screen can be acted on, and it is the latest finished one
  val inv_latest = idx.forall(i => isLatest(i) == specLatest(i))
  // FR-10.9
  val inv_ask = askOk
  // FR-10.5
  val inv_collapse = idx.forall(i => not(ghostToggled.keys().contains(i)) implies (isOpen(i) == (not(reviews[i].auto) and specLatest(i))))
  val inv_toggle = ghostToggled.keys().forall(i => isOpen(i) == ghostToggled.get(i))
  // FR-12.3
  val inv_free = starts == asked
  val all_inv = and { inv_separate, inv_ignore, inv_box, inv_changed, inv_latest, inv_ask, inv_collapse, inv_toggle, inv_free }

  // witnesses: each must be violated, which shows that the state is reached
  val never_unconfirmed = idx.forall(i => reviews[i].unconfirmed == Set())
  val never_carried = idx.forall(i => reviews[i].carried == Set())
  val never_failedAfterOk = not(idx.exists(i => idx.exists(j => j > i and reviews[i].ok and not(reviews[j].ok) and reviews[i].screen == reviews[j].screen)))
  val never_unmarked = not(idx.exists(i => rev > 0 and not(marked.contains(i))))
  val never_ignoredAgain = not(idx.exists(i => idx.exists(j => j > i and reviews[j].issues.exists(q => ghostIgnored.contains({ screen: reviews[j].screen, q: q })))))
  val never_askChat = ask.place != "chat"
}
