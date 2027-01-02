// SRS-43: one screen and up to three parts in it, along one axis. An agent makes or moves one or two parts with a tool or a
// script, and can check the screen; the user moves parts by hand. Each G_ constant is one rule of the SRS. Switched off,
// it gives a mutant that must break the invariant beside it.
module srs43_base {
  const G_SAY: bool     // FR-1.1 the answer names a part that left the screen
  const G_NEW: bool     // FR-1.1 also a new one
  const G_HINT: bool    // FR-1.3 the numbers of the hint are counted from the direct parent
  const G_CHECK: bool   // FR-1.4 check-layout names it again
  const G_BEFORE: bool  // FR-2.1 what was outside before is quiet
  const G_WHOLE: bool   // FR-2.2 what is partly inside is quiet
  const G_ROW: bool     // FR-2.3 what belongs to a row, or is placed by a layout, is quiet
  const G_CLIP: bool    // FR-2.4 a screen that does not clip hides nothing
  const G_STILL: bool   // FR-1.4, FR-2.1 the check names only what is still where the agent put it
  const G_KEEP: bool    // FR-3.1 the plugin moves nothing

  pure val IDS = 1.to(3)
  pure val SIZE = 10      // the screen goes from 0 to 10
  pure val WIDE = 2       // a part
  pure val NUMBERS = (-4).to(12)

  // at: counted from the screen. origin: where its direct parent starts, 0 when that is the screen itself
  type Part = { on: bool, at: int, origin: int, row: bool }
  type Named = { id: int, hint: bool, number: int }

  pure def outside(at: int): bool = at + WIDE <= 0 or at >= SIZE
  pure def whole(at: int): bool = at >= 0 and at + WIDE <= SIZE

  var parts: int -> Part
  var before: int -> Part       // the page before the last write
  var meant: int -> Part        // the page as the last write of the agent or the user left it
  var clips: bool
  var wrote: Set[int]           // what the last write of the agent wrote
  var asked: int                // the number that the agent gave as the place in the parent
  var last: str                 // "write", "check" or "other"
  var named: Set[Named]
  var said: int -> int          // the record of the turn: the place of each part when it was named; 99 is none
  var ours: Set[int]            // named in this turn, and not touched by the user since
  var back: bool                // a part was put back with the hint

  def ids(s: Set[Named]): Set[int] = s.map(n => n.id)
  def off(p: Part): bool = p.on and (if (G_WHOLE) outside(p.at) else not(whole(p.at)))
  def told(p: Part, old: Part): bool = and {
    off(p), not(G_CLIP) or clips, not(G_ROW and p.row),
    if (old.on) (not(G_BEFORE) or not(outside(old.at))) else G_NEW,
  }

  action init = {
    nondet c = Set(true, true, false).oneOf()
    val none = IDS.mapBy(_ => { on: false, at: 0, origin: 0, row: false })
    all {
      parts' = none, before' = none, meant' = none, clips' = c, wrote' = Set(), asked' = 0, last' = "other", named' = Set(),
      said' = IDS.mapBy(_ => 99), ours' = Set(), back' = false,
    }
  }

  // one part by a tool, two by a script
  action write(i: int, j: int, n: int, origin: int, row: bool): bool = {
    val own = Set(i, j)
    val page = parts.keys().mapBy(k =>
      if (not(own.contains(k))) parts.get(k)
      else if (parts.get(k).on) { ...parts.get(k), at: parts.get(k).origin + n }
      else { on: true, at: origin + n, origin: origin, row: row })
    val says = if (G_SAY) own.filter(k => told(page.get(k), parts.get(k))) else Set()
    all {
      parts' = if (G_KEEP) page else page.keys().mapBy(k => if (says.contains(k)) { ...page.get(k), at: 0 } else page.get(k)),
      before' = parts, meant' = page, wrote' = own, asked' = n, last' = "write",
      named' = says.map(k => {
        id: k, hint: i == j and page.get(k).origin != 0 and whole(n), number: if (G_HINT) n - page.get(k).origin else n,
      }),
      said' = said.keys().mapBy(k => if (says.contains(k)) page.get(k).at else if (own.contains(k)) 99 else said.get(k)),
      ours' = ours.exclude(own).union(says),
      clips' = clips, back' = back,
    }
  }

  action follow = {
    nondet n = named.oneOf()
    val page = parts.set(n.id, { ...parts.get(n.id), at: parts.get(n.id).origin + n.number })
    all {
      last == "write", n.hint, parts' = page, before' = parts, meant' = page, wrote' = Set(), asked' = asked, last' = "other", named' = Set(),
      said' = said.set(n.id, 99), ours' = ours.exclude(Set(n.id)), clips' = clips, back' = true,
    }
  }

  action check = {
    val again = if (G_CHECK) IDS.filter(k => said.get(k) != 99 and parts.get(k).on and (not(G_STILL) or parts.get(k).at == said.get(k))) else Set()
    all {
      named' = again.map(k => { id: k, hint: false, number: 0 }), last' = "check",
      parts' = parts, before' = before, meant' = parts, wrote' = Set(), asked' = asked, said' = said, ours' = ours, clips' = clips, back' = back,
    }
  }

  // by hand: to another place
  action userMoves(i: int, at: int): bool = all {
    parts.get(i).on, at != parts.get(i).at,
    parts' = parts.set(i, { ...parts.get(i), at: at }), before' = parts, meant' = parts.set(i, { ...parts.get(i), at: at }),
    wrote' = Set(), asked' = asked, last' = "other", named' = Set(), said' = if (said.get(i) == at) said.set(i, 99) else said,
    ours' = ours.exclude(Set(i)), clips' = clips, back' = back,
  }

  action newTurn = all {
    parts' = parts, before' = parts, meant' = parts, wrote' = Set(), asked' = asked, last' = "other", named' = Set(),
    said' = IDS.mapBy(_ => 99), ours' = Set(), clips' = clips, back' = back,
  }

  action step = {
    nondet i = IDS.oneOf()
    nondet j = IDS.oneOf()
    nondet n = NUMBERS.oneOf()
    nondet origin = Set(0, 0, 3, 7).oneOf()
    nondet row = Set(true, false).oneOf()
    any { write(i, i, n, origin, row), write(i, j, n, origin, row), follow, check, userMoves(i, n), newTurn }
  }

  // --- what must hold, said about the page
  def lost(p: Part): bool = and { p.on, outside(p.at), clips, not(p.row) }

  // FR-1.1
  val left_is_said = (last == "write") implies
    wrote.forall(k => (lost(meant.get(k)) and not(before.get(k).on and outside(before.get(k).at))) implies ids(named).contains(k))
  // FR-1.3: who follows the hint gets the place that was asked for, counted from the screen
  val hint_is_right = named.forall(n => n.hint implies parts.get(n.id).origin + n.number == asked)
  // FR-1.4
  val check_says_again = (last == "check") implies ours.forall(k => ids(named).contains(k))
  val check_is_ours = (last == "check") implies ids(named).subseteq(ours)
  // FR-2.1
  val parked_is_quiet = (last == "write") implies ids(named).forall(k => wrote.contains(k) and not(before.get(k).on and outside(before.get(k).at)))
  // FR-2.2
  val partly_is_quiet = ids(named).forall(k => outside(meant.get(k).at))
  // FR-2.3
  val row_is_quiet = ids(named).forall(k => not(meant.get(k).row))
  // FR-2.4
  val open_is_quiet = not(clips) implies named == Set()
  // FR-3.1
  val nothing_moved = parts == meant

  val all_inv = and {
    left_is_said, hint_is_right, check_says_again, check_is_ours, parked_is_quiet, partly_is_quiet, row_is_quiet, open_is_quiet, nothing_moved,
  }

  // witnesses: each must be violated, which shows that the state is reached
  val w_case = not(last == "write" and named.exists(n => n.hint and before.get(n.id).on))   // the case of SRS-43 §1
  val w_new = not(last == "write" and named.exists(n => not(before.get(n.id).on)))
  val w_back = not(back)                                                                   // put back with the hint
  val w_again = not(last == "check" and named != Set())
  val w_parked = not(last == "write" and wrote.exists(k => lost(parts.get(k)) and not(ids(named).contains(k))))
}

