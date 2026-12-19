// SRS-12: the canvas selection as message context (a chip under the message box, sent to the agent).
// Sources modelled: src/plugin/selection.js (selectionchange forwarding with a sequence number, the
// GET_SELECTION snapshot), src/stores/canvasSelectionStore.js (the panel store and "leave out"),
// src/components/Chat/Footer/SelectionChip.jsx, src/stores/conversationActionsStore.js (the selection is captured at
// send for the whole turn) and src/assets/tools/agentsTools.js (sub-agents get the turn's selection).
//
// State: the shapes that exist, Penpot's selection, the plugin's sequence counter, the ordered
// channel of selection events, the snapshot reply (answered on a separate path, so it can arrive
// after newer events), the chip shown in the panel, the "leave out" state, and the running turn.
//
// The G_* vals are guards. All are true in the product model. Flipping one to false in a scratch
// copy is the non-vacuity mutant: the matching invariant must then be violated.
//
// Abstractions: three shapes (0..2); a selection is a set of shape ids; names, types, pages, the
// 50-shape cap and text escaping are not modelled. The event queue is bounded at 3 messages.
module srs12_selection_context {
  val G_SEQ          = true  // FR-1.3, FR-2.2: the UI ignores a selection message older than the one it shows
  val G_SEND_SHOWN   = true  // FR-4.1: the message carries the selection the chip shows, not a fresh read
  val G_CAPTURE      = true  // FR-6.1, FR-5.4: every call in a turn gets the selection captured at send
  val G_UNDISMISS    = true  // FR-3.5: a new selection brings the chip back after "leave out"
  val G_RESET_DISMISS = true // FR-3.5: "leave out" applies to the next message only

  pure val SHAPES = 0.to(2)
  pure val MAXQ = 3

  var alive: Set[int]
  var penpotSel: Set[int]
  var seq: int                              // plugin: sequence number of the last selection message
  var events: List[(int, Set[int])]         // plugin -> panel selection events, in order
  var replyPending: bool                    // the snapshot reply is on its way
  var reply: (int, Set[int])
  var chip: Set[int]                        // panel: the selection the chip shows
  var chipSeq: int
  var dismissed: bool                       // panel: "leave out" pressed for the next message
  var dismissedFor: Set[int]                // ghost: the chip when "leave out" was pressed
  var dismissNo: int                        // ghost: messages sent when "leave out" was pressed
  var sentCount: int
  var busy: bool
  var turnSel: Set[int]                     // the selection captured at send
  var shownAtSend: Set[int]                 // ghost: what the chip showed (empty if left out) at send
  var callSels: Set[Set[int]]               // selections given to the calls of this turn
  var dropped: bool                         // ghost: a stale message was ignored at least once
  var lastSendLeftOut: bool                 // ghost: the last message was sent with "leave out"

  // A selection message reaches the panel.
  action applyMsg(k: int, s: Set[int]): bool = all {
    val fresh = not(G_SEQ) or k > chipSeq
    all {
      chip' = if (fresh) s else chip,
      chipSeq' = if (fresh) k else chipSeq,
      dropped' = (dropped or not(fresh)),
      dismissed' = if (fresh and G_UNDISMISS and s != chip) false else dismissed,
    },
  }

  // The panel opens (or reloads): it shows nothing until the snapshot arrives.
  action init = all {
    nondet s = SHAPES.powerset().oneOf()
    all {
      alive' = SHAPES,
      penpotSel' = s,
      seq' = 0,
      events' = List(),
      replyPending' = true,
      reply' = (0, s),
    },
    chip' = Set(), chipSeq' = -1,
    dismissed' = false, dismissedFor' = Set(), dismissNo' = 0, sentCount' = 0,
    busy' = false, turnSel' = Set(), shownAtSend' = Set(), callSels' = Set(),
    dropped' = false, lastSendLeftOut' = false,
  }

