// SRS-34 FR-4: a streaming answer is drawn at most once per interval, and no text is lost or drawn in the wrong message.
// Built: StreamHandler in src/utils/streamingMessageUtils.js keeps the text it received and draws it through
// createDrawGate (src/utils/streamUpdates.js), at once or when a timer fires. The same actions are run on the real code
// by src/utils/__tests__/streamUpdates.model.test.js.
//
// State: how many pieces of text the current message received and shows, the timer, and the message it was set for.
// The G_* vals are guards; setting one to false in a scratch copy must violate the invariant named beside it. A w_* value
// must be violated in the unchanged model.
//
// Abstractions: a tick is one interval (FR-4.1). Pieces of text are counted, not modelled. Sub-agent text follows the same
// rule on its own handler.
module srs34_stream_updates {
  val G_GROUP = true  // FR-4.1: text that arrives while the timer runs waits for it -> inv_rate
  val G_TIMER = true  // FR-4.2: text that waits always has a timer running -> inv_will_show
  val G_TOOL  = true  // FR-4.3: waiting text is drawn before a tool call is added -> inv_order
  val G_END   = true  // FR-4.4: waiting text is drawn before the message is closed, however it ends -> inv_complete
  val G_LATE  = true  // FR-4.5: a timer of a closed message draws nothing -> inv_no_late

  pure val MAX_TEXT = 6
  pure val MAX_MSG = 3

  var msg: int            // the current message, or the last one when closed
  var open: bool
  var got: int
  var shown: int
  var timer: Set[int]     // the messages with a timer running
  var draws: int          // draws of text caused by arriving text since the last tick
  var badTool: bool       // ghost: a tool call was added while text was waiting
  var lost: bool          // ghost: a message was closed with text not shown
  var late: bool          // ghost: a timer drew into another message, or a closed one

  action init = all {
    msg' = 0, open' = false, got' = 0, shown' = 0, timer' = Set(), draws' = 0, badTool' = false, lost' = false, late' = false,
  }

  action begin = all {
    not(open), msg < MAX_MSG,
    msg' = msg + 1, open' = true, got' = 0, shown' = 0, draws' = 0,
    timer' = timer, badTool' = badTool, lost' = lost, late' = late,
  }

  // The first piece is drawn at once and starts the timer; the next ones wait for it.
  action text = {
    val waits = G_GROUP and timer.contains(msg)
    all {
      open, got < MAX_TEXT,
      got' = got + 1,
      shown' = if (waits) shown else got + 1,
      draws' = if (waits) draws else draws + 1,
      timer' = timer.union(Set(msg)),
      msg' = msg, open' = open, badTool' = badTool, lost' = lost, late' = late,
    }
  }

  // When there was something to draw the timer runs again, so the next piece also waits a whole interval.
  action tick = {
    nondet m = timer.oneOf()
    val mine = open and m == msg
    val drew = mine and shown < got
    all {
      timer != Set(),
      shown' = if (mine) (if (G_TIMER) got else shown) else shown,
      timer' = if (drew and G_TIMER) timer else timer.exclude(Set(m)),
      draws' = if (mine) 0 else draws,
      late' = (late or (not(G_LATE) and not(mine))),
      msg' = msg, open' = open, got' = got, badTool' = badTool, lost' = lost,
    }
  }

  action toolCall = all {
    open,
    badTool' = (badTool or (not(G_TOOL) and shown < got)),
    shown' = if (G_TOOL) got else shown,
    msg' = msg, open' = open, got' = got, timer' = timer, draws' = draws, lost' = lost, late' = late,
  }

  // The answer is complete, the user pressed Stop, the stream failed, or another agent takes over.
  action close = all {
    open,
    open' = false,
    shown' = if (G_END) got else shown,
    lost' = (lost or (not(G_END) and shown < got)),
    timer' = if (G_LATE) timer.exclude(Set(msg)) else timer,
    msg' = msg, got' = got, draws' = draws, badTool' = badTool, late' = late,
  }

  // The message is dropped from outside while its stream still runs (the cancel dialog). The text that waited is
  // thrown away with the message, and the timer is left running: G_LATE must stop it from drawing.
  action cancel = all {
    open,
    open' = false,
    got' = shown,
    msg' = msg, shown' = shown, timer' = timer, draws' = draws, badTool' = badTool, lost' = lost, late' = late,
  }

  action step = any { begin, text, tick, toolCall, close, cancel }

  val inv_rate = draws <= 1
  val inv_will_show = (open and shown < got) implies timer.contains(msg)
  val inv_order = not(badTool)
  val inv_complete = not(lost) and (not(open) implies shown == got)
  val inv_no_late = not(late)
  val inv_sane = shown <= got

  val all_inv = and { inv_rate, inv_will_show, inv_order, inv_complete, inv_no_late, inv_sane }

  val w_waiting = not(open and shown < got)
  val w_third_message = msg < 3
  val w_closed_after_wait = not(not(open) and got == MAX_TEXT)
}