module srs43_moved_off_screen {
  import srs43_base(G_SAY = true, G_NEW = true, G_HINT = true, G_CHECK = true, G_BEFORE = true, G_WHOLE = true, G_ROW = true, G_CLIP = true, G_STILL = true, G_KEEP = true).*
}
module mut_say { // left_is_said
  import srs43_base(G_SAY = false, G_NEW = true, G_HINT = true, G_CHECK = true, G_BEFORE = true, G_WHOLE = true, G_ROW = true, G_CLIP = true, G_STILL = true, G_KEEP = true).*
}
module mut_new { // left_is_said
  import srs43_base(G_SAY = true, G_NEW = false, G_HINT = true, G_CHECK = true, G_BEFORE = true, G_WHOLE = true, G_ROW = true, G_CLIP = true, G_STILL = true, G_KEEP = true).*
}
module mut_hint { // hint_is_right
  import srs43_base(G_SAY = true, G_NEW = true, G_HINT = false, G_CHECK = true, G_BEFORE = true, G_WHOLE = true, G_ROW = true, G_CLIP = true, G_STILL = true, G_KEEP = true).*
}
module mut_check { // check_says_again
  import srs43_base(G_SAY = true, G_NEW = true, G_HINT = true, G_CHECK = false, G_BEFORE = true, G_WHOLE = true, G_ROW = true, G_CLIP = true, G_STILL = true, G_KEEP = true).*
}
module mut_before { // parked_is_quiet
  import srs43_base(G_SAY = true, G_NEW = true, G_HINT = true, G_CHECK = true, G_BEFORE = false, G_WHOLE = true, G_ROW = true, G_CLIP = true, G_STILL = true, G_KEEP = true).*
}
module mut_whole { // partly_is_quiet
  import srs43_base(G_SAY = true, G_NEW = true, G_HINT = true, G_CHECK = true, G_BEFORE = true, G_WHOLE = false, G_ROW = true, G_CLIP = true, G_STILL = true, G_KEEP = true).*
}
module mut_row { // row_is_quiet
  import srs43_base(G_SAY = true, G_NEW = true, G_HINT = true, G_CHECK = true, G_BEFORE = true, G_WHOLE = true, G_ROW = false, G_CLIP = true, G_STILL = true, G_KEEP = true).*
}
module mut_clip { // open_is_quiet
  import srs43_base(G_SAY = true, G_NEW = true, G_HINT = true, G_CHECK = true, G_BEFORE = true, G_WHOLE = true, G_ROW = true, G_CLIP = false, G_STILL = true, G_KEEP = true).*
}
module mut_still { // check_is_ours
  import srs43_base(G_SAY = true, G_NEW = true, G_HINT = true, G_CHECK = true, G_BEFORE = true, G_WHOLE = true, G_ROW = true, G_CLIP = true, G_STILL = false, G_KEEP = true).*
}
module mut_keep { // nothing_moved
  import srs43_base(G_SAY = true, G_NEW = true, G_HINT = true, G_CHECK = true, G_BEFORE = true, G_WHOLE = true, G_ROW = true, G_CLIP = true, G_STILL = true, G_KEEP = false).*
}
