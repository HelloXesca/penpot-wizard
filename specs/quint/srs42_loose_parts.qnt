// SRS-42: layers on a page with two screens that overlap. Scripts of an agent make layers and put them into a screen or
// not; the user draws too; the agent checks a screen and may put a layer in. Each G_ constant is one rule of the SRS.
// Switched off, it gives a mutant that must break the invariant beside it.
module srs42_base {
  const G_REPLY: bool   // FR-1.1 the reply of a script names what it left loose
  const G_FAILED: bool  // FR-1.1 also when the script failed
  const G_OWN: bool     // FR-2.1 only what this script made
  const G_OVER: bool    // FR-2.2 only what lies over a screen
  const G_KIND: bool    // FR-2.3 no boards and no mains
  const G_BOTH: bool    // FR-1.3 every screen below the layer is named
  const G_KEEP: bool    // FR-3.1 the plugin moves nothing by itself
  const G_ORDER: bool   // FR-3.2 what SRS-34 FR-8.13 removed is not named
  const G_CHECK: bool   // FR-1.4 check-layout of a screen names the loose layers over it
  const G_TURN: bool    // FR-2.1 only what the agent made in this turn

  pure val IDS = 1.to(5)
  pure val PLACES = 0.to(9)     // where the middle of a layer lies
  pure val SCREENS = Set(1, 2)
  // screen 1 covers 0 to 4, screen 2 covers 3 to 7; 8 and 9 lie beside both
  pure def covers(b: int, at: int): bool = if (b == 1) at <= 4 else at >= 3 and at <= 7
  pure def under(at: int): Set[int] = SCREENS.filter(b => covers(b, at))

  // where: "none" (does not exist), "page" (loose) or "screen"; by: "user", "agent" (this turn) or "older" (an earlier turn)
  type Layer = { where: str, at: int, kind: str, by: str }
  type Named = { id: int, over: Set[int] }
  pure val NONE = { where: "none", at: 0, kind: "plain", by: "user" }

  var layers: int -> Layer
  var wanted: int -> Layer      // the page as the last script left it, before the plugin did anything
  var made: Set[int]            // what the last script made
  var last: str                 // "script", "check" or "other"
  var drawerFailed: bool        // the last script was one of a Drawer of build-screens, and failed
  var failed: bool
  var checked: int              // the screen of the last check
  var named: Set[Named]         // what the last answer names
  var saw: { put: bool, caught: bool }

  def loose(l: Layer): bool = l.where == "page"
  def ids(s: Set[Named]): Set[int] = s.map(n => n.id)

  def told(l: Layer): bool = and { loose(l), not(G_KIND) or l.kind == "plain", not(G_OVER) or under(l.at) != Set() }

  def screensOf(at: int): Set[int] = if (G_BOTH or under(at).size() < 2) under(at) else Set(1)

  // what an answer says about the layers of `from`
  def naming(page: int -> Layer, from: Set[int]): Set[Named] =
    from.filter(i => told(page.get(i))).map(i => { id: i, over: screensOf(page.get(i).at) })

  action init = all {
    layers' = IDS.mapBy(_ => NONE), wanted' = IDS.mapBy(_ => NONE), made' = Set(), last' = "other", drawerFailed' = false, failed' = false,
    checked' = 1, named' = Set(), saw' = { put: false, caught: false },
  }

  action quiet(page: int -> Layer): bool = all {
    layers' = page, wanted' = page, made' = Set(), last' = "other", drawerFailed' = false, failed' = false, checked' = checked, named' = Set(),
  }

  action userDraws(i: int, at: int, kind: str): bool = all {
    layers.get(i).where == "none", quiet(layers.set(i, { where: "page", at: at, kind: kind, by: "user" })), saw' = saw,
  }

  action newTurn = all {
    quiet(layers.keys().mapBy(i => if (layers.get(i).by == "agent") { ...layers.get(i), by: "older" } else layers.get(i))), saw' = saw,
  }

