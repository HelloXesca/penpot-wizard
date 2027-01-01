// SRS-37 FR-5.3, FR-6 and FR-7: what a turn leaves behind when it ends late, when it opened another page, and when
// the plugin is closed in the middle of a write. Two conversations, three turns, two pages.
// Each G_ constant is one rule of the SRS. Switched off, it gives a mutant that must break the invariant beside it.
module srs37_turn_base {
  const G_OWN: bool     // FR-6.1 an answer is stored in the conversation its message was sent in
  const G_KEEP: bool    // FR-6.1 a late answer is stored too
  const G_NEWER: bool   // FR-6.2 a late answer does not end a newer turn
  const G_GONE: bool    // FR-6.3 an answer for a deleted conversation is dropped
  const G_BACK: bool    // FR-7.1 the user is back on their page when the turn ends
  const G_MOVED: bool   // FR-7.2 unless they opened a page themselves
  const G_BLOCK: bool   // FR-5.3 no undo block stays open after the plugin is closed
  const G_LAST: bool    // FR-7.1 a turn that ends while a call or a build runs is remembered: the last of them goes back

  pure val CONVS = Set(1, 2)
  pure val TURNS = Set(1, 2, 3)
  pure val PAGES = Set(1, 2)

  var exists_: Set[int]                          // conversations that exist
  var openConv: int
  var turn: int -> { conv: int, state: str }     // "none", "running", "late" (stopped, its answer is still coming), "ended"
  var live: int                                  // the turn the panel waits for, 0: none
  var stored: Set[{ turn: int, conv: int }]
  var page: int
  var home: int                                  // the user's page: where they were, or the one they opened since
  var plugin: bool
  var call: bool                                 // a call or a build that can still open a page is running
  var block: bool                                // an undo block of the plugin is open in Penpot
  var last: { act: str, arg: int, live: int, page: int, kept: bool }   // the last step, and the state before it
  var saw: { late: bool, dropped: bool, back: bool, stayed: bool, cut: bool, lateCall: bool }

  def step_(act: str, arg: int): { act: str, arg: int, live: int, page: int, kept: bool } =
    { act: act, arg: arg, live: live, page: page, kept: act == "answer" and exists_.contains(turn.get(arg).conv) }

  action init = all {
    exists_' = CONVS, openConv' = 1, turn' = TURNS.mapBy(_ => { conv: 0, state: "none" }), live' = 0, stored' = Set(),
    page' = 1, home' = 1, plugin' = true, block' = false, last' = { act: "none", arg: 1, live: 0, page: 1, kept: false },
    call' = false,
    saw' = { late: false, dropped: false, back: false, stayed: false, cut: false, lateCall: false },
  }

  action send(t: int): bool = all {
    plugin, live == 0, turn.get(t).state == "none",
    turn' = turn.set(t, { conv: openConv, state: "running" }), live' = t,
    home' = if (call and G_LAST) home else page, call' = call,   // the page of a call that still runs is not the user's choice
    exists_' = exists_, openConv' = openConv, stored' = stored, page' = page, plugin' = plugin, block' = block,
    last' = step_("other", 1), saw' = saw,
  }

  // where the user is when a turn ends
  def pageAtEnd: int = if (G_BACK and not(call and G_LAST)) home else page
  // Stop: the panel waits 5 s and then goes on without the answer
  action stop = all {
    live != 0, not(block),
    turn' = turn.set(live, { ...turn.get(live), state: "late" }), live' = 0, page' = pageAtEnd, call' = call,
    exists_' = exists_, openConv' = openConv, stored' = stored, home' = home, plugin' = plugin, block' = block,
    last' = step_("other", 1), saw' = saw,
  }

