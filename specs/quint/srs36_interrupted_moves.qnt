// SRS-36: the double lock of a move, and what the plugin does when it finds one.
// One run over UNITS components. "half" is a unit whose write was not checked: the copy or the main can be out of
// place. A reload brings the file back to what Penpot had saved; the browser keeps its lock.
// Part 6.15: a screen changed by hand after the interruption is not repaired. The question then has no Continue.
// Part 6.15b: what somebody changed inside a copy or an original is compared: no copy with it is removed, and the
// version is not restored over it.
// Each G_ constant is one guard of the SRS. Switched off, it gives a mutant that must break the invariant beside it.
module srs36_base {
  const G_BROWSER: bool   // FR-1.1 the lock is also kept in the browser
  const G_FILE: bool      // FR-1.1 the lock is also kept in the file
  const G_LOOK: bool      // FR-2.2 the design is looked at, the copy included
  const G_BLOCK: bool     // FR-3.1 no new move while the question waits
  const G_CHECKED: bool   // FR-1.4 the locks go only after every unit is checked
  const G_REPAIR: bool    // FR-1.4 a broken unit is in progress from the start of a Continue until its repair
  const G_STRICT: bool    // FR-4.7 a screen that is not as the plugin left it counts as changed: no Continue
  const G_VERIFY: bool    // FR-3.2, FR-3.4 Continue and Go back say done only after the same check that makes the question
  const G_ONCE: bool      // FR-3.2 a Continue that did not end well is not offered again for that component
  const G_SAFEBACK: bool  // FR-3.4 the version is restored only while the screen is unchanged; after a change the component is put back alone, and only where its place is certain
  const G_WAYOUT: bool    // FR-3.3 Ignore is always offered
  const G_ELSEWHERE: bool // FR-3.4 the version is not offered when another screen of the run was changed by hand
  const G_INSIDE: bool    // FR-4.7 the content of copies and originals is compared; not sure counts as edited

  pure val UNITS = Set(1, 2, 3)

  var unit: int -> str       // "untouched", "half", "whole"
  var touched: bool          // somebody (the user, a colleague, Penpot) changed the screen of the half unit since the plugin's last write
  var anchored: bool         // that change leaves the place of the component certain (the screen moved, a neighbour changed): not turned, not resized
  var stuck: bool            // a Continue or a Go back on the half unit did not pass its check; kept in the lock
  var elsewhere: bool        // somebody changed, by hand, another screen of the run that the plugin compares
  var inside: bool           // somebody changed what is inside the copy of the unfinished component
  var insideDone: bool       // ... or inside another copy of the run, or inside an original
  var presses: int           // clicks on Continue in a row that left the question standing
  var fileLock: bool
  var browserLock: bool
  var saved: { unit: int -> str, lock: bool }   // what Penpot has stored
  var phase: str             // "ready", "running", "shut" (reloaded or closed, not opened yet)
  var asked: bool            // the question is on screen
  var told: bool             // the user has seen the question about this damage and chose Ignore
  var losses: int            // locks lost by something outside: undo, cleared browser data, another browser
  var oops: { startedOver: bool, clearedEarly: bool, wroteChanged: bool, saidDone: bool, lostWork: bool }
  var saw: { damageAsked: bool, continued: bool, ignored: bool, quiet: bool, paused: bool, stopped: bool,
    changed: bool, putBack: bool, onlyIgnore: bool, restored: bool, failed: bool, edited: bool }

  pure def all_are(u: int -> str, s: str): bool = UNITS.forall(c => u.get(c) == s)
  val locked = fileLock or browserLock
  val damaged = UNITS.exists(c => unit.get(c) == "half")
  // FR-2.3: finished or never begun needs no question
  val settled = all_are(unit, "whole") or all_are(unit, "untouched")
  // the one verdict: what the plugin cannot be sure of counts as changed
  val changedSeen = damaged and ((G_STRICT and touched) or stuck or (G_INSIDE and inside))
  val canContinue = asked and not(changedSeen)
  val canRestore = asked and (if (G_SAFEBACK) not(changedSeen) else true) and not(G_ELSEWHERE and elsewhere)
    and not(G_INSIDE and (inside or insideDone))
  val canPutBack = asked and not(canRestore) and damaged and (touched implies anchored) and not(stuck) and not(G_INSIDE and inside)
  val canIgnore = asked and (G_WAYOUT or not(changedSeen))

