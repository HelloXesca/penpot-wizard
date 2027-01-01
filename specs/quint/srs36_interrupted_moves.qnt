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

  pure val UNITS = Set(1, 2, 3)

  var unit: int -> str       // "untouched", "half", "whole", "offset": whole but another layer stands elsewhere
  var shifted: bool          // somebody moved another layer beside a half unit
  var fileLock: bool
  var browserLock: bool
  var saved: { unit: int -> str, lock: bool }   // what Penpot has stored
  var phase: str             // "ready", "running", "shut" (reloaded or closed, not opened yet)
  var asked: bool            // the question is on screen
  var told: bool             // the user has seen the question about this damage and chose Ignore
  var losses: int            // locks lost by something outside: undo, cleared browser data, another browser
  var oops: { startedOver: bool, clearedEarly: bool, tookUnsaid: bool }
  var saw: { damageAsked: bool, continued: bool, ignored: bool, quiet: bool, paused: bool, stopped: bool, took: bool }

  pure def all_are(u: int -> str, s: str): bool = UNITS.forall(c => u.get(c) == s)
  val locked = fileLock or browserLock
  val damaged = UNITS.exists(c => unit.get(c).in(Set("half", "offset")))
  // FR-2.3: finished or never begun needs no question
  val settled = all_are(unit, "whole") or all_are(unit, "untouched")

  action init = all {
    unit' = UNITS.mapBy(_ => "untouched"),
    fileLock' = false, browserLock' = false,
    saved' = { unit: UNITS.mapBy(_ => "untouched"), lock: false },
    phase' = "ready", asked' = false, told' = false, losses' = 0,
    shifted' = false,
    oops' = { startedOver: false, clearedEarly: false, tookUnsaid: false },
    saw' = { damageAsked: false, continued: false, ignored: false, quiet: false, paused: false, stopped: false, took: false },
  }

  // FR-1.2: both locks, and the save of the file, before the first change
  action start = all {
    phase == "ready", not(damaged),
    if (G_BLOCK) all { not(asked), not(locked) } else true,
    shifted' = false,
    unit' = UNITS.mapBy(_ => "untouched"),
    fileLock' = G_FILE, browserLock' = G_BROWSER,
    saved' = { unit: UNITS.mapBy(_ => "untouched"), lock: G_FILE },
    phase' = "running", asked' = false, told' = false, losses' = 0,
    oops' = oops.with("startedOver", oops.startedOver or asked), saw' = saw,
  }

  action write(c: int): bool = all {
    shifted' = shifted,
    phase == "running", not(damaged), unit.get(c) == "untouched",
    unit' = unit.set(c, "half"),
    fileLock' = fileLock, browserLock' = browserLock, saved' = saved, phase' = phase,
    asked' = asked, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  // FR-4: checked after the layout, and right
  action check(c: int): bool = all {
    shifted' = shifted,
    phase == "running", unit.get(c) == "half",
    unit' = unit.set(c, "whole"),
    fileLock' = fileLock, browserLock' = browserLock, saved' = saved, phase' = phase,
    asked' = asked, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  // FR-4.4: checked and wrong: put back, and the run can go on or stop
  action putBack(c: int): bool = all {
    shifted' = shifted,
    phase == "running", unit.get(c) == "half",
    unit' = unit.set(c, "untouched"),
    fileLock' = fileLock, browserLock' = browserLock, saved' = saved, phase' = phase,
    asked' = asked, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  action save = all {
    shifted' = shifted,
    phase == "running",
    saved' = { unit: unit, lock: fileLock },
    unit' = unit, fileLock' = fileLock, browserLock' = browserLock, phase' = phase,
    asked' = asked, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  // FR-1.4: the end of a run, also after Stop or a failure that was put back
  action endRun = all {
    shifted' = shifted,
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
    shifted' = shifted,
    phase == "running", damaged,
    phase' = "ready", asked' = locked,
    unit' = unit, fileLock' = fileLock, browserLock' = browserLock, saved' = saved,
    told' = told, losses' = losses, oops' = oops, saw' = saw.with("paused", true),
  }

  // a reload, a closed tab or a crash, at any moment
  action reload = all {
    shifted' = shifted,
    phase != "shut",
    unit' = saved.unit, fileLock' = saved.lock,
    browserLock' = browserLock, saved' = saved, phase' = "shut",
    asked' = false, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  action loseFileLock = all {
    shifted' = shifted,
    phase == "shut", fileLock,
    fileLock' = false, saved' = saved.with("lock", false), losses' = losses + 1,
    unit' = unit, browserLock' = browserLock, phase' = phase, asked' = asked, told' = told, oops' = oops, saw' = saw,
  }

  action loseBrowserLock = all {
    shifted' = shifted,
    phase == "shut", browserLock,
    browserLock' = false, losses' = losses + 1,
    unit' = unit, fileLock' = fileLock, saved' = saved, phase' = phase, asked' = asked, told' = told, oops' = oops, saw' = saw,
  }

  // FR-2: the plugin opens and judges. Without G_LOOK a main that has left its screen counts as finished, as today
  action open = {
    val looksFine = if (G_LOOK) settled else true
    val ask = locked and not(looksFine)
    all {
      shifted' = shifted,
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
    shifted' = true,
    unit' = unit, fileLock' = fileLock, browserLock' = browserLock, saved' = saved, phase' = phase,
    asked' = asked, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  // FR-3.2: Continue sets the damaged unit right first, then the run goes on; the locks are written again. A unit
  // beside which a layer moved is not taken as it is: the question stays and says so, and the next Continue takes it
  action continueRun = all {
    phase == "ready", asked,
    val stays = G_SAID and shifted and UNITS.exists(c => unit.get(c) == "half")
    all {
      unit' = unit.keys().mapBy(c => if (unit.get(c) == "untouched") "untouched"
        else if (unit.get(c) == "half" and stays) "offset" else "whole"),
      shifted' = stays,
      asked' = stays,
      phase' = if (stays) "ready" else "running",
      oops' = oops.with("tookUnsaid", oops.tookUnsaid or (not(G_SAID) and shifted)),
      saw' = { ...saw, continued: true, took: saw.took or UNITS.exists(c => unit.get(c) == "offset") },
    },
    fileLock' = G_FILE, browserLock' = G_BROWSER, saved' = saved.with("lock", G_FILE),
    told' = false, losses' = 0,
  }

  // FR-1.4, FR-3.2: Continue is refused or stopped before its repair (an agent turn, a fix, Stop, another page). Without
  // G_REPAIR the broken unit still counts as checked, and the end of that run removes the locks
  action continueStopped = all {
    shifted' = shifted,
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
    shifted' = shifted,
    phase == "ready", asked,
    unit' = unit, fileLock' = false, browserLock' = false, saved' = { unit: unit, lock: false },
    phase' = phase, asked' = false, told' = true, losses' = losses,
    oops' = oops, saw' = saw.with("ignored", true),
  }

  action step = any {
    start,
    { nondet c = UNITS.oneOf()  any { write(c), check(c), putBack(c) } },
    save, endRun, pause, reload, loseFileLock, loseBrowserLock, open, userShifts, continueRun, continueStopped, ignore,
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

  val all_inv = and { never_silent, no_false_alarm, no_second_move, cleared_when_checked, no_silent_accept, lock_first,
    question_keeps_lock }

  // witnesses: each must be violated, which shows that the state is reached
  val w_asked = not(saw.damageAsked)
  val w_continued = not(saw.continued)
  val w_ignored = not(saw.ignored)
  val w_quiet = not(saw.quiet)
  val w_paused = not(saw.paused)
  val w_stopped = not(saw.stopped)
  val w_took = not(saw.took)
}

module srs36_interrupted_moves {
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_SAID = true).*
}
module mut_no_browser { // never_silent
  import srs36_base(G_BROWSER = false, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_SAID = true).*
}
module mut_no_file { // never_silent
  import srs36_base(G_BROWSER = true, G_FILE = false, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_SAID = true).*
}
module mut_no_look { // never_silent
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = false, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_SAID = true).*
}
module mut_no_block { // no_second_move
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = false, G_CHECKED = true, G_REPAIR = true, G_SAID = true).*
}
module mut_clear_early { // cleared_when_checked
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = false, G_REPAIR = true, G_SAID = true).*
}
module mut_end_unrepaired { // cleared_when_checked
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = false, G_SAID = true).*
}
module mut_take_unsaid { // no_silent_accept
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_SAID = false).*
}