  // The user clicks or shift-clicks (or a tool such as focus-shapes selects). Any time, also mid-turn.
  action userSelect = all {
    events.length() < MAXQ,
    nondet s = alive.powerset().oneOf()
    all {
      s != penpotSel,
      penpotSel' = s,
      seq' = seq + 1,
      events' = events.append((seq + 1, s)),
    },
    alive' = alive, replyPending' = replyPending, reply' = reply,
    chip' = chip, chipSeq' = chipSeq, dismissed' = dismissed, dismissedFor' = dismissedFor,
    dismissNo' = dismissNo, sentCount' = sentCount, busy' = busy, turnSel' = turnSel,
    shownAtSend' = shownAtSend, callSels' = callSels, dropped' = dropped,
    lastSendLeftOut' = lastSendLeftOut,
  }

  // A selected shape is deleted (by the user or the agent): Penpot drops it from the selection
  // and fires selectionchange (to confirm in Spike S-1).
  action deleteShape = all {
    events.length() < MAXQ,
    nondet d = alive.oneOf()
    val s = penpotSel.exclude(Set(d))
    all {
      alive' = alive.exclude(Set(d)),
      penpotSel' = s,
      seq' = if (s != penpotSel) seq + 1 else seq,
      events' = if (s != penpotSel) events.append((seq + 1, s)) else events,
    },
    replyPending' = replyPending, reply' = reply,
    chip' = chip, chipSeq' = chipSeq, dismissed' = dismissed, dismissedFor' = dismissedFor,
    dismissNo' = dismissNo, sentCount' = sentCount, busy' = busy, turnSel' = turnSel,
    shownAtSend' = shownAtSend, callSels' = callSels, dropped' = dropped,
    lastSendLeftOut' = lastSendLeftOut,
  }

  // The panel is reloaded: events in flight are lost, a new snapshot is requested.
  action reload = all {
    not(busy),
    alive' = alive, penpotSel' = penpotSel, seq' = seq,
    events' = List(), replyPending' = true, reply' = (seq, penpotSel),
    chip' = Set(), chipSeq' = -1,
    dismissed' = false, dismissedFor' = Set(), dismissNo' = sentCount, sentCount' = sentCount,
    busy' = busy, turnSel' = turnSel, shownAtSend' = shownAtSend, callSels' = callSels,
    dropped' = dropped, lastSendLeftOut' = lastSendLeftOut,
  }

  action deliverEvent = all {
    events.length() > 0,
    val m = events.head()
    applyMsg(m._1, m._2),
    events' = events.tail(),
    alive' = alive, penpotSel' = penpotSel, seq' = seq,
    replyPending' = replyPending, reply' = reply,
    dismissedFor' = dismissedFor, dismissNo' = dismissNo, sentCount' = sentCount, busy' = busy,
    turnSel' = turnSel, shownAtSend' = shownAtSend, callSels' = callSels,
    lastSendLeftOut' = lastSendLeftOut,
  }

  action deliverReply = all {
    replyPending,
    applyMsg(reply._1, reply._2),
    replyPending' = false,
    alive' = alive, penpotSel' = penpotSel, seq' = seq, events' = events, reply' = reply,
    dismissedFor' = dismissedFor, dismissNo' = dismissNo, sentCount' = sentCount, busy' = busy,
    turnSel' = turnSel, shownAtSend' = shownAtSend, callSels' = callSels,
    lastSendLeftOut' = lastSendLeftOut,
  }

  // The × on the chip: leave the selection out of the next message.
  action dismiss = all {
    chip.size() > 0,
    not(dismissed),
    dismissed' = true,
    dismissedFor' = chip,
    dismissNo' = sentCount,
    alive' = alive, penpotSel' = penpotSel, seq' = seq, events' = events,
    replyPending' = replyPending, reply' = reply, chip' = chip, chipSeq' = chipSeq,
    sentCount' = sentCount, busy' = busy, turnSel' = turnSel, shownAtSend' = shownAtSend,
    callSels' = callSels, dropped' = dropped, lastSendLeftOut' = lastSendLeftOut,
  }

