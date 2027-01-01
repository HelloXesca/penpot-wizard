// SRS-25: Design system care. Two parts in one state machine; any action can interleave with any other.
//
//   R  relocation: main components that sit in a screen are moved to the home of the design system.
//      On one page, a move is one step: the copy is placed and the main leaves together. Between pages it is two
//      writes with a page change between them. The run can stop there (plugin closed, page changed, agent turn),
//      and Penpot can ignore a move (SRS-10 S-2). A record in the file names the half-done move, so the user
//      can finish it or remove the copy later. The user can edit a component or delete a copy at any time.
//   A  audit: three areas are read one by one, then a report is made. The design can change at any time. "Check the
//      rest" (FR-4.3) starts from the areas of the last report that were read and have not changed since.
//
// The G_* constants are guards. All are true in the product model (module srs25_design_system_care). Each
// mutant module below switches one off; the invariant named beside it must then be violated.
// `node scripts/checkSrs25Mutants.js` runs the model, the mutants and the witnesses.
//
// Abstractions: component 1 is in a screen on the home's page, 2 and 3 are in screens on other pages, 4 starts at
// home. `rev` counts the user's edits of a component (at most 2). A move that Penpot applies keeps the component
// and its links: that is what tests T-1 and T-2 have to show in Penpot, and the model does not show it.
// The design with moves between pages (CROSS_PAGE = true, SAME = Set(1)) stays checked as approved; srs25_one_page is what is built.
// G_KEEP_ID = false is a mover that deletes and rebuilds. That a one-page move really is one step is T-6. Variant
// sets (which leave no copy), a main that the user deletes, a second user, undo steps, a unit that cannot be put
// back, token moves, renames and the wording are not modelled. A report is one atomic step.
module srs25_base {
  const G_APPROVAL: bool // FR-5.4: a write needs an approval
  const G_PLAN_BOUND: bool // FR-5.4: a new plan drops the approval of the old one
  const G_RECHECK: bool // FR-5.6: a component changed since the plan is skipped
  const G_COPY_FIRST: bool // FR-5.5: the copy is in the screen before the main leaves it
  const G_READ_COPY: bool // FR-5.16: whether the copy exists is read from Penpot, not from the record
  const G_ONE_STEP: bool // FR-5.5: on one page, copy and move are one step
  const G_RECORD: bool // FR-5.16: the record of a half-done move is written together with the copy
  const G_ONE_COPY: bool // FR-5.8: a resumed move does not place a second copy
  const G_CLEANUP: bool // FR-5.7: a failed or skipped move takes its copy away
  const G_STOP: bool // FR-5.7: a failure stops the run
  const G_KEEP_ID: bool // FR-5.3: the main is moved, never deleted and rebuilt
  const G_VERSION: bool // FR-5.9: no write before a version is saved
  const G_TURN: bool // FR-5.8: no write during an agent turn or a fix action
  const G_COVERAGE: bool // FR-4.3: an area that was not read in full is never healthy
  const G_REREAD: bool // FR-4.4: a change during the audit makes its area unread
  const G_MARK_OLD: bool // FR-4.4: a change after the report marks it
  const G_REST_FRESH: bool // FR-4.3: Check the rest keeps no area that changed since it was read
  const CROSS_PAGE: bool // T-2: can the plugin write a unit on another page? Penpot 2.20.2: no (FR-5.11)
  const SAME: Set[int] // the strays on the page of the home; what is built checks two of them

  pure val COMPS = Set(1, 2, 3, 4)
  pure val STRAYS = Set(1, 2, 3) // in a screen at the start
  pure val AREAS = Set(0, 1, 2)
  pure val MAX_REV = 2
  pure val MAX_PLANS = 5