  action init = all {
    elsewhere' = false, inside' = false, insideDone' = false,
    unit' = UNITS.mapBy(_ => "untouched"),
    fileLock' = false, browserLock' = false,
    saved' = { unit: UNITS.mapBy(_ => "untouched"), lock: false },
    phase' = "ready", asked' = false, told' = false, losses' = 0,
    touched' = false, anchored' = false, stuck' = false, presses' = 0,
    oops' = { startedOver: false, clearedEarly: false, wroteChanged: false, saidDone: false, lostWork: false },
    saw' = { damageAsked: false, continued: false, ignored: false, quiet: false, paused: false, stopped: false,
      changed: false, putBack: false, onlyIgnore: false, restored: false, failed: false, edited: false },
  }

  // FR-1.2: both locks, and the save of the file, before the first change
  action start = all {
    elsewhere' = false, inside' = false, insideDone' = false,
    phase == "ready", not(damaged),
    if (G_BLOCK) all { not(asked), not(locked) } else true,
    touched' = false, anchored' = false, stuck' = false, presses' = 0,
    unit' = UNITS.mapBy(_ => "untouched"),
    fileLock' = G_FILE, browserLock' = G_BROWSER,
    saved' = { unit: UNITS.mapBy(_ => "untouched"), lock: G_FILE },
    phase' = "running", asked' = false, told' = false, losses' = 0,
    oops' = oops.with("startedOver", oops.startedOver or asked), saw' = saw,
  }

  action write(c: int): bool = all {
    elsewhere' = elsewhere, inside' = inside, insideDone' = insideDone,
    touched' = touched, anchored' = anchored, stuck' = stuck, presses' = presses,
    phase == "running", not(damaged), unit.get(c) == "untouched",
    unit' = unit.set(c, "half"),
    fileLock' = fileLock, browserLock' = browserLock, saved' = saved, phase' = phase,
    asked' = asked, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  // FR-4: checked after the layout, and right
  action check(c: int): bool = all {
    elsewhere' = elsewhere, inside' = inside, insideDone' = insideDone,
    touched' = touched, anchored' = anchored, stuck' = stuck, presses' = presses,
    phase == "running", unit.get(c) == "half",
    unit' = unit.set(c, "whole"),
    fileLock' = fileLock, browserLock' = browserLock, saved' = saved, phase' = phase,
    asked' = asked, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  // FR-4.4: checked and wrong: put back, and the run can go on or stop
  action putBack(c: int): bool = all {
    elsewhere' = elsewhere, inside' = inside, insideDone' = insideDone,
    touched' = touched, anchored' = anchored, stuck' = stuck, presses' = presses,
    phase == "running", unit.get(c) == "half",
    unit' = unit.set(c, "untouched"),
    fileLock' = fileLock, browserLock' = browserLock, saved' = saved, phase' = phase,
    asked' = asked, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  action save = all {
    elsewhere' = elsewhere, inside' = inside, insideDone' = insideDone,
    touched' = touched, anchored' = anchored, stuck' = stuck, presses' = presses,
    phase == "running",
    saved' = { unit: unit, lock: fileLock },
    unit' = unit, fileLock' = fileLock, browserLock' = browserLock, phase' = phase,
    asked' = asked, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  // FR-1.4: the end of a run, also after Stop or a failure that was put back
  action endRun = all {
    elsewhere' = elsewhere, inside' = inside, insideDone' = insideDone,
    touched' = touched, anchored' = anchored, stuck' = stuck, presses' = presses,
    phase == "running",
    if (G_CHECKED) not(damaged) else true,
    fileLock' = false, browserLock' = false,
    saved' = { unit: unit, lock: false },
    phase' = "ready", unit' = unit, asked' = asked, told' = told, losses' = losses,
    oops' = oops.with("clearedEarly", oops.clearedEarly or damaged), saw' = saw,
  }

  // FR-2.1, FR-4.5: a run ends early with a unit in progress, as when another page is opened
  action pause = all {
    elsewhere' = elsewhere, inside' = inside, insideDone' = insideDone,
    touched' = touched, anchored' = anchored, stuck' = stuck, presses' = presses,
    phase == "running", damaged,
    phase' = "ready", asked' = locked,
    unit' = unit, fileLock' = fileLock, browserLock' = browserLock, saved' = saved,
    told' = told, losses' = losses, oops' = oops, saw' = saw.with("paused", true),
  }

  // a reload, a closed tab or a crash, at any moment. What was changed by hand and what the lock says of a failed
  // answer are in the file, so they stay
  action reload = all {
    elsewhere' = elsewhere, inside' = inside, insideDone' = insideDone,
    touched' = touched, anchored' = anchored, stuck' = stuck, presses' = 0,
    phase != "shut",
    unit' = saved.unit, fileLock' = saved.lock,
    browserLock' = browserLock, saved' = saved, phase' = "shut",
    asked' = false, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  action loseFileLock = all {
    elsewhere' = elsewhere, inside' = inside, insideDone' = insideDone,
    touched' = touched, anchored' = anchored, stuck' = stuck, presses' = presses,
    phase == "shut", fileLock,
    fileLock' = false, saved' = saved.with("lock", false), losses' = losses + 1,
    unit' = unit, browserLock' = browserLock, phase' = phase, asked' = asked, told' = told, oops' = oops, saw' = saw,
  }

  action loseBrowserLock = all {
    elsewhere' = elsewhere, inside' = inside, insideDone' = insideDone,
    touched' = touched, anchored' = anchored, stuck' = stuck, presses' = presses,
    phase == "shut", browserLock,
    browserLock' = false, losses' = losses + 1,
    unit' = unit, fileLock' = fileLock, saved' = saved, phase' = phase, asked' = asked, told' = told, oops' = oops, saw' = saw,
  }

  // FR-2: the plugin opens and judges. Without G_LOOK a main that has left its screen counts as finished
  action open = {
    val looksFine = if (G_LOOK) settled else true
    val ask = locked and not(looksFine)
    all {
      elsewhere' = elsewhere, inside' = inside, insideDone' = insideDone,
      touched' = touched, anchored' = anchored, stuck' = stuck, presses' = presses,
      phase == "shut",
      phase' = "ready", asked' = ask,
      fileLock' = (fileLock and ask), browserLock' = (browserLock and ask),
      saved' = saved.with("lock", fileLock and ask),
      unit' = unit, told' = told, losses' = losses, oops' = oops,
      saw' = { ...saw, damageAsked: saw.damageAsked or (ask and damaged), quiet: saw.quiet or (locked and not(ask)),
        changed: saw.changed or (ask and damaged and G_STRICT and touched),
        onlyIgnore: saw.onlyIgnore or (ask and damaged and G_STRICT and touched and not(anchored)),
        edited: saw.edited or (ask and damaged and G_INSIDE and inside) },
    }
  }

  // FR-4.7: somebody changes the screen of the unit in progress while no run is on: moves, turns or resizes it, or
  // changes a layer in it. `keeps` says whether the place of the component is still certain
  action handChange(keeps: bool): bool = all {
    elsewhere' = elsewhere, inside' = inside, insideDone' = insideDone,
    phase != "running", damaged, not(touched),
    touched' = true, anchored' = keeps, stuck' = stuck, presses' = presses,
    unit' = unit, fileLock' = fileLock, browserLock' = browserLock, saved' = saved, phase' = phase,
    asked' = asked, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  // FR-4.7: somebody changes what is inside a copy or an original, without a size. `copy` says that it is the copy
  // of the unfinished component
  action handInside(copy: bool): bool = all {
    elsewhere' = elsewhere,
    inside' = (inside or (copy and damaged)), insideDone' = (insideDone or not(copy)),
    phase != "running", locked,
    unit' = unit, touched' = touched, anchored' = anchored, stuck' = stuck, presses' = presses,
    fileLock' = fileLock, browserLock' = browserLock, saved' = saved, phase' = phase,
    asked' = asked, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  // FR-3.4: a change on another screen of the run, which the plugin can compare
  action handElsewhere = all {
    elsewhere' = true, inside' = inside, insideDone' = insideDone,
    phase != "running", locked,
    unit' = unit, touched' = touched, anchored' = anchored, stuck' = stuck, presses' = presses,
    fileLock' = fileLock, browserLock' = browserLock, saved' = saved, phase' = phase,
    asked' = asked, told' = told, losses' = losses, oops' = oops, saw' = saw,
  }

  // FR-3.2: Continue, offered only on a screen that is as the plugin left it. It sets the unit right and checks it by
  // the verdict. `ok` is whether that check passes. A repair that does not pass is not tried again
  action continueRun(good: bool): bool = all {
    elsewhere' = elsewhere, inside' = inside, insideDone' = insideDone,
    canContinue,
    phase == "ready",
    // with nothing half done there is no repair that could fail: the run just goes on
    val ok = good or not(damaged)
    val done = ok or not(G_VERIFY)
    all {
      unit' = if (ok) unit.keys().mapBy(c => if (unit.get(c) == "half") "whole" else unit.get(c)) else unit,
      stuck' = (stuck or (not(ok) and G_VERIFY and G_ONCE and damaged)),
      asked' = not(done),
      presses' = if (done) 0 else presses + 1,
      phase' = if (ok) "running" else "ready",
      fileLock' = (if (done and not(ok)) false else G_FILE), browserLock' = (if (done and not(ok)) false else G_BROWSER),
      saved' = saved.with("lock", if (done and not(ok)) false else G_FILE),
      oops' = { ...oops, wroteChanged: oops.wroteChanged or (touched and damaged),
        saidDone: oops.saidDone or (not(ok) and done and damaged),
        lostWork: oops.lostWork or (inside and damaged) },
      saw' = { ...saw, continued: saw.continued or ok, failed: saw.failed or (not(ok) and not(done) and damaged) },
    },
    touched' = touched, anchored' = anchored, told' = false, losses' = 0,
  }

  // FR-1.4, FR-3.2: Continue is refused or stopped before its repair (an agent turn, a fix, Stop, another page)
  action continueStopped = all {
    elsewhere' = elsewhere, inside' = inside, insideDone' = insideDone,
    touched' = touched, anchored' = anchored, stuck' = stuck, presses' = presses,
    canContinue, phase == "ready",
    val keep = G_REPAIR or not(damaged)
    all {
      fileLock' = (keep and G_FILE), browserLock' = (keep and G_BROWSER), saved' = saved.with("lock", keep and G_FILE),
      asked' = keep,
      oops' = oops.with("clearedEarly", oops.clearedEarly or not(keep)),
      saw' = saw.with("stopped", saw.stopped or damaged),
    },
    unit' = unit, phase' = phase, told' = false, losses' = 0,
  }

  // FR-3.3: changes nothing in the design
  action ignore = all {
    elsewhere' = elsewhere, inside' = inside, insideDone' = insideDone,
    touched' = touched, anchored' = anchored, stuck' = stuck, presses' = presses,
    canIgnore, phase == "ready",
    unit' = unit, fileLock' = false, browserLock' = false, saved' = { unit: unit, lock: false },
    phase' = phase, asked' = false, told' = true, losses' = losses,
    oops' = oops, saw' = saw.with("ignored", true),
  }

  // FR-3.4, screen unchanged: the version from before the move, after the warning. It takes everything back
  action restore = all {
    elsewhere' = false, inside' = false, insideDone' = false,
    canRestore, phase == "ready",
    unit' = UNITS.mapBy(_ => "untouched"),
    fileLock' = false, browserLock' = false, saved' = { unit: UNITS.mapBy(_ => "untouched"), lock: false },
    phase' = phase, asked' = false, told' = false, losses' = losses,
    touched' = false, anchored' = false, stuck' = false, presses' = 0,
    oops' = oops.with("lostWork", oops.lostWork or (touched and damaged) or elsewhere or inside or insideDone),
    saw' = saw.with("restored", true),
  }

  // FR-3.4, screen changed: only the unfinished component goes back into its screen, and only where its place is
  // certain. What the user changed stays. `ok` is whether the check after it passes; if not, it says so
  action putBackAlone(ok: bool): bool = all {
    elsewhere' = elsewhere, inside' = inside, insideDone' = insideDone,
    canPutBack, phase == "ready",
    val done = ok or not(G_VERIFY)
    all {
      unit' = if (ok) unit.keys().mapBy(c => if (unit.get(c) == "half") "untouched" else unit.get(c)) else unit,
      stuck' = (stuck or not(done)),
      asked' = not(done),
      fileLock' = (fileLock and not(done)), browserLock' = (browserLock and not(done)),
      saved' = if (done) { unit: if (ok) unit.keys().mapBy(c => if (unit.get(c) == "half") "untouched" else unit.get(c)) else unit, lock: false }
        else saved,
      oops' = oops.with("saidDone", oops.saidDone or (not(ok) and done)).with("lostWork", oops.lostWork or (inside and damaged)),
      saw' = saw.with("putBack", saw.putBack or ok),
    },
    touched' = touched, anchored' = anchored, presses' = presses,
    phase' = phase, told' = told, losses' = losses,
  }

  action step = any {
    start,
    { nondet c = UNITS.oneOf()  any { write(c), check(c), putBack(c) } },
    save, endRun, pause, reload, loseFileLock, loseBrowserLock, open,
    { nondet keeps = Set(true, false).oneOf()  handChange(keeps) },
    { nondet ok = Set(true, false).oneOf()  any { continueRun(ok), putBackAlone(ok) } },
    continueStopped, ignore, restore, handElsewhere,
    { nondet copy = Set(true, false).oneOf()  handInside(copy) },
  }

  // FR-1.1, FR-2.2: with at most one lock lost, damage is never silent once the plugin is open
  val never_silent = (phase == "ready" and damaged and losses <= 1) implies (asked or told)
  // FR-2.3: a finished move, or one that never began, asks nothing
  val no_false_alarm = asked implies not(settled)
  // FR-3.1
  val no_second_move = not(oops.startedOver)
  // FR-1.4
  val cleared_when_checked = not(oops.clearedEarly)
  // FR-1.2: a change in a run has a lock behind it
  val lock_first = (phase == "running" and not(all_are(unit, "untouched"))) implies locked
  // FR-3.1: a question keeps its lock, so it comes back after a reload
  val question_keeps_lock = asked implies locked
  // FR-4.7: Continue never writes on a screen that is not as the plugin left it
  val hands_off_changed = not(oops.wroteChanged)
  // FR-3.2, FR-3.4: never "done" while a component is unfinished
  val never_done_wrong = not(oops.saidDone)
  // FR-3.4, FR-4.7: nothing changed by hand is removed or overwritten, on a screen or inside a copy or an original
  val no_work_lost = not(oops.lostWork)
  // FR-3.3: the question always has a way out
  val way_out = asked implies (canContinue or canRestore or canPutBack or canIgnore)
  // FR-3.2: Continue is tried once: a second click never finds the same question with Continue
  val continue_ends = presses <= 1

  val all_inv = never_silent and no_false_alarm and no_second_move and cleared_when_checked and lock_first
    and question_keeps_lock and hands_off_changed and never_done_wrong and no_work_lost and way_out and continue_ends

  // witnesses: each must be reachable (its negation is violated)
  val w_damage_asked = not(saw.damageAsked)
  val w_continued = not(saw.continued)
  val w_ignored = not(saw.ignored)
  val w_quiet = not(saw.quiet)
  val w_paused = not(saw.paused)
  val w_stopped = not(saw.stopped)
  val w_changed = not(saw.changed)
  val w_put_back = not(saw.putBack)
  val w_only_ignore = not(saw.onlyIgnore)
  val w_restored = not(saw.restored)
  val w_failed = not(saw.failed)
  val w_edited = not(saw.edited)
}

module srs36_interrupted_moves {
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_STRICT = true, G_VERIFY = true, G_ONCE = true, G_SAFEBACK = true, G_WAYOUT = true, G_ELSEWHERE = true, G_INSIDE = true).*
}
module mut_no_browser { // never_silent
  import srs36_base(G_BROWSER = false, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_STRICT = true, G_VERIFY = true, G_ONCE = true, G_SAFEBACK = true, G_WAYOUT = true, G_ELSEWHERE = true, G_INSIDE = true).*
}
module mut_no_file { // never_silent
  import srs36_base(G_BROWSER = true, G_FILE = false, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_STRICT = true, G_VERIFY = true, G_ONCE = true, G_SAFEBACK = true, G_WAYOUT = true, G_ELSEWHERE = true, G_INSIDE = true).*
}
module mut_no_look { // never_silent
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = false, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_STRICT = true, G_VERIFY = true, G_ONCE = true, G_SAFEBACK = true, G_WAYOUT = true, G_ELSEWHERE = true, G_INSIDE = true).*
}
module mut_no_block { // no_second_move
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = false, G_CHECKED = true, G_REPAIR = true, G_STRICT = true, G_VERIFY = true, G_ONCE = true, G_SAFEBACK = true, G_WAYOUT = true, G_ELSEWHERE = true, G_INSIDE = true).*
}
module mut_clear_early { // cleared_when_checked
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = false, G_REPAIR = true, G_STRICT = true, G_VERIFY = true, G_ONCE = true, G_SAFEBACK = true, G_WAYOUT = true, G_ELSEWHERE = true, G_INSIDE = true).*
}
module mut_end_unrepaired { // cleared_when_checked
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = false, G_STRICT = true, G_VERIFY = true, G_ONCE = true, G_SAFEBACK = true, G_WAYOUT = true, G_ELSEWHERE = true, G_INSIDE = true).*
}
module mut_loose { // hands_off_changed
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_STRICT = false, G_VERIFY = true, G_ONCE = true, G_SAFEBACK = true, G_WAYOUT = true, G_ELSEWHERE = true, G_INSIDE = true).*
}
module mut_no_verify { // never_done_wrong
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_STRICT = true, G_VERIFY = false, G_ONCE = true, G_SAFEBACK = true, G_WAYOUT = true, G_ELSEWHERE = true, G_INSIDE = true).*
}
module mut_again { // continue_ends
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_STRICT = true, G_VERIFY = true, G_ONCE = false, G_SAFEBACK = true, G_WAYOUT = true, G_ELSEWHERE = true, G_INSIDE = true).*
}
module mut_restore_changed { // no_work_lost
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_STRICT = true, G_VERIFY = true, G_ONCE = true, G_SAFEBACK = false, G_WAYOUT = true, G_ELSEWHERE = true, G_INSIDE = true).*
}
module mut_no_way_out { // way_out
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_STRICT = true, G_VERIFY = true, G_ONCE = true, G_SAFEBACK = true, G_WAYOUT = false, G_ELSEWHERE = true, G_INSIDE = true).*
}
module mut_restore_elsewhere { // no_work_lost
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_STRICT = true, G_VERIFY = true, G_ONCE = true, G_SAFEBACK = true, G_WAYOUT = true, G_ELSEWHERE = false, G_INSIDE = true).*
}
module mut_blind_inside { // no_work_lost
  import srs36_base(G_BROWSER = true, G_FILE = true, G_LOOK = true, G_BLOCK = true, G_CHECKED = true, G_REPAIR = true, G_STRICT = true, G_VERIFY = true, G_ONCE = true, G_SAFEBACK = true, G_WAYOUT = true, G_ELSEWHERE = true, G_INSIDE = false).*
}