  action answer(t: int): bool = {
    val isLive = t == live
    val target = if (G_OWN) turn.get(t).conv else openConv
    val drop = G_GONE and not(exists_.contains(turn.get(t).conv))
    all {
      plugin, turn.get(t).state.in(Set("running", "late")), isLive implies not(block),
      turn' = turn.set(t, { ...turn.get(t), state: "ended" }),
      stored' = if (drop or (not(isLive) and not(G_KEEP))) stored else stored.union(Set({ turn: t, conv: target })),
      live' = if (isLive or not(G_NEWER)) 0 else live,
      page' = if (isLive) pageAtEnd else page,
      call' = call,
      last' = step_("answer", t),
      saw' = { ...saw, late: saw.late or (not(isLive) and not(drop) and openConv != turn.get(t).conv), dropped: saw.dropped or drop,
        back: saw.back or (isLive and page != home and G_BACK and not(call and G_LAST)) },
      exists_' = exists_, openConv' = openConv, home' = home, plugin' = plugin, block' = block,
    }
  }

  action openConversation(c: int): bool = all {
    live == 0, exists_.contains(c),
    openConv' = c,
    exists_' = exists_, turn' = turn, live' = live, stored' = stored, page' = page, home' = home, plugin' = plugin,
    block' = block, last' = step_("other", 1), saw' = saw,
    call' = call,
  }

  action deleteConversation(c: int): bool = all {
    live == 0, c != openConv, exists_.contains(c),
    exists_' = exists_.exclude(Set(c)), stored' = stored.filter(a => a.conv != c),
    openConv' = openConv, turn' = turn, live' = live, page' = page, home' = home, plugin' = plugin, block' = block,
    last' = step_("other", 1), saw' = saw,
    call' = call,
  }

  action agentOpensPage(p: int): bool = all {
    plugin, live != 0, p != page, not(block),
    page' = p,
    exists_' = exists_, openConv' = openConv, turn' = turn, live' = live, stored' = stored, home' = home,
    plugin' = plugin, block' = block, last' = step_("other", 1), saw' = saw,
    call' = call,
  }

  action startCall = all {
    plugin, live != 0, not(call), not(block), call' = true,
    exists_' = exists_, openConv' = openConv, turn' = turn, live' = live, stored' = stored, page' = page, home' = home,
    plugin' = plugin, block' = block, last' = step_("other", 1), saw' = saw,
  }

  // the call or build ends and opens page p (or the one that is open). With no turn left, the user goes back after it
  action endCall(p: int): bool = all {
    plugin, call, not(block), call' = false,
    page' = if (live == 0 and G_LAST and G_BACK) home else p,
    saw' = { ...saw, lateCall: saw.lateCall or (live == 0 and p != home) },
    exists_' = exists_, openConv' = openConv, turn' = turn, live' = live, stored' = stored, home' = home,
    plugin' = plugin, block' = block, last' = step_("endCall", p),
  }

  action userOpensPage(p: int): bool = all {
    p != page,
    page' = p, home' = if (G_MOVED) p else home,
    last' = step_("userPage", p),
    saw' = { ...saw, stayed: saw.stayed or (live != 0 and home != p) },
    exists_' = exists_, openConv' = openConv, turn' = turn, live' = live, stored' = stored, plugin' = plugin, block' = block,
    call' = call,
  }

  action beginWrite = all {
    plugin, live != 0, not(block), block' = true,
    exists_' = exists_, openConv' = openConv, turn' = turn, live' = live, stored' = stored, page' = page, home' = home,
    plugin' = plugin, last' = step_("other", 1), saw' = saw,
    call' = call,
  }

  action endWrite = all {
    plugin, block, block' = false,
    exists_' = exists_, openConv' = openConv, turn' = turn, live' = live, stored' = stored, page' = page, home' = home,
    plugin' = plugin, last' = step_("other", 1), saw' = saw,
    call' = call,
  }

  // closed at any moment, also in the middle of a write. No answer comes after that
  action closePlugin = all {
    plugin, plugin' = false, block' = (block and not(G_BLOCK)), live' = 0, call' = false,
    turn' = TURNS.mapBy(t => if (turn.get(t).state.in(Set("running", "late"))) { ...turn.get(t), state: "ended" } else turn.get(t)),
    saw' = { ...saw, cut: saw.cut or block },
    exists_' = exists_, openConv' = openConv, stored' = stored, page' = page, home' = page, last' = step_("other", 1),
  }

  action openPlugin = all {
    not(plugin), plugin' = true,
    exists_' = exists_, openConv' = openConv, turn' = turn, live' = live, stored' = stored, page' = page, home' = home,
    block' = block, last' = step_("other", 1), saw' = saw,
    call' = call,
  }

  action step = {
    nondet t = TURNS.oneOf()
    nondet c = CONVS.oneOf()
    nondet p = PAGES.oneOf()
    any {
      send(t), stop, answer(t), openConversation(c), deleteConversation(c), agentOpensPage(p), userOpensPage(p),
      beginWrite, endWrite, closePlugin, openPlugin, startCall, endCall(p),
    }
  }

  // FR-6.1
  val own_conversation = stored.forall(a => a.conv == turn.get(a.turn).conv)
  // FR-6.1: and it is not lost while that conversation exists
  val answer_is_kept = (last.act == "answer" and last.kept) implies stored.exists(a => a.turn == last.arg)
  // FR-6.2
  val newer_turn_goes_on = (last.act == "answer" and last.arg != last.live) implies and { live == last.live, page == last.page }
  // FR-6.3
  val no_ghost_answer = stored.forall(a => exists_.contains(a.conv))
  // FR-7.1: with no turn, call or build running and the plugin open, the user is on their own page
  val back_on_page = (plugin and live == 0 and not(call)) implies page == home
  // FR-7.1: also when the turn ended first: after the last call the user is on their own page, or on one they chose
  val back_after_last_call = (last.act == "endCall" and plugin and live == 0) implies page == home
  // FR-7.2
  val own_move_counts = last.act == "userPage" implies home == last.arg
  // FR-5.3
  val undo_is_free = not(plugin) implies not(block)

  val all_inv = and { own_conversation, answer_is_kept, newer_turn_goes_on, no_ghost_answer, back_on_page, back_after_last_call, own_move_counts,
    undo_is_free }

  // witnesses: each must be violated, which shows that the state is reached
  val w_late = not(saw.late)         // a late answer was stored while another conversation was open
  val w_dropped = not(saw.dropped)   // an answer for a deleted conversation was dropped
  val w_back = not(saw.back)         // the user was brought back to their page
  val w_stayed = not(saw.stayed)     // the user opened a page during a turn
  val w_cut = not(saw.cut)           // the plugin was closed in the middle of a write
  val w_late_call = not(saw.lateCall) // a call ended after its turn and had opened another page
}