  // R: the file
  var place: int -> str        // "screen" or "home"
  var alive: int -> bool       // the component, with its id
  var linked: int -> bool      // the copies elsewhere in the file still point at it
  var copies: int -> int       // copies this feature left in the old place
  var rev: int -> int
  var record: Set[int]         // half-done moves written in the file's plugin data; survives a reload
  // R: the plugin
  var plan: int -> int         // component -> its rev when the plan was made
  var planId: int
  var approvedId: int          // -1: no approval
  var phase: str               // "idle" or "running"
  var cleaning: int            // the component whose copy is to be taken away now; 0: none
  var version: bool            // a version was saved for this run
  var failed: bool             // a move failed in this run
  var ended: bool              // the last run came to its own end: all done, or stopped by a failure
  var busy: bool               // an agent turn or a fix action is running
  // R: ghosts
  var seen: Set[(int, int)]    // (component, rev) that the user approved last
  var userGone: Set[int]       // the user deleted the copy after the move: not our hole
  var oops: { unapproved: bool, unsaved: bool, inTurn: bool, afterFail: bool } // a write that broke a rule
  var saw: { finishing: bool, copyDeleted: bool, copyAgain: bool, removed: bool, skipped: bool, failedMove: bool }
  // A
  var bad: int -> bool         // the area has a problem now
  var wasRead: int -> bool     // read in this audit, and not changed since
  var foundBad: int -> bool    // what the audit read
  var report: int -> str       // "none", "healthy", "needsWork" or "partial"
  var overall: str             // "none", "complete" or "partial"
  var reportOld: bool          // the design changed after the report
  var trueRead: Set[int]       // ghost: areas that were read and current when the report was made
  var kept: int -> bool        // read for the last report and not changed since
  var lastBad: int -> bool     // what that report read
  var resting: bool            // the audit in progress started from a kept area
  var restUsed: bool           // ghost: the report came from such an audit

  action init = all {
    place' = COMPS.mapBy(c => if (STRAYS.contains(c)) "screen" else "home"),
    alive' = COMPS.mapBy(c => true),
    linked' = COMPS.mapBy(c => true),
    copies' = COMPS.mapBy(c => 0),
    rev' = COMPS.mapBy(c => 0),
    record' = Set(),
    plan' = Map(), planId' = 0, approvedId' = -1, phase' = "idle", cleaning' = 0,
    version' = false, failed' = false, ended' = false, busy' = false,
    seen' = Set(), userGone' = Set(),
    oops' = { unapproved: false, unsaved: false, inTurn: false, afterFail: false },
    saw' = { finishing: false, copyDeleted: false, copyAgain: false, removed: false, skipped: false, failedMove: false },
    bad' = AREAS.mapBy(a => a == 0),
    wasRead' = AREAS.mapBy(a => false),
    foundBad' = AREAS.mapBy(a => false),
    report' = AREAS.mapBy(a => "none"),
    overall' = "none", reportOld' = false, trueRead' = Set(),
    kept' = AREAS.mapBy(a => false), lastBad' = AREAS.mapBy(a => false), resting' = false, restUsed' = false,
  }