  // a script makes two layers, ends well or fails, and may belong to a Drawer of build-screens
  action script(i: int, j: int, a: Layer, b: Layer, fails: bool, drawer: bool): bool = {
    val page = layers.set(i, a).set(j, b)
    val own = Set(i, j)
    val clears = fails and drawer
    val gone = if (clears) own.filter(k => loose(page.get(k)) and page.get(k).kind != "main") else Set()
    val cleared = page.keys().mapBy(k => if (gone.contains(k)) NONE else page.get(k))
    val from = if (G_OWN) own else IDS
    val says = if (G_REPLY and (G_FAILED or not(fails))) naming(if (G_ORDER) cleared else page, from) else Set()
    all {
      i != j, layers.get(i).where == "none", layers.get(j).where == "none",
      wanted' = page,
      layers' = if (G_KEEP) cleared else cleared.keys().mapBy(k => if (ids(says).contains(k)) { ...cleared.get(k), where: "screen" } else cleared.get(k)),
      made' = own, last' = "script", failed' = fails, drawerFailed' = clears, checked' = checked, named' = says, saw' = saw,
    }
  }

  action check(b: int): bool = {
    val from = if (G_TURN) IDS.filter(i => layers.get(i).by == "agent") else IDS
    val says = if (G_CHECK) naming(layers, from).filter(n => covers(b, layers.get(n.id).at)) else Set()
    all {
      layers' = layers, wanted' = layers, made' = Set(), last' = "check", failed' = false, drawerFailed' = false, checked' = b, named' = says,
      saw' = { ...saw, caught: saw.caught or says != Set() },
    }
  }

  // the agent follows the advice for one layer
  action putIn(i: int): bool = all {
    ids(named).contains(i), loose(layers.get(i)),
    quiet(layers.set(i, { ...layers.get(i), where: "screen" })), saw' = { ...saw, put: true },
  }

