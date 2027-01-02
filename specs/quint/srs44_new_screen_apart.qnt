// SRS-44: a page with up to three boards. The user selects, draws and sends messages; an agent draws into a board or makes a
// new one, with or without following the rules. Each G_ constant is one rule of the SRS. Switched off, it gives a mutant
// that must break the invariant beside it.
module srs44_base {
  const G_TOLD: bool   // FR-1.1 the message says that the selected board has layers
  const G_EMPTY: bool  // FR-1.2 it never says that a board is empty
  const G_COVER: bool  // FR-2.1 the answer says that older layers were covered
  const G_BOARD: bool  // FR-2.2 and that a new board lies over another one
  const G_GLASS: bool  // FR-2.3 a see-through layer covers nothing
  const G_ORDER: bool  // FR-2.3 nor does one below the older layers
  const G_OWN: bool    // FR-2.3 layers of this turn are not older ones
  const G_FRESH: bool  // FR-2.4 the free place is read after the write
  const G_ONCE: bool   // FR-2.5 once for each screen and turn
  const G_KEEP: bool   // FR-3.1 the plugin moves nothing

  pure val IDS = 1.to(3)
  pure val PLACES = 0.to(4)

  // old: layers from before this turn. mine: layers the agent made in this turn. Two boards with the same place overlap
  type Board = { on: bool, at: int, old: int, mine: int }

  pure def free(b: int -> Board): int = IDS.fold(0, (m, i) => if (b.get(i).on and b.get(i).at >= m) b.get(i).at + 1 else m)
  // the screens that board i lies over
  pure def under(b: int -> Board, i: int): Set[int] =
    IDS.filter(j => j != i and b.get(j).on and b.get(j).at == b.get(i).at and b.get(j).old + b.get(j).mine > 0)

  var boards: int -> Board
  var meant: int -> Board     // the boards as the last act of the user or the agent left them
  var selected: int           // 0 is none
  var count: int              // its layers when it was selected
  var block: str              // what the message says about it: "", "layers" or "empty"
  var last: str               // "message", "draw", "board" or "other"
  var wrote: int
  var cover: str              // the last layer: "solid", "glass", "below" or "small"
  var named: Set[int]
  var place: int              // the free place in the answer
  var early: int              // the free place when the turn began
  var times: int -> int       // how often each screen was named in this turn
  var apart: bool             // a new screen was taken out of an old one

  action init = {
    val none = IDS.mapBy(_ => { on: false, at: 0, old: 0, mine: 0 })
    all {
      boards' = none, meant' = none, selected' = 0, count' = 0, block' = "", last' = "other", wrote' = 0, cover' = "small", named' = Set(),
      place' = 0, early' = 0, times' = IDS.mapBy(_ => 0), apart' = false,
    }
  }

  action page(b: int -> Board, kind: str): bool = all { boards' = b, meant' = b, last' = kind, named' = Set(), wrote' = 0, cover' = "small" }
  action restSame = all { selected' = selected, count' = count, block' = block, place' = place, early' = early, times' = times }