  action keepRest = all { kept' = kept, lastBad' = lastBad, resting' = resting, restUsed' = restUsed }
  action keepAudit = all {
    bad' = bad, wasRead' = wasRead, foundBad' = foundBad, report' = report,
    overall' = overall, reportOld' = reportOld, trueRead' = trueRead, keepRest,
  }
  action keepMains = all { place' = place, alive' = alive, linked' = linked }
  action keepCopies = all { copies' = copies, record' = record, userGone' = userGone }
  action keepFile = all { keepMains, keepCopies, rev' = rev }
  action keepPlan = all { plan' = plan, planId' = planId, approvedId' = approvedId, seen' = seen }
  action keepRun = all { phase' = phase, cleaning' = cleaning, version' = version, failed' = failed, ended' = ended }
  action keepReloc = all { keepFile, keepPlan, keepRun, busy' = busy, oops' = oops, saw' = saw }

  // ---- R: the user ----

  action userEdit(c: int): bool = all {
    rev.get(c) < MAX_REV,
    rev' = rev.set(c, rev.get(c) + 1),
    keepMains, keepCopies, keepPlan, keepRun, busy' = busy, oops' = oops, saw' = saw, keepAudit,
  }

  action userDeletesCopy(c: int): bool = all {
    copies.get(c) > 0,
    copies' = copies.set(c, copies.get(c) - 1),
    userGone' = if (place.get(c) == "home") userGone.union(Set(c)) else userGone,
    record' = record,
    saw' = { ...saw, copyDeleted: saw.copyDeleted or place.get(c) == "screen" },
    keepMains, rev' = rev, keepPlan, keepRun, busy' = busy, oops' = oops, keepAudit,
  }

  // An agent turn or a fix action starts. A move that is running stops first.
  action startTurn = all {
    not(busy),
    busy' = true,
    if (G_TURN and phase == "running") stopRun(false) else all { keepRun, keepPlan },
    keepFile, oops' = oops, saw' = saw, keepAudit,
  }
  action endTurn = all {
    busy,
    busy' = false,
    keepFile, keepPlan, keepRun, oops' = oops, saw' = saw, keepAudit,
  }

  // The run is over. What was only in memory is gone, the approval too.
  action stopRun(own: bool): bool = all {
    phase' = "idle", cleaning' = 0, version' = false, failed' = failed, ended' = own,
    plan' = Map(), planId' = planId, approvedId' = -1, seen' = seen,
  }

  // FR-5.11: a unit on another page than the home is left out when the plugin cannot write it
  def reachable(c: int): bool = CROSS_PAGE or SAME.contains(c)

  // A plan lists what is still in a screen. A half-done move is settled first (FR-5.16).
  action makePlan = all {
    phase == "idle",
    planId < MAX_PLANS,
    record == Set(),
    plan' = COMPS.filter(c => place.get(c) == "screen" and alive.get(c) and reachable(c)).mapBy(c => rev.get(c)),
    planId' = planId + 1,
    approvedId' = if (G_PLAN_BOUND) approvedId else (if (approvedId == -1) -1 else planId + 1),
    seen' = Set(), // the user has not seen the new plan
    keepFile, keepRun, busy' = busy, oops' = oops, saw' = saw, keepAudit,
  }

  action approve = all {
    phase == "idle",
    plan.keys() != Set(),
    approvedId' = planId,
    seen' = plan.keys().map(c => (c, plan.get(c))),
    plan' = plan, planId' = planId,
    keepFile, keepRun, busy' = busy, oops' = oops, saw' = saw, keepAudit,
  }

  // Saving the version can fail. Then nothing starts.
  action startRun(saved: bool): bool = all {
    phase == "idle",
    not(busy),
    plan.keys() != Set(),
    not(G_APPROVAL) or approvedId == planId,
    saved or not(G_VERSION),
    phase' = "running", cleaning' = 0, version' = saved, failed' = false, ended' = false,
    keepFile, keepPlan, busy' = busy, oops' = oops, saw' = saw, keepAudit,
  }

  // "Finish the move": a run for the one half-done component. The click approves it as it is now.
  action finishMove(c: int, saved: bool): bool = all {
    reachable(c),
    phase == "idle",
    not(busy),
    record.contains(c),
    planId < MAX_PLANS,
    saved or not(G_VERSION),
    plan' = Map(c -> rev.get(c)), planId' = planId + 1, approvedId' = planId + 1, seen' = Set((c, rev.get(c))),
    phase' = "running", cleaning' = 0, version' = saved, failed' = false, ended' = false,
    keepFile, busy' = busy, oops' = oops, saw' = { ...saw, finishing: true }, keepAudit,
  }

  // "Remove the copy": the main stays in its screen, as before the run.
  action removeCopy(c: int): bool = all {
    phase == "idle",
    not(busy),
    record.contains(c),
    copies' = copies.set(c, 0), record' = record.exclude(Set(c)), userGone' = userGone,
    keepMains, rev' = rev, keepPlan, keepRun, busy' = busy, oops' = oops,
    saw' = { ...saw, removed: true }, keepAudit,
  }

  // ---- R: the run ----

  def fresh(c: int): bool = not(G_RECHECK) or rev.get(c) == plan.get(c)
  def without(c: int): int -> int = plan.keys().exclude(Set(c)).mapBy(x => plan.get(x))
  def canWrite(c: int): bool = and {
    phase == "running",
    cleaning == 0,
    not(G_TURN) or not(busy),
    not(G_STOP) or not(failed),
    plan.keys().contains(c),
    place.get(c) == "screen",
    fresh(c),
    record.subseteq(Set(c)), // a half-done move is settled before the next one starts
  }

  action noteWrite(c: int): bool =
    oops' = {
      unapproved: oops.unapproved or not(seen.contains((c, rev.get(c)))),
      unsaved: oops.unsaved or not(version),
      inTurn: oops.inTurn or busy,
      afterFail: oops.afterFail or failed,
    }

  // One page: copy and move in one step. When Penpot does not apply it, the step is taken back and the run stops.
  action moveOnePage(c: int, ok: bool): bool = all {
    G_ONE_STEP,
    SAME.contains(c),
    canWrite(c),
    noteWrite(c),
    if (ok) all {
      place' = place.set(c, "home"), copies' = copies.set(c, copies.get(c) + 1),
      plan' = without(c), planId' = planId, approvedId' = approvedId, seen' = seen, keepRun, saw' = saw,
    } else all {
      place' = place, copies' = copies, afterFailure(c, 0), saw' = { ...saw, failedMove: true },
    },
    alive' = if (ok or G_KEEP_ID) alive else alive.set(c, false),
    linked' = if (G_KEEP_ID) linked else linked.set(c, false),
    record' = record, userGone' = userGone, rev' = rev, busy' = busy, keepAudit,
  }

  // `clean` is the component whose copy still has to go, or 0.
  action afterFailure(c: int, clean: int): bool = all {
    plan' = without(c), planId' = planId, approvedId' = approvedId, seen' = seen,
    phase' = phase, cleaning' = clean, version' = version, failed' = true, ended' = ended,
  }

  // Two pages, first write, on the page of the screen: the copy, and the record that names it.
  action placeCopy(c: int): bool = all {
    reachable(c),
    not(G_ONE_STEP) or not(SAME.contains(c)),
    canWrite(c),
    if (G_ONE_COPY) copies.get(c) == 0 and (G_READ_COPY or not(record.contains(c))) else copies.get(c) < 2,
    copies' = copies.set(c, copies.get(c) + 1),
    record' = if (G_RECORD) record.union(Set(c)) else record,
    noteWrite(c),
    saw' = { ...saw, copyAgain: saw.copyAgain or record.contains(c) },
    userGone' = userGone, keepMains, rev' = rev, keepPlan, keepRun, busy' = busy, keepAudit,
  }

  // Two pages, second write, on the page of the home: the main. Penpot applies it (ok) or ignores it.
  action moveMain(c: int, ok: bool): bool = all {
    reachable(c),
    not(G_ONE_STEP) or not(SAME.contains(c)),
    canWrite(c),
    not(G_COPY_FIRST) or (if (G_READ_COPY) copies.get(c) > 0 else record.contains(c)),
    noteWrite(c),
    if (ok) all {
      place' = place.set(c, "home"), record' = record.exclude(Set(c)),
      plan' = without(c), planId' = planId, approvedId' = approvedId, seen' = seen, keepRun, saw' = saw,
    } else all {
      place' = place, record' = record, afterFailure(c, c), saw' = { ...saw, failedMove: true },
    },
    alive' = if (ok or G_KEEP_ID) alive else alive.set(c, false),
    linked' = if (G_KEEP_ID) linked else linked.set(c, false),
    copies' = copies, userGone' = userGone, rev' = rev, busy' = busy, keepAudit,
  }

  // A component that changed since the plan is skipped. A copy already placed is taken away next.
  action skipChanged(c: int): bool = all {
    phase == "running", cleaning == 0, not(failed and G_STOP),
    plan.keys().contains(c),
    not(fresh(c)),
    plan' = without(c), planId' = planId, approvedId' = approvedId, seen' = seen,
    phase' = phase, cleaning' = if (record.contains(c)) c else 0, version' = version, failed' = failed, ended' = ended,
    keepFile, busy' = busy, oops' = oops, saw' = { ...saw, skipped: true }, keepAudit,
  }

  action cleanUp = all {
    phase == "running",
    cleaning != 0,
    not(G_TURN) or not(busy),
    copies' = if (G_CLEANUP) copies.set(cleaning, 0) else copies,
    record' = record.exclude(Set(cleaning)), userGone' = userGone,
    phase' = phase, cleaning' = 0, version' = version, failed' = failed, ended' = ended,
    keepMains, rev' = rev, keepPlan, busy' = busy, oops' = oops, saw' = saw, keepAudit,
  }

  action endRun = all {
    phase == "running",
    cleaning == 0,
    plan.keys() == Set() or failed,
    stopRun(true),
    keepFile, busy' = busy, oops' = oops, saw' = saw, keepAudit,
  }

  // The plugin closes, the user presses Stop or opens another page. The design and the record stay as they are.
  action interrupt = all {
    phase == "running",
    stopRun(false),
    keepFile, busy' = busy, oops' = oops, saw' = saw, keepAudit,
  }

  // ---- A ----

  // The design changes in an area. In the mutants the audit, or the report, does not notice.
  action change(a: int): bool = all {
    bad' = bad.set(a, not(bad.get(a))),
    wasRead' = if (G_REREAD) wasRead.set(a, false) else wasRead,
    foundBad' = foundBad, report' = report, overall' = overall,
    reportOld' = if (G_MARK_OLD) overall != "none" else reportOld,
    trueRead' = trueRead,
    kept' = if (G_REST_FRESH) kept.set(a, false) else kept,
    lastBad' = lastBad, resting' = resting, restUsed' = restUsed,
    keepReloc,
  }

  action readArea(a: int): bool = all {
    wasRead' = wasRead.set(a, true),
    foundBad' = foundBad.set(a, bad.get(a)),
    bad' = bad, report' = report, overall' = overall, reportOld' = reportOld, trueRead' = trueRead, keepRest,
    keepReloc,
  }

  // "Check the rest": the kept areas count as read, with what the last report read of them
  action checkRest = all {
    overall == "partial",
    wasRead' = kept,
    foundBad' = AREAS.mapBy(a => kept.get(a) and lastBad.get(a)),
    resting' = AREAS.exists(a => kept.get(a)),
    bad' = bad, report' = report, overall' = overall, reportOld' = reportOld, trueRead' = trueRead,
    kept' = kept, lastBad' = lastBad, restUsed' = restUsed,
    keepReloc,
  }

  // The report. It can be made at any time: the user may stop the audit early.
  action makeReport = all {
    report' = AREAS.mapBy(a =>
      if (not(wasRead.get(a)) and G_COVERAGE) "partial"
      else if (foundBad.get(a)) "needsWork" else "healthy"),
    overall' = if (AREAS.forall(a => wasRead.get(a)) or not(G_COVERAGE)) "complete" else "partial",
    trueRead' = AREAS.filter(a => wasRead.get(a) and foundBad.get(a) == bad.get(a)),
    wasRead' = AREAS.mapBy(a => false), // the next audit starts again
    foundBad' = AREAS.mapBy(a => false),
    reportOld' = false,
    bad' = bad,
    kept' = wasRead, lastBad' = foundBad, restUsed' = resting, resting' = false,
    keepReloc,
  }

  action stepAudit = any {
    nondet a = AREAS.oneOf() any { change(a), readArea(a) },
    makeReport,
    checkRest,
  }

  // Relocation only: runs reach the end of a plan more often.
  action stepReloc = any {
    nondet c = COMPS.oneOf() any {
      userEdit(c), userDeletesCopy(c), finishMove(c, true), finishMove(c, false), removeCopy(c),
      moveOnePage(c, true), moveOnePage(c, false), placeCopy(c), moveMain(c, true), moveMain(c, false), skipChanged(c),
    },
    startTurn, endTurn, makePlan, approve, startRun(true), startRun(false), cleanUp, endRun, interrupt,
  }

  // Runs without trouble, a subset of stepReloc: they reach the end of a full plan (used by w_all_moved).
  action stepSmooth = any {
    nondet c = COMPS.oneOf() any { moveOnePage(c, true), placeCopy(c), moveMain(c, true) },
    makePlan, approve, startRun(true), endRun,
  }

  action step = any { stepReloc, stepAudit }

  // ---- invariants ----

  // FR-5.3: no component is lost and no link to it breaks.
  val none_lost = COMPS.forall(c => alive.get(c) and linked.get(c))

  // FR-5.5: a screen never has a hole. A moved main left a copy behind, unless the user deleted that copy later.
  val no_hole = STRAYS.forall(c => place.get(c) == "home" implies (copies.get(c) >= 1 or userGone.contains(c)))

  // FR-5.5: a move on one page is never half done, not even when the run is stopped.
  val same_page_whole = SAME.forall(c => place.get(c) == "screen" implies copies.get(c) == 0)

  // FR-5.16: an extra copy in a screen is always named in the file's record, and there is at most one.
  val half_is_recorded = and {
    STRAYS.forall(c => (place.get(c) == "screen" and copies.get(c) > 0) implies record.contains(c)),
    record.size() <= 1,
  }

  // FR-5.8: running or resuming any number of times gives at most one copy, and never touches what was home.
  val idempotent = and {
    COMPS.forall(c => copies.get(c) <= 1),
    COMPS.exclude(STRAYS).forall(c => copies.get(c) == 0 and place.get(c) == "home"),
  }

  // FR-5.7: when a run comes to its own end, also after a failure, there is no half-done move.
  val no_leftover = ended implies
    COMPS.forall(c => place.get(c) == "screen" implies copies.get(c) == 0)

  // FR-5.7: after a failure the run moves nothing more.
  val stops_on_failure = not(oops.afterFail)

  // FR-5.4, FR-5.6: every write was approved by the user, in the state the user saw.
  val writes_approved = not(oops.unapproved)

  // FR-5.9: every write came after a saved version.
  val version_first = not(oops.unsaved)

  // FR-5.8: nothing is moved during an agent turn or a fix action.
  val no_write_in_turn = not(oops.inTurn)

  // FR-4.3, FR-4.4: "healthy" and "complete" are only said of what was read and still current.
  val no_false_health = and {
    AREAS.forall(a => report.get(a) == "healthy" implies trueRead.contains(a)),
    overall == "complete" implies trueRead == AREAS,
  }

  // FR-4.4: a report that does not match the design any more is marked "May be out of date".
  val old_is_marked = or {
    overall == "none",
    reportOld,
    AREAS.forall(a => (report.get(a) == "healthy" implies not(bad.get(a))) and (report.get(a) == "needsWork" implies bad.get(a))),
  }

  val all_inv = and {
    none_lost, no_hole, same_page_whole, half_is_recorded, idempotent, no_leftover, stops_on_failure,
    writes_approved, version_first, no_write_in_turn, no_false_health, old_is_marked,
  }

  // FR-5.11, first sentence: a unit that cannot change page is where it was, with no copy and no record. Only for
  // CROSS_PAGE = false; with true it must be violated.
  val other_page_left = and {
    STRAYS.exclude(SAME).forall(c => place.get(c) == "screen" and copies.get(c) == 0),
    record == Set(),
  }
  val one_page_inv = and { all_inv, other_page_left }
  // a witness of the one-page model: a run that ends with every unit of the home's page home
  val v_same_moved = not(ended and not(failed) and SAME.forall(c => place.get(c) == "home"))

  // ---- witnesses: each must be VIOLATED, which shows that the state is reached ----
  val w_all_moved = not(ended and STRAYS.forall(c => place.get(c) == "home"))
  val w_half_done = not(phase == "idle" and record.exists(c => copies.get(c) > 0))
  val w_finished_half = not(ended and saw.finishing and Set(2, 3).exists(c => place.get(c) == "home"))
  val w_removed_copy = not(saw.removed)
  val w_copy_replaced = not(saw.copyDeleted and saw.copyAgain and ended and not(failed))
  val w_skipped = not(ended and saw.skipped)
  val w_stopped_by_failure = not(ended and failed)
  val w_moved_after_failure = not(saw.failedMove and ended and not(failed) and STRAYS.exists(c => place.get(c) == "home"))
  val w_complete = not(overall == "complete")
  val w_partial = not(overall == "partial" and AREAS.exists(a => report.get(a) == "healthy"))
  val w_rest_complete = not(overall == "complete" and restUsed)
}

// The product model. Run this one.
module srs25_design_system_care {
  import srs25_base(G_APPROVAL = true, G_PLAN_BOUND = true, G_RECHECK = true, G_COPY_FIRST = true, G_READ_COPY = true, G_ONE_STEP = true, G_RECORD = true, G_ONE_COPY = true, G_CLEANUP = true, G_STOP = true, G_KEEP_ID = true, G_VERSION = true, G_TURN = true, G_COVERAGE = true, G_REREAD = true, G_MARK_OLD = true, G_REST_FRESH = true, CROSS_PAGE = true, SAME = Set(1)).*
}

// What is built while T-2 has failed (SRS-25 FR-5.11): the plugin writes units of the home's page only.
module srs25_one_page {
  import srs25_base(G_APPROVAL = true, G_PLAN_BOUND = true, G_RECHECK = true, G_COPY_FIRST = true, G_READ_COPY = true, G_ONE_STEP = true, G_RECORD = true, G_ONE_COPY = true, G_CLEANUP = true, G_STOP = true, G_KEEP_ID = true, G_VERSION = true, G_TURN = true, G_COVERAGE = true, G_REREAD = true, G_MARK_OLD = true, G_REST_FRESH = true, CROSS_PAGE = false, SAME = Set(1, 2)).*
}

// one unit of each page cannot show that a run goes on after a failure there
module one_mut_stop { // stops_on_failure
  import srs25_base(G_APPROVAL = true, G_PLAN_BOUND = true, G_RECHECK = true, G_COPY_FIRST = true, G_READ_COPY = true, G_ONE_STEP = true, G_RECORD = true, G_ONE_COPY = true, G_CLEANUP = true, G_STOP = false, G_KEEP_ID = true, G_VERSION = true, G_TURN = true, G_COVERAGE = true, G_REREAD = true, G_MARK_OLD = true, G_REST_FRESH = true, CROSS_PAGE = false, SAME = Set(1, 2)).*
}

// Mutants: one guard off. The invariant in the comment must be violated.
module mut_approval { // writes_approved
  import srs25_base(G_APPROVAL = false, G_PLAN_BOUND = true, G_RECHECK = true, G_COPY_FIRST = true, G_READ_COPY = true, G_ONE_STEP = true, G_RECORD = true, G_ONE_COPY = true, G_CLEANUP = true, G_STOP = true, G_KEEP_ID = true, G_VERSION = true, G_TURN = true, G_COVERAGE = true, G_REREAD = true, G_MARK_OLD = true, G_REST_FRESH = true, CROSS_PAGE = true, SAME = Set(1)).*
}
module mut_plan_bound { // writes_approved
  import srs25_base(G_APPROVAL = true, G_PLAN_BOUND = false, G_RECHECK = true, G_COPY_FIRST = true, G_READ_COPY = true, G_ONE_STEP = true, G_RECORD = true, G_ONE_COPY = true, G_CLEANUP = true, G_STOP = true, G_KEEP_ID = true, G_VERSION = true, G_TURN = true, G_COVERAGE = true, G_REREAD = true, G_MARK_OLD = true, G_REST_FRESH = true, CROSS_PAGE = true, SAME = Set(1)).*
}
module mut_recheck { // writes_approved
  import srs25_base(G_APPROVAL = true, G_PLAN_BOUND = true, G_RECHECK = false, G_COPY_FIRST = true, G_READ_COPY = true, G_ONE_STEP = true, G_RECORD = true, G_ONE_COPY = true, G_CLEANUP = true, G_STOP = true, G_KEEP_ID = true, G_VERSION = true, G_TURN = true, G_COVERAGE = true, G_REREAD = true, G_MARK_OLD = true, G_REST_FRESH = true, CROSS_PAGE = true, SAME = Set(1)).*
}
module mut_copy_first { // no_hole
  import srs25_base(G_APPROVAL = true, G_PLAN_BOUND = true, G_RECHECK = true, G_COPY_FIRST = false, G_READ_COPY = true, G_ONE_STEP = true, G_RECORD = true, G_ONE_COPY = true, G_CLEANUP = true, G_STOP = true, G_KEEP_ID = true, G_VERSION = true, G_TURN = true, G_COVERAGE = true, G_REREAD = true, G_MARK_OLD = true, G_REST_FRESH = true, CROSS_PAGE = true, SAME = Set(1)).*
}
module mut_read_copy { // no_hole
  import srs25_base(G_APPROVAL = true, G_PLAN_BOUND = true, G_RECHECK = true, G_COPY_FIRST = true, G_READ_COPY = false, G_ONE_STEP = true, G_RECORD = true, G_ONE_COPY = true, G_CLEANUP = true, G_STOP = true, G_KEEP_ID = true, G_VERSION = true, G_TURN = true, G_COVERAGE = true, G_REREAD = true, G_MARK_OLD = true, G_REST_FRESH = true, CROSS_PAGE = true, SAME = Set(1)).*
}
module mut_one_step { // same_page_whole
  import srs25_base(G_APPROVAL = true, G_PLAN_BOUND = true, G_RECHECK = true, G_COPY_FIRST = true, G_READ_COPY = true, G_ONE_STEP = false, G_RECORD = true, G_ONE_COPY = true, G_CLEANUP = true, G_STOP = true, G_KEEP_ID = true, G_VERSION = true, G_TURN = true, G_COVERAGE = true, G_REREAD = true, G_MARK_OLD = true, G_REST_FRESH = true, CROSS_PAGE = true, SAME = Set(1)).*
}
module mut_record { // half_is_recorded
  import srs25_base(G_APPROVAL = true, G_PLAN_BOUND = true, G_RECHECK = true, G_COPY_FIRST = true, G_READ_COPY = true, G_ONE_STEP = true, G_RECORD = false, G_ONE_COPY = true, G_CLEANUP = true, G_STOP = true, G_KEEP_ID = true, G_VERSION = true, G_TURN = true, G_COVERAGE = true, G_REREAD = true, G_MARK_OLD = true, G_REST_FRESH = true, CROSS_PAGE = true, SAME = Set(1)).*
}
module mut_one_copy { // idempotent
  import srs25_base(G_APPROVAL = true, G_PLAN_BOUND = true, G_RECHECK = true, G_COPY_FIRST = true, G_READ_COPY = true, G_ONE_STEP = true, G_RECORD = true, G_ONE_COPY = false, G_CLEANUP = true, G_STOP = true, G_KEEP_ID = true, G_VERSION = true, G_TURN = true, G_COVERAGE = true, G_REREAD = true, G_MARK_OLD = true, G_REST_FRESH = true, CROSS_PAGE = true, SAME = Set(1)).*
}
module mut_cleanup { // no_leftover
  import srs25_base(G_APPROVAL = true, G_PLAN_BOUND = true, G_RECHECK = true, G_COPY_FIRST = true, G_READ_COPY = true, G_ONE_STEP = true, G_RECORD = true, G_ONE_COPY = true, G_CLEANUP = false, G_STOP = true, G_KEEP_ID = true, G_VERSION = true, G_TURN = true, G_COVERAGE = true, G_REREAD = true, G_MARK_OLD = true, G_REST_FRESH = true, CROSS_PAGE = true, SAME = Set(1)).*
}
module mut_stop { // stops_on_failure
  import srs25_base(G_APPROVAL = true, G_PLAN_BOUND = true, G_RECHECK = true, G_COPY_FIRST = true, G_READ_COPY = true, G_ONE_STEP = true, G_RECORD = true, G_ONE_COPY = true, G_CLEANUP = true, G_STOP = false, G_KEEP_ID = true, G_VERSION = true, G_TURN = true, G_COVERAGE = true, G_REREAD = true, G_MARK_OLD = true, G_REST_FRESH = true, CROSS_PAGE = true, SAME = Set(1)).*
}
module mut_keep_id { // none_lost
  import srs25_base(G_APPROVAL = true, G_PLAN_BOUND = true, G_RECHECK = true, G_COPY_FIRST = true, G_READ_COPY = true, G_ONE_STEP = true, G_RECORD = true, G_ONE_COPY = true, G_CLEANUP = true, G_STOP = true, G_KEEP_ID = false, G_VERSION = true, G_TURN = true, G_COVERAGE = true, G_REREAD = true, G_MARK_OLD = true, G_REST_FRESH = true, CROSS_PAGE = true, SAME = Set(1)).*
}
module mut_version { // version_first
  import srs25_base(G_APPROVAL = true, G_PLAN_BOUND = true, G_RECHECK = true, G_COPY_FIRST = true, G_READ_COPY = true, G_ONE_STEP = true, G_RECORD = true, G_ONE_COPY = true, G_CLEANUP = true, G_STOP = true, G_KEEP_ID = true, G_VERSION = false, G_TURN = true, G_COVERAGE = true, G_REREAD = true, G_MARK_OLD = true, G_REST_FRESH = true, CROSS_PAGE = true, SAME = Set(1)).*
}
module mut_turn { // no_write_in_turn
  import srs25_base(G_APPROVAL = true, G_PLAN_BOUND = true, G_RECHECK = true, G_COPY_FIRST = true, G_READ_COPY = true, G_ONE_STEP = true, G_RECORD = true, G_ONE_COPY = true, G_CLEANUP = true, G_STOP = true, G_KEEP_ID = true, G_VERSION = true, G_TURN = false, G_COVERAGE = true, G_REREAD = true, G_MARK_OLD = true, G_REST_FRESH = true, CROSS_PAGE = true, SAME = Set(1)).*
}
module mut_coverage { // no_false_health
  import srs25_base(G_APPROVAL = true, G_PLAN_BOUND = true, G_RECHECK = true, G_COPY_FIRST = true, G_READ_COPY = true, G_ONE_STEP = true, G_RECORD = true, G_ONE_COPY = true, G_CLEANUP = true, G_STOP = true, G_KEEP_ID = true, G_VERSION = true, G_TURN = true, G_COVERAGE = false, G_REREAD = true, G_MARK_OLD = true, G_REST_FRESH = true, CROSS_PAGE = true, SAME = Set(1)).*
}
module mut_reread { // no_false_health
  import srs25_base(G_APPROVAL = true, G_PLAN_BOUND = true, G_RECHECK = true, G_COPY_FIRST = true, G_READ_COPY = true, G_ONE_STEP = true, G_RECORD = true, G_ONE_COPY = true, G_CLEANUP = true, G_STOP = true, G_KEEP_ID = true, G_VERSION = true, G_TURN = true, G_COVERAGE = true, G_REREAD = false, G_MARK_OLD = true, G_REST_FRESH = true, CROSS_PAGE = true, SAME = Set(1)).*
}
module mut_mark_old { // old_is_marked
  import srs25_base(G_APPROVAL = true, G_PLAN_BOUND = true, G_RECHECK = true, G_COPY_FIRST = true, G_READ_COPY = true, G_ONE_STEP = true, G_RECORD = true, G_ONE_COPY = true, G_CLEANUP = true, G_STOP = true, G_KEEP_ID = true, G_VERSION = true, G_TURN = true, G_COVERAGE = true, G_REREAD = true, G_MARK_OLD = false, G_REST_FRESH = true, CROSS_PAGE = true, SAME = Set(1)).*
}
module mut_rest_fresh { // no_false_health
  import srs25_base(G_APPROVAL = true, G_PLAN_BOUND = true, G_RECHECK = true, G_COPY_FIRST = true, G_READ_COPY = true, G_ONE_STEP = true, G_RECORD = true, G_ONE_COPY = true, G_CLEANUP = true, G_STOP = true, G_KEEP_ID = true, G_VERSION = true, G_TURN = true, G_COVERAGE = true, G_REREAD = true, G_MARK_OLD = true, G_REST_FRESH = false, CROSS_PAGE = true, SAME = Set(1)).*
}