  // A user message: capture the selection for the whole turn.
  action send = all {
    not(busy),
    val shown = if (dismissed) Set() else chip
    val attached = if (G_SEND_SHOWN) shown else (if (dismissed) Set() else penpotSel)
    all {
      turnSel' = attached,
      shownAtSend' = shown,
      callSels' = Set(attached),
    },
    busy' = true,
    sentCount' = sentCount + 1,
    lastSendLeftOut' = dismissed,
    dismissed' = if (G_RESET_DISMISS) false else dismissed,
    alive' = alive, penpotSel' = penpotSel, seq' = seq, events' = events,
    replyPending' = replyPending, reply' = reply, chip' = chip, chipSeq' = chipSeq,
    dismissedFor' = dismissedFor, dismissNo' = dismissNo, dropped' = dropped,
  }

  // send-query-to-agent or pass-conversation-to-agent inside the turn.
  action subCall = all {
    busy,
    val s = if (G_CAPTURE) turnSel else (if (dismissed) Set() else chip)
    callSels' = callSels.union(Set(s)),
    alive' = alive, penpotSel' = penpotSel, seq' = seq, events' = events,
    replyPending' = replyPending, reply' = reply, chip' = chip, chipSeq' = chipSeq,
    dismissed' = dismissed, dismissedFor' = dismissedFor, dismissNo' = dismissNo,
    sentCount' = sentCount, busy' = busy, turnSel' = turnSel, shownAtSend' = shownAtSend,
    dropped' = dropped, lastSendLeftOut' = lastSendLeftOut,
  }

  action finish = all {
    busy,
    busy' = false,
    callSels' = Set(),
    alive' = alive, penpotSel' = penpotSel, seq' = seq, events' = events,
    replyPending' = replyPending, reply' = reply, chip' = chip, chipSeq' = chipSeq,
    dismissed' = dismissed, dismissedFor' = dismissedFor, dismissNo' = dismissNo,
    sentCount' = sentCount, turnSel' = turnSel, shownAtSend' = shownAtSend,
    dropped' = dropped, lastSendLeftOut' = lastSendLeftOut,
  }

  action step = any {
    userSelect, deleteShape, reload, deliverEvent, deliverReply, dismiss, send, subCall, finish,
  }

  // ---- Invariants ----------------------------------------------------------------------------

  // FR-2.2, FR-1.3: once every message has arrived, the chip shows Penpot's selection.
  val inv_converges = (events.length() == 0 and not(replyPending)) implies chip == penpotSel

  // FR-4.1: the agent gets exactly what the chip showed when the user pressed send (nothing if left out).
  val inv_sentIsShown = busy implies turnSel == shownAtSend

  // FR-6.1, FR-5.4: every call in a turn uses the selection captured at send.
  val inv_turnStable = busy implies callSels == Set(turnSel)

  // FR-3.5: "leave out" is about the selection it was pressed on; a new selection brings the chip back.
  val inv_dismissScoped = dismissed implies dismissedFor == chip

  // FR-3.5: "leave out" applies to one message only.
  val inv_dismissOneMessage = dismissed implies dismissNo == sentCount

  val all_inv = and {
    inv_converges,
    inv_sentIsShown,
    inv_turnStable,
    inv_dismissScoped,
    inv_dismissOneMessage,
  }

  // ---- Witnesses (expected to be violated: each shows a state is reachable) --------------------
  val w_staleDropped = not(dropped)
  val w_midTurnChange = not(busy and chip != turnSel and chip.size() > 0)
  val w_leftOutSend = not(busy and lastSendLeftOut and chip.size() > 0)
  val w_lagAtSend = not(busy and turnSel != penpotSel and not(lastSendLeftOut))
}
