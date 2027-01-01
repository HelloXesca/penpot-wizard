// SRS-36: the double lock of a move, and what the plugin does when it finds one.
// One run over UNITS components. "half" is a unit whose write was not checked: the copy or the main can be out of
// place. A reload brings the file back to what Penpot had saved; the browser keeps its lock.
// Each G_ constant is one guard of the SRS. Switched off, it gives a mutant that must break the invariant beside it.
module srs36_base {
  const G_BROWSER: bool   // FR-1.1 the lock is also kept in the browser
  const G_FILE: bool      // FR-1.1 the lock is also kept in the file
  const G_LOOK: bool      // FR-2.2 the design is looked at, the copy included
  const G_BLOCK: bool     // FR-3.1 no new move while the question waits
  const G_CHECKED: bool   // FR-1.4 the locks go only after every unit is checked
  const G_REPAIR: bool    // FR-1.4 a broken unit is in progress from the start of a Continue until its repair
  const G_SAID: bool      // FR-3.2 another layer is accepted only after the question has said that it moved
  const G_REL: bool       // FR-4.7 places are kept inside the screen, not on the page
  const G_ROW: bool       // FR-4.7 in a row that closes up by itself the copy is judged by its order, not its place
  const G_HANDS: bool     // FR-4.7 Continue writes the copy of the component in progress and nothing the user moved

  pure val UNITS = Set(1, 2, 3)

  var unit: int -> str       // "untouched", "half", "whole", "offset": whole but another layer stands elsewhere,
                             // "outside": the copy stands outside its screen
  var screenMoved: bool      // the user moved the whole screen since the places were read
  var rowChanged: bool       // the user changed a layer before the component, in a row that closes up by itself
  var presses: int           // clicks on Continue in a row that left the question standing
  var shifted: bool          // somebody moved another layer beside a half unit
  var fileLock: bool
  var browserLock: bool
  var saved: { unit: int -> str, lock: bool }   // what Penpot has stored
  var phase: str             // "ready", "running", "shut" (reloaded or closed, not opened yet)
  var asked: bool            // the question is on screen
  var told: bool             // the user has seen the question about this damage and chose Ignore
  var losses: int            // locks lost by something outside: undo, cleared browser data, another browser
  var oops: { startedOver: bool, clearedEarly: bool, tookUnsaid: bool, movedBack: bool }
  var saw: { damageAsked: bool, continued: bool, ignored: bool, quiet: bool, paused: bool, stopped: bool, took: bool,
    screen: bool, row: bool, twice: bool }

  pure def all_are(u: int -> str, s: str): bool = UNITS.forall(c => u.get(c) == s)
  val locked = fileLock or browserLock
  val damaged = UNITS.exists(c => unit.get(c).in(Set("half", "offset", "outside")))
  // what the plugin can see: with places on the page, a copy written to its old place on the page reads as right
  val seen = UNITS.exists(c => unit.get(c).in(if (G_REL) Set("half", "offset", "outside") else Set("half", "offset")))
  // FR-2.3: finished or never begun needs no question
  val settled = all_are(unit, "whole") or all_are(unit, "untouched")

