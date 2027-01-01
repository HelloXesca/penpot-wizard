// -*- mode: Bluespec; -*-
// SRS-10 FR-4.4: a large replace-color gives way to Penpot between shapes and then waits for the tokens it puts
// back. While it waits, the user can open another page, and the script that called it can end and close its undo
// block. Code: src/plugin/api10/recolourSteps.js. Guards (false must break the invariant): G_PAGE (look at the page
// before each shape), G_OWN (own undo block before it gives way), G_SETTLE (own block before the token wait),
// G_FINALLY (the own block is closed also after an error).
module srs10_recolour {
  val G_PAGE = true
  val G_OWN = true
  val G_SETTLE = true
  val G_FINALLY = true

  var left: int            // shapes still to write
  var running: bool
  var waiting: bool        // given way: other things happen only now
  var onPage: bool         // the open page is the one of the shapes
  var callerOpen: bool     // the block of the gate or of the script
  var ownOpen: bool
  var asked: bool          // a token was applied again and has not arrived
  var outside: bool        // a write was made with no block open: a second undo step
  var ignored: bool        // a write went to a page that is not open: Penpot drops it without an error

  action init = all {
    left' = 4, running' = true, waiting' = false, onPage' = true,
    callerOpen' = true, ownOpen' = false, asked' = false, outside' = false, ignored' = false,
  }

  val written = left == 0 or (G_PAGE and not(onPage))

  action write = all {
    running, not(waiting), left > 0, G_PAGE implies onPage,
    left' = left - 1,
    nondet token = Set(true, false).oneOf()
    asked' = (asked or token),
    outside' = (outside or not(callerOpen or ownOpen)),
    ignored' = (ignored or not(onPage)),
    running' = running, waiting' = waiting, onPage' = onPage, callerOpen' = callerOpen, ownOpen' = ownOpen,
  }

  action giveWay = all {
    running, not(waiting),
    waiting' = true, ownOpen' = (G_OWN or ownOpen),
    left' = left, running' = running, onPage' = onPage, callerOpen' = callerOpen, asked' = asked, outside' = outside, ignored' = ignored,
  }

  action settle = all {
    running, not(waiting), written, asked,
    waiting' = true, ownOpen' = (G_SETTLE or ownOpen),
    left' = left, running' = running, onPage' = onPage, callerOpen' = callerOpen, asked' = asked, outside' = outside, ignored' = ignored,
  }

  // Penpot applies a token some time after it is asked; also the give-up after 3 s without one
  action tokenArrives = all {
    running, waiting, asked,
    asked' = false, outside' = (outside or not(callerOpen or ownOpen)),
    left' = left, running' = running, waiting' = waiting, onPage' = onPage, callerOpen' = callerOpen, ownOpen' = ownOpen, ignored' = ignored,
  }

  action goOn = all {
    waiting, waiting' = false,
    left' = left, running' = running, onPage' = onPage, callerOpen' = callerOpen, ownOpen' = ownOpen, asked' = asked, outside' = outside, ignored' = ignored,
  }

  action userSwitchesPage = all {
    waiting, onPage' = not(onPage),
    left' = left, running' = running, waiting' = waiting, callerOpen' = callerOpen, ownOpen' = ownOpen, asked' = asked, outside' = outside, ignored' = ignored,
  }

  // Stop, or the script's time limit (SRS-3: a tool is not cancelled)
  action callerCloses = all {
    waiting, callerOpen, callerOpen' = false,
    left' = left, running' = running, waiting' = waiting, onPage' = onPage, ownOpen' = ownOpen, asked' = asked, outside' = outside, ignored' = ignored,
  }

  action finish = all {
    running, not(waiting), written, not(asked),
    running' = false, ownOpen' = false,
    left' = left, waiting' = waiting, onPage' = onPage, callerOpen' = callerOpen, asked' = asked, outside' = outside, ignored' = ignored,
  }

  action error = all {
    running, not(waiting),
    running' = false, ownOpen' = (ownOpen and not(G_FINALLY)),
    left' = left, waiting' = waiting, onPage' = onPage, callerOpen' = callerOpen, asked' = asked, outside' = outside, ignored' = ignored,
  }

  action done = all {
    not(running),
    left' = left, running' = running, waiting' = waiting, onPage' = onPage,
    callerOpen' = callerOpen, ownOpen' = ownOpen, asked' = asked, outside' = outside, ignored' = ignored,
  }

  action step = any { write, giveWay, settle, tokenArrives, goOn, userSwitchesPage, callerCloses, finish, error, done }

  val inv_oneUndoStep = not(outside)
  val inv_noIgnoredWrite = not(ignored)
  val inv_ownBlockClosed = not(running) implies not(ownOpen)
  val all_inv = inv_oneUndoStep and inv_noIgnoredWrite and inv_ownBlockClosed

  // witnesses: each must be violated
  val w_noStoppedPartWay = not(not(running) and left > 0 and left < 4)
  val w_noFinishAfterCallerClosed = not(not(running) and left == 0 and not(callerOpen))
  val w_noTokenAfterCallerClosed = not(running and waiting and left == 0 and asked and not(callerOpen))
}