  action userDraws(i: int, at: int): bool = {
    val b = boards.get(i)
    all { page(boards.set(i, if (b.on) { ...b, old: b.old + 1 } else { on: true, at: at, old: 0, mine: 0 }), "other"), restSame, apart' = apart }
  }

  action choose(i: int): bool = all {
    boards.get(i).on, page(boards, "other"), selected' = i, count' = boards.get(i).old + boards.get(i).mine,
    block' = block, place' = place, early' = early, times' = times, apart' = apart,
  }

  // a new turn: all that is there is older now
  action message = all {
    page(boards.keys().mapBy(i => { ...boards.get(i), old: boards.get(i).old + boards.get(i).mine, mine: 0 }), "message"),
    block' = if (selected == 0) "" else if (count > 0) (if (G_TOLD) "layers" else "") else if (G_EMPTY) "" else "empty",
    selected' = selected, count' = count, place' = place, early' = free(boards), times' = IDS.mapBy(_ => 0), apart' = apart,
  }

  // after a write to board i: the answer names one screen, the written one or one below it, that it has not named yet
  action answer(b: int -> Board, i: int, kind: str, c: str, screens: Set[int]): bool = {
    val open = screens.filter(s => not(G_ONCE) or times.get(s) == 0)
    val screen = open.fold(0, (m, s) => if (m == 0 or s < m) s else m)
    val tells = screen != 0
    all {
      meant' = b, boards' = if (tells and not(G_KEEP)) b.set(i, { ...b.get(i), at: free(b) }) else b,
      last' = kind, wrote' = i, cover' = c, named' = if (tells) Set(screen) else Set(), place' = if (G_FRESH) free(b) else early,
      times' = if (tells) times.set(screen, times.get(screen) + 1) else times,
      selected' = selected, count' = count, block' = block, early' = early, apart' = apart,
    }
  }

  action draw(i: int, c: str): bool = {
    val b = boards.get(i)
    val covers = c == "solid" or (c == "glass" and not(G_GLASS)) or (c == "below" and not(G_ORDER))
    all { b.on, answer(boards.set(i, { ...b, mine: b.mine + 1 }), i, "draw", c,
      if (G_COVER and covers and (b.old > 0 or (not(G_OWN) and b.mine > 0))) Set(i) else Set()) }
  }

  action newBoard(i: int, at: int): bool = {
    val b = boards.set(i, { on: true, at: at, old: 0, mine: 1 })
    all { not(boards.get(i).on), answer(b, i, "board", "small", if (G_BOARD) under(b, i) else Set()) }
  }

  // the agent follows the answer: its layers go to a new board at the free place
  action follow(i: int, j: int): bool = all {
    last == "draw", named.contains(i), not(boards.get(j).on),
    page(boards.set(i, { ...boards.get(i), mine: 0 }).set(j, { on: true, at: place, old: 0, mine: boards.get(i).mine }), "other"),
    restSame, apart' = true,
  }

  action step = {
    nondet i = IDS.oneOf()
    nondet j = IDS.oneOf()
    nondet at = PLACES.oneOf()
    nondet c = Set("solid", "glass", "below", "small").oneOf()
    any { userDraws(i, at), choose(i), message, draw(i, c), draw(i, c), newBoard(i, at), follow(i, j) }
  }

  // --- what must hold
  val full_is_told = (last == "message" and selected != 0 and count > 0) implies block == "layers"                       // FR-1.1
  val never_called_empty = (last == "message" and block == "empty") implies boards.get(selected).old == 0                // FR-1.2
  val cover_is_said = (last == "draw" and cover == "solid" and meant.get(wrote).old > 0) implies times.get(wrote) > 0     // FR-2.1
  val board_is_said = (last == "board" and under(meant, wrote) != Set())
    implies under(meant, wrote).exists(j => times.get(j) > 0)                                                            // FR-2.2
  val only_solid = (last == "draw" and named != Set()) implies cover == "solid"                                          // FR-2.3
  val own_is_quiet = last == "draw" implies named.forall(i => meant.get(i).old > 0)                                      // FR-2.3
  val place_is_free = named != Set() implies IDS.forall(i => meant.get(i).on implies meant.get(i).at < place)            // FR-2.4
  val said_once = IDS.forall(i => times.get(i) <= 1)                                                                     // FR-2.5
  val nothing_moved = boards == meant                                                                                    // FR-3.1

  val all_inv = and {
    full_is_told, never_called_empty, cover_is_said, board_is_said, only_solid, own_is_quiet, place_is_free, said_once, nothing_moved,
  }

  // witnesses: each must be violated, which shows that the state is reached
  val w_case = not(last == "draw" and named.contains(selected) and block == "layers")     // the case of SRS-44 §1
  val w_apart = not(apart)                                                                // repaired with the answer
  val w_board = not(last == "board" and named != Set())
  val w_add = not(last == "draw" and wrote == selected and block == "layers" and cover == "small")
  val w_late = not(last == "message" and selected != 0 and count == 0 and boards.get(selected).old > 0)  // filled after it was selected
}

module srs44_new_screen_apart {
  import srs44_base(G_TOLD = true, G_EMPTY = true, G_COVER = true, G_GLASS = true, G_ORDER = true, G_OWN = true, G_BOARD = true, G_FRESH = true, G_ONCE = true, G_KEEP = true).*
}
module mut_told { // full_is_told
  import srs44_base(G_TOLD = false, G_EMPTY = true, G_COVER = true, G_GLASS = true, G_ORDER = true, G_OWN = true, G_BOARD = true, G_FRESH = true, G_ONCE = true, G_KEEP = true).*
}
module mut_empty { // never_called_empty
  import srs44_base(G_TOLD = true, G_EMPTY = false, G_COVER = true, G_GLASS = true, G_ORDER = true, G_OWN = true, G_BOARD = true, G_FRESH = true, G_ONCE = true, G_KEEP = true).*
}
module mut_cover { // cover_is_said
  import srs44_base(G_TOLD = true, G_EMPTY = true, G_COVER = false, G_GLASS = true, G_ORDER = true, G_OWN = true, G_BOARD = true, G_FRESH = true, G_ONCE = true, G_KEEP = true).*
}
module mut_glass { // only_solid
  import srs44_base(G_TOLD = true, G_EMPTY = true, G_COVER = true, G_GLASS = false, G_ORDER = true, G_OWN = true, G_BOARD = true, G_FRESH = true, G_ONCE = true, G_KEEP = true).*
}
module mut_order { // only_solid
  import srs44_base(G_TOLD = true, G_EMPTY = true, G_COVER = true, G_GLASS = true, G_ORDER = false, G_OWN = true, G_BOARD = true, G_FRESH = true, G_ONCE = true, G_KEEP = true).*
}
module mut_own { // own_is_quiet
  import srs44_base(G_TOLD = true, G_EMPTY = true, G_COVER = true, G_GLASS = true, G_ORDER = true, G_OWN = false, G_BOARD = true, G_FRESH = true, G_ONCE = true, G_KEEP = true).*
}
module mut_board { // board_is_said
  import srs44_base(G_TOLD = true, G_EMPTY = true, G_COVER = true, G_GLASS = true, G_ORDER = true, G_OWN = true, G_BOARD = false, G_FRESH = true, G_ONCE = true, G_KEEP = true).*
}
module mut_fresh { // place_is_free
  import srs44_base(G_TOLD = true, G_EMPTY = true, G_COVER = true, G_GLASS = true, G_ORDER = true, G_OWN = true, G_BOARD = true, G_FRESH = false, G_ONCE = true, G_KEEP = true).*
}
module mut_once { // said_once
  import srs44_base(G_TOLD = true, G_EMPTY = true, G_COVER = true, G_GLASS = true, G_ORDER = true, G_OWN = true, G_BOARD = true, G_FRESH = true, G_ONCE = false, G_KEEP = true).*
}
module mut_keep { // nothing_moved
  import srs44_base(G_TOLD = true, G_EMPTY = true, G_COVER = true, G_GLASS = true, G_ORDER = true, G_OWN = true, G_BOARD = true, G_FRESH = true, G_ONCE = true, G_KEEP = false).*
}