  action remove(i: int): bool = all { layers.get(i).where != "none", quiet(layers.set(i, NONE)), saw' = saw }

  action step = {
    nondet i = IDS.oneOf()
    nondet j = IDS.oneOf()
    nondet p = PLACES.oneOf()
    nondet q = PLACES.oneOf()
    nondet k = Set("plain", "board", "main").oneOf()
    nondet w = Set("page", "screen").oneOf()
    nondet v = Set("page", "screen").oneOf()
    nondet fails = Set(true, false).oneOf()
    nondet drawer = Set(true, false).oneOf()
    nondet b = SCREENS.oneOf()
    any {
      userDraws(i, p, k), newTurn, check(b), putIn(i), remove(i),
      script(i, j, { where: w, at: p, kind: k, by: "agent" }, { where: v, at: q, kind: "plain", by: "agent" }, fails, drawer),
    }
  }

  // --- what must hold, said about the page
  def part(i: int): bool = and { loose(layers.get(i)), layers.get(i).kind == "plain", under(layers.get(i).at) != Set() }

  // FR-1.1
  val reply_names_all = (last == "script") implies made.forall(i => part(i) implies ids(named).contains(i))
  // FR-1.4
  val check_names_all = (last == "check") implies
    IDS.forall(i => (part(i) and layers.get(i).by == "agent" and covers(checked, layers.get(i).at)) implies ids(named).contains(i))
  // FR-2.1
  val reply_only_own = (last == "script") implies ids(named).subseteq(made)
  val check_only_turn = (last == "check") implies ids(named).forall(i => layers.get(i).by == "agent")
  // FR-2.2
  val beside_is_quiet = ids(named).forall(i => under(layers.get(i).at) != Set() or layers.get(i).where == "none")
  // FR-2.3
  val kinds_are_quiet = ids(named).forall(i => layers.get(i).kind == "plain")
  // FR-1.3
  val screens_are_right = named.forall(n => n.over == under(wanted.get(n.id).at))
  // FR-3.1: the page is as the script left it; only FR-8.13 of SRS-34 may take something away
  val nothing_moved = IDS.forall(i => or {
    layers.get(i) == wanted.get(i),
    drawerFailed and made.contains(i) and loose(wanted.get(i)) and layers.get(i) == NONE,
  })
  // FR-3.2
  val named_exists = ids(named).forall(i => layers.get(i).where != "none")

  val all_inv = and {
    reply_names_all, check_names_all, reply_only_own, check_only_turn, beside_is_quiet, kinds_are_quiet, screens_are_right, nothing_moved, named_exists,
  }

  // witnesses: each must be violated, which shows that the state is reached
  val w_case = not(last == "script" and not(failed) and named != Set())                    // the case of SRS-42 §1
  val w_failed = not(last == "script" and failed and not(drawerFailed) and named != Set())   // a failed script, no build-screens
  val w_put = not(saw.put)                                                                   // named, then put in
  val w_caught = not(saw.caught)                                                             // the reply was passed over, the check names it
  val w_both = not(named.exists(n => n.over == SCREENS))                                     // two screens that overlap
  val w_cleared = not(drawerFailed and layers != wanted)                                     // SRS-34 FR-8.13 removed something
}

module srs42_loose_parts {
  import srs42_base(G_REPLY = true, G_FAILED = true, G_OWN = true, G_OVER = true, G_KIND = true, G_BOTH = true, G_KEEP = true, G_ORDER = true, G_CHECK = true, G_TURN = true).*
}
module mut_reply { // reply_names_all
  import srs42_base(G_REPLY = false, G_FAILED = true, G_OWN = true, G_OVER = true, G_KIND = true, G_BOTH = true, G_KEEP = true, G_ORDER = true, G_CHECK = true, G_TURN = true).*
}
module mut_failed { // reply_names_all
  import srs42_base(G_REPLY = true, G_FAILED = false, G_OWN = true, G_OVER = true, G_KIND = true, G_BOTH = true, G_KEEP = true, G_ORDER = true, G_CHECK = true, G_TURN = true).*
}
module mut_own { // reply_only_own
  import srs42_base(G_REPLY = true, G_FAILED = true, G_OWN = false, G_OVER = true, G_KIND = true, G_BOTH = true, G_KEEP = true, G_ORDER = true, G_CHECK = true, G_TURN = true).*
}
module mut_over { // beside_is_quiet
  import srs42_base(G_REPLY = true, G_FAILED = true, G_OWN = true, G_OVER = false, G_KIND = true, G_BOTH = true, G_KEEP = true, G_ORDER = true, G_CHECK = true, G_TURN = true).*
}
module mut_kind { // kinds_are_quiet
  import srs42_base(G_REPLY = true, G_FAILED = true, G_OWN = true, G_OVER = true, G_KIND = false, G_BOTH = true, G_KEEP = true, G_ORDER = true, G_CHECK = true, G_TURN = true).*
}
module mut_both { // screens_are_right
  import srs42_base(G_REPLY = true, G_FAILED = true, G_OWN = true, G_OVER = true, G_KIND = true, G_BOTH = false, G_KEEP = true, G_ORDER = true, G_CHECK = true, G_TURN = true).*
}
module mut_keep { // nothing_moved
  import srs42_base(G_REPLY = true, G_FAILED = true, G_OWN = true, G_OVER = true, G_KIND = true, G_BOTH = true, G_KEEP = false, G_ORDER = true, G_CHECK = true, G_TURN = true).*
}
module mut_order { // named_exists
  import srs42_base(G_REPLY = true, G_FAILED = true, G_OWN = true, G_OVER = true, G_KIND = true, G_BOTH = true, G_KEEP = true, G_ORDER = false, G_CHECK = true, G_TURN = true).*
}
module mut_check { // check_names_all
  import srs42_base(G_REPLY = true, G_FAILED = true, G_OWN = true, G_OVER = true, G_KIND = true, G_BOTH = true, G_KEEP = true, G_ORDER = true, G_CHECK = false, G_TURN = true).*
}
module mut_turn { // check_only_turn
  import srs42_base(G_REPLY = true, G_FAILED = true, G_OWN = true, G_OVER = true, G_KIND = true, G_BOTH = true, G_KEEP = true, G_ORDER = true, G_CHECK = true, G_TURN = false).*
}