module srs37_turn_end {
  import srs37_turn_base(G_OWN = true, G_KEEP = true, G_NEWER = true, G_GONE = true, G_BACK = true, G_MOVED = true, G_BLOCK = true, G_LAST = true).*
}
module mut_open_conversation { // own_conversation
  import srs37_turn_base(G_OWN = false, G_KEEP = true, G_NEWER = true, G_GONE = true, G_BACK = true, G_MOVED = true, G_BLOCK = true, G_LAST = true).*
}
module mut_late_lost { // answer_is_kept
  import srs37_turn_base(G_OWN = true, G_KEEP = false, G_NEWER = true, G_GONE = true, G_BACK = true, G_MOVED = true, G_BLOCK = true, G_LAST = true).*
}
module mut_late_ends_newer { // newer_turn_goes_on
  import srs37_turn_base(G_OWN = true, G_KEEP = true, G_NEWER = false, G_GONE = true, G_BACK = true, G_MOVED = true, G_BLOCK = true, G_LAST = true).*
}
module mut_ghost_answer { // no_ghost_answer
  import srs37_turn_base(G_OWN = true, G_KEEP = true, G_NEWER = true, G_GONE = false, G_BACK = true, G_MOVED = true, G_BLOCK = true, G_LAST = true).*
}
module mut_left_on_page { // back_on_page
  import srs37_turn_base(G_OWN = true, G_KEEP = true, G_NEWER = true, G_GONE = true, G_BACK = false, G_MOVED = true, G_BLOCK = true, G_LAST = true).*
}
module mut_left_by_last_call { // back_after_last_call
  import srs37_turn_base(G_OWN = true, G_KEEP = true, G_NEWER = true, G_GONE = true, G_BACK = true, G_MOVED = true, G_BLOCK = true, G_LAST = false).*
}
module mut_pulled_back { // own_move_counts
  import srs37_turn_base(G_OWN = true, G_KEEP = true, G_NEWER = true, G_GONE = true, G_BACK = true, G_MOVED = false, G_BLOCK = true, G_LAST = true).*
}
module mut_open_block { // undo_is_free
  import srs37_turn_base(G_OWN = true, G_KEEP = true, G_NEWER = true, G_GONE = true, G_BACK = true, G_MOVED = true, G_BLOCK = false, G_LAST = true).*
}