  action init = all {
    unit' = UNITS.mapBy(_ => "untouched"),
    fileLock' = false, browserLock' = false,
    saved' = { unit: UNITS.mapBy(_ => "untouched"), lock: false },
    phase' = "ready", asked' = false, told' = false, losses' = 0,
    shifted' = false,
    screenMoved' = false, rowChanged' = false, presses' = 0,
    oops' = { startedOver: false, clearedEarly: false, tookUnsaid: false, movedBack: false },
    saw' = { damageAsked: false, continued: false, ignored: false, quiet: false, paused: false, stopped: false, took: false,
      screen: false, row: false, twice: false },
  }

  // FR-1.2: both locks, and the save of the file, before the first change
  action start = all {
    phase == "ready", not(damaged),
    if (G_BLOCK) all { not(asked), not(locked) } else true,
    shifted' = false, screenMoved' = false, rowChanged' = false, presses' = 0,
    unit' = UNITS.mapBy(_ => "untouched"),
    fileLock' = G_FILE, browserLock' = G_BROWSER,
    saved' = { unit: UNITS.mapBy(_ => "untouched"), lock: G_FILE },
    phase' = "running", asked' = false, told' = false, losses' = 0,
    oops' = oops.with("startedOver", oops.startedOver or asked), saw' = saw,
  }

  action write(c: int): bool = all {
    shifted' = shifted, screenMoved' = screenMoved, rowChanged' = rowChanged, presses' = presses,
    phase == "running", not(damaged), unit.get(c) == "untouched",
    unit' = unit.set(c, "half"),
    fileLock' = fileLock, browserLock' = browserLock, saved' = saved, phase' = phase,
    asked' = asked, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  // FR-4: checked after the layout, and right
  action check(c: int): bool = all {
    shifted' = shifted, screenMoved' = screenMoved, rowChanged' = rowChanged, presses' = presses,
    phase == "running", unit.get(c) == "half",
    unit' = unit.set(c, "whole"),
    fileLock' = fileLock, browserLock' = browserLock, saved' = saved, phase' = phase,
    asked' = asked, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  // FR-4.4: checked and wrong: put back, and the run can go on or stop
  action putBack(c: int): bool = all {
    shifted' = shifted, screenMoved' = screenMoved, rowChanged' = rowChanged, presses' = presses,
    phase == "running", unit.get(c) == "half",
    unit' = unit.set(c, "untouched"),
    fileLock' = fileLock, browserLock' = browserLock, saved' = saved, phase' = phase,
    asked' = asked, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  action save = all {
    shifted' = shifted, screenMoved' = screenMoved, rowChanged' = rowChanged, presses' = presses,
    phase == "running",
    saved' = { unit: unit, lock: fileLock },
    unit' = unit, fileLock' = fileLock, browserLock' = browserLock, phase' = phase,
    asked' = asked, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  // FR-1.4: the end of a run, also after Stop or a failure that was put back
  action endRun = all {
    shifted' = shifted, screenMoved' = screenMoved, rowChanged' = rowChanged, presses' = presses,
    phase == "running",
    if (G_CHECKED) not(damaged) else true,
    fileLock' = false, browserLock' = false,
    saved' = { unit: unit, lock: false },
    phase' = "ready", unit' = unit, asked' = asked, told' = told, losses' = losses,
    oops' = oops.with("clearedEarly", oops.clearedEarly or damaged), saw' = saw,
  }

  // FR-2.1, FR-4.5: a run ends early with a unit in progress, as when another page is opened: the locks stay and are
  // judged at once
  action pause = all {
    shifted' = shifted, screenMoved' = screenMoved, rowChanged' = rowChanged, presses' = presses,
    phase == "running", damaged,
    phase' = "ready", asked' = locked,
    unit' = unit, fileLock' = fileLock, browserLock' = browserLock, saved' = saved,
    told' = told, losses' = losses, oops' = oops, saw' = saw.with("paused", true),
  }

  // a reload, a closed tab or a crash, at any moment
  action reload = all {
    // what the last click on Continue did is not saved: the count of clicks in a row starts again
    shifted' = shifted, screenMoved' = screenMoved, rowChanged' = rowChanged, presses' = 0,
    phase != "shut",
    unit' = saved.unit, fileLock' = saved.lock,
    browserLock' = browserLock, saved' = saved, phase' = "shut",
    asked' = false, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  action loseFileLock = all {
    shifted' = shifted, screenMoved' = screenMoved, rowChanged' = rowChanged, presses' = presses,
    phase == "shut", fileLock,
    fileLock' = false, saved' = saved.with("lock", false), losses' = losses + 1,
    unit' = unit, browserLock' = browserLock, phase' = phase, asked' = asked, told' = told, oops' = oops, saw' = saw,
  }

  action loseBrowserLock = all {
    shifted' = shifted, screenMoved' = screenMoved, rowChanged' = rowChanged, presses' = presses,
    phase == "shut", browserLock,
    browserLock' = false, losses' = losses + 1,
    unit' = unit, fileLock' = fileLock, saved' = saved, phase' = phase, asked' = asked, told' = told, oops' = oops, saw' = saw,
  }

  // FR-2: the plugin opens and judges. Without G_LOOK a main that has left its screen counts as finished, as today
  action open = {
    val looksFine = if (G_LOOK) settled else true
    val ask = locked and not(looksFine)
    all {
      shifted' = shifted, screenMoved' = screenMoved, rowChanged' = rowChanged, presses' = presses,
      phase == "shut",
      phase' = "ready", asked' = ask,
      fileLock' = (fileLock and ask), browserLock' = (browserLock and ask),
      saved' = saved.with("lock", fileLock and ask),
      unit' = unit, told' = told, losses' = losses, oops' = oops,
      saw' = { ...saw, damageAsked: saw.damageAsked or (ask and damaged), quiet: saw.quiet or (locked and not(ask)) },
    }
  }

  // somebody moves another layer beside a unit in progress, while the run is not on
  action userShifts = all {
    phase == "ready", UNITS.exists(c => unit.get(c) == "half"), not(shifted),
    shifted' = true, screenMoved' = screenMoved, rowChanged' = rowChanged, presses' = 0,
    unit' = unit, fileLock' = fileLock, browserLock' = browserLock, saved' = saved, phase' = phase,
    asked' = asked, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  // FR-4.7: the user moves the whole screen of a unit in progress, while the run is not on
  action userMovesScreen = all {
    phase == "ready", UNITS.exists(c => unit.get(c) == "half"), not(screenMoved),
    screenMoved' = true, shifted' = shifted, rowChanged' = rowChanged, presses' = 0,
    unit' = unit, fileLock' = fileLock, browserLock' = browserLock, saved' = saved, phase' = phase,
    asked' = asked, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  // FR-4.7: the user makes a layer before the component wider, and the row pushes the copy along
  action userChangesRow = all {
    phase == "ready", UNITS.exists(c => unit.get(c) == "half"), not(rowChanged),
    rowChanged' = true, shifted' = shifted, screenMoved' = screenMoved, presses' = 0,
    unit' = unit, fileLock' = fileLock, browserLock' = browserLock, saved' = saved, phase' = phase,
    asked' = asked, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  // FR-3.2: Continue sets the damaged unit right first, then the run goes on; the locks are written again. A unit
  // beside which a layer moved is not taken as it is: the question stays and says so, and the next Continue takes it
  action continueRun = all {
    phase == "ready", asked,
    val half = UNITS.exists(c => unit.get(c) == "half")
    // with places on the page the copy is written to where the screen was, and the layers of the moved screen then read
    // as moved: the first click says so, the second takes it
    val lost = not(G_REL) and screenMoved and half
    // judged by its place, a copy that the row pushed along is never right
    val stuck = not(G_ROW) and rowChanged and half
    val stays = (G_SAID and (shifted or lost) and half) or stuck
    val back = not(G_HANDS) and (shifted or screenMoved or rowChanged)
    all {
      unit' = unit.keys().mapBy(c => if (unit.get(c) == "untouched") "untouched"
        else if (unit.get(c) == "outside") (if (G_REL) "whole" else "outside")
        else if (unit.get(c) == "half" and lost) "outside"
        else if (unit.get(c) == "half" and stuck) "half"
        else if (unit.get(c) == "half" and stays) "offset" else "whole"),
      shifted' = (stays and not(back)),
      screenMoved' = (screenMoved and not(back)), rowChanged' = (rowChanged and not(back)),
      asked' = stays,
      presses' = if (stays) presses + 1 else 0,
      phase' = if (stays) "ready" else "running",
      oops' = { ...oops, tookUnsaid: oops.tookUnsaid or (not(G_SAID) and shifted), movedBack: oops.movedBack or back },
      saw' = { ...saw, continued: true, took: saw.took or UNITS.exists(c => unit.get(c) == "offset"),
        screen: saw.screen or (screenMoved and not(stays)), row: saw.row or (rowChanged and not(stays)),
        twice: saw.twice or (presses > 0 and not(stays)) },
    },
    fileLock' = G_FILE, browserLock' = G_BROWSER, saved' = saved.with("lock", G_FILE),
    told' = false, losses' = 0,
  }

  // FR-1.4, FR-3.2: Continue is refused or stopped before its repair (an agent turn, a fix, Stop, another page). Without
  // G_REPAIR the broken unit still counts as checked, and the end of that run removes the locks
  action continueStopped = all {
    shifted' = shifted, screenMoved' = screenMoved, rowChanged' = rowChanged, presses' = presses,
    phase == "ready", asked,
    val keep = G_REPAIR or not(damaged)
    all {
      fileLock' = (keep and G_FILE), browserLock' = (keep and G_BROWSER), saved' = saved.with("lock", keep and G_FILE),
      asked' = keep,
      oops' = oops.with("clearedEarly", oops.clearedEarly or not(keep)),
      saw' = saw.with("stopped", saw.stopped or damaged),
    },
    unit' = unit, phase' = phase, told' = false, losses' = 0,
  }

  // FR-3.3
  action ignore = all {
    shifted' = shifted, screenMoved' = screenMoved, rowChanged' = rowChanged, presses' = presses,
    phase == "ready", asked,
    unit' = unit, fileLock' = false, browserLock' = false, saved' = { unit: unit, lock: false },
    phase' = phase, asked' = false, told' = true, losses' = losses,
    oops' = oops, saw' = saw.with("ignored", true),
  }

  action step = any {
    start,
    { nondet c = UNITS.oneOf()  any { write(c), check(c), putBack(c) } },
    save, endRun, pause, reload, loseFileLock, loseBrowserLock, open, userShifts, userMovesScreen, userChangesRow,
    continueRun, continueStopped, ignore,
  }

  // FR-1.1, FR-2.2: with at most one lock lost, damage is never silent once the plugin is open
  val never_silent = (phase == "ready" and damaged and losses <= 1) implies (asked or told)
  // FR-2.3: a finished move, or one that never began, asks nothing
  val no_false_alarm = asked implies not(settled)
  // FR-3.1
  val no_second_move = not(oops.startedOver)
  // FR-1.4
  val cleared_when_checked = not(oops.clearedEarly)
  // FR-3.2
  val no_silent_accept = not(oops.tookUnsaid)
  // FR-1.2: a change in a run has a lock behind it
  val lock_first = (phase == "running" and not(all_are(unit, "untouched"))) implies locked
  // FR-3.1: a question keeps its lock, so it comes back after a reload
  val question_keeps_lock = asked implies locked

  // FR-4.7: the move is never called done, and the question never goes by Continue, while a copy stands outside
  val inside_when_done = (phase != "shut" and not(asked) and not(told)) implies not(UNITS.exists(c => unit.get(c) == "outside"))
  // FR-3.2: with nothing changed by hand in between, the second click on Continue ends the question
  val continue_ends = presses <= 1
  // FR-4.7: Continue moves nothing back that the user moved
  val hands_off = not(oops.movedBack)

  val all_inv = and { never_silent, no_false_alarm, no_second_move, cleared_when_checked, no_silent_accept, lock_first,
    question_keeps_lock, inside_when_done, continue_ends, hands_off }

  // witnesses: each must be violated, which shows that the state is reached
  val w_asked = not(saw.damageAsked)
  val w_continued = not(saw.continued)
  val w_ignored = not(saw.ignored)
  val w_quiet = not(saw.quiet)
  val w_paused = not(saw.paused)
  val w_stopped = not(saw.stopped)
  val w_took = not(saw.took)
  val w_screen = not(saw.screen)
  val w_row = not(saw.row)
  val w_twice = not(saw.twice)
}

module srs36_interrupted_moves {
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_SAID = true, G_REL = true, G_ROW = true, G_HANDS = true).*
}
module mut_no_browser { // never_silent
  import srs36_base(G_BROWSER = false, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_SAID = true, G_REL = true, G_ROW = true, G_HANDS = true).*
}
module mut_no_file { // never_silent
  import srs36_base(G_BROWSER = true, G_FILE = false, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_SAID = true, G_REL = true, G_ROW = true, G_HANDS = true).*
}
module mut_no_look { // never_silent
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = false, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_SAID = true, G_REL = true, G_ROW = true, G_HANDS = true).*
}
module mut_no_block { // no_second_move
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = false, G_CHECKED = true, G_REPAIR = true, G_SAID = true, G_REL = true, G_ROW = true, G_HANDS = true).*
}
module mut_clear_early { // cleared_when_checked
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = false, G_REPAIR = true, G_SAID = true, G_REL = true, G_ROW = true, G_HANDS = true).*
}
module mut_end_unrepaired { // cleared_when_checked
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = false, G_SAID = true, G_REL = true, G_ROW = true, G_HANDS = true).*
}
module mut_take_unsaid { // no_silent_accept
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_SAID = false, G_REL = true, G_ROW = true, G_HANDS = true).*
}
module mut_page_places { // inside_when_done
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_SAID = true, G_REL = false, G_ROW = true, G_HANDS = true).*
}
module mut_row_by_place { // continue_ends
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_SAID = true, G_REL = true, G_ROW = false, G_HANDS = true).*
}
module mut_moves_back { // hands_off
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_SAID = true, G_REL = true, G_ROW = true, G_HANDS = false).*
}
