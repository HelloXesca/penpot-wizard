// SRS-34 FR-8: building several screens at the same time.
// Built: the tool `build-screens` (src/assets/tools/buildScreensTool.js) has one frame made per screen
// (src/plugin/screenBoards.js), then runs one Drawer per screen, at most MAX_WORKERS at a time (createLimiter in
// src/utils/screenBuild.js). Scripts still run one at a time (src/codeMode/runScript.js, the UI mutex).
// The test on the real code: src/assets/tools/__tests__/buildScreens.model.test.js.
//
// State: per screen its frame and the state of its worker, the script queue, the one running script, the turn's
// delegation budget (src/stores/turnBudget.js), Stop, and what the tool returned.
//
// The G_* vals are guards, all true in the design. Setting one to false in a scratch copy must violate the invariant
// named beside it. A w_* value must be violated in the unchanged model: the state it denies is reached.
//
// Abstractions: time, the content of screens and scripts, and the model provider are not modelled. A worker may fail at
// any moment for any reason. A worker has at most one script waiting or running. Frames are intervals on one row.
// A worker that ends well may leave a board that cannot be counted (st "unread", the row still says Drawing): what
// the removal of the empty boards says then decides. Penpot may ignore the removal of an empty board: it stays, and
// the removal names it apart from those with something in them.
module srs34_parallel_build {
  val G_LAYOUT  = true  // FR-8.2: a frame starts after the end of the one before, plus the gap -> inv_apart
  val G_FRAMES  = true  // FR-8.2: every frame exists before the first worker starts -> inv_framed
  val G_LIMIT   = true  // FR-8.3: at most MAX_WORKERS at a time -> inv_limit
  val G_BUDGET  = true  // FR-8.3: a worker takes one delegation of the turn's budget -> inv_budget
  val G_ONE     = true  // FR-8.4: one script at a time -> inv_one_script
  val G_NOBUSY  = true  // FR-8.4: a waiting script is not refused with Busy -> inv_never_busy
  val G_FIFO    = true  // FR-8.4: scripts run in the order they arrived -> inv_fifo
  val G_RELEASE = true  // FR-8.4: a worker that ends leaves the queue and gives the script slot back -> inv_no_ghost
  val G_ALONE   = true  // FR-8.5: a screen that fails does not end the others -> inv_alone
  val G_STOP    = true  // FR-8.6: after Stop no worker and no script starts -> inv_stop
  val G_ALL     = true  // FR-8.7: the tool returns when every screen has ended, with a result for each -> inv_all
  val G_CLEAN   = true  // FR-8.8: at the end empty frames go -> inv_clean
  val G_KEEP    = true  // FR-8.8: and frames with something drawn stay -> inv_keep
  val G_DRAWN   = true  // FR-8.7, FR-8.8: a screen that ended with nothing drawn is not done -> inv_done_drawn
  val G_SETTLE  = true  // FR-8.7, FR-8.8: an unread screen whose board stays is done -> inv_drawn_done
  val G_STUCK   = true  // FR-8.7, FR-8.8: an empty board that stayed is not taken for a drawn one -> inv_done_drawn

  pure val N = 4
  pure val IDS = 0.to(N - 1)
  pure val MAX_WORKERS = 3
  pure val LIMIT = 6
  pure val GAP = 60
  pure val WIDTHS = Set(390, 768, 1440)
  pure val MAX_SCRIPTS = 2
  pure val ENDED = Set("done", "failed", "stopped")
  pure val ACTIVE = Set("thinking", "queued", "running")

  type Frame = { x: int, w: int }

  var phase: str                // "idle", "building", "returned"
  var frames: int -> Frame      // the frames that are on the page
  var st: int -> str            // "waiting", "thinking", "queued", "running", "unread", "done", "failed", "stopped"
  var queue: List[int]
  var slot: Set[int]            // the workers whose script runs (at most one in the design)
  var scripts: int -> int       // scripts finished per screen
  var used: int                 // delegations used in this turn
  var stopped: bool
  var results: Set[int]         // screens with a result in the tool's answer
  var lateStart: bool           // ghost: something started after Stop
  var busy: bool                // ghost: a waiting script was refused
  var jumped: bool              // ghost: a script ran before one that arrived earlier
  var victims: Set[int]         // ghost: screens ended by the failure of another
  var emptied: Set[int]         // ghost: screens that ended with nothing drawn and were turned into failed
  var wellEnded: Set[int]       // ghost: screens whose worker ended well
  var wasUnread: Set[int]       // ghost: screens whose board could not be counted
  var stuck: Set[int]           // ghost: empty boards whose removal was ignored

  pure def drawn(sc: int -> int): Set[int] = IDS.filter(i => sc.get(i) > 0)
  pure def without(q: List[int], i: int): List[int] = q.select(j => j != i)

  action init = {
    nondet u = 0.to(LIMIT).oneOf()
    all {
      phase' = "idle", frames' = Map(), st' = IDS.mapBy(_ => "waiting"), queue' = [], slot' = Set(),
      scripts' = IDS.mapBy(_ => 0), used' = u, stopped' = false, results' = Set(),
      lateStart' = false, busy' = false, jumped' = false, victims' = Set(), emptied' = Set(),
      wellEnded' = Set(), wasUnread' = Set(), stuck' = Set(),
    }
  }

  // One message to the plugin: all frames, left to right, from the free place on the page.
  action reserve = {
    nondet origin = Set(0, 500, 3000).oneOf()
    nondet ws = IDS.setOfMaps(WIDTHS).oneOf()
    pure def xOf(i: int): int =
      if (G_LAYOUT) range(0, i).foldl(origin, (x, j) => x + ws.get(j) + GAP) else origin + i * (390 + GAP)
    all {
      phase == "idle", not(stopped),
      phase' = "building",
      frames' = (if (G_FRAMES) IDS else IDS.exclude(Set(N - 1))).mapBy(i => { x: xOf(i), w: ws.get(i) }),
      st' = st, queue' = queue, slot' = slot, scripts' = scripts, used' = used, stopped' = stopped, results' = results,
      lateStart' = lateStart, busy' = busy, jumped' = jumped, victims' = victims, emptied' = emptied, wellEnded' = wellEnded, wasUnread' = wasUnread, stuck' = stuck,
    }
  }

  val active = IDS.filter(i => ACTIVE.contains(st.get(i)))

  // A screen without budget ends as failed; it does not wait for ever.
  action startWorker = {
    nondet i = IDS.oneOf()
    val allowed = not(G_BUDGET) or used < LIMIT
    all {
      phase == "building", st.get(i) == "waiting",
      not(G_LIMIT) or active.size() < MAX_WORKERS,
      not(G_STOP) or not(stopped),
      st' = st.set(i, if (allowed) "thinking" else "failed"),
      used' = if (allowed) used + 1 else used,
      lateStart' = (lateStart or stopped),
      phase' = phase, frames' = frames, queue' = queue, slot' = slot, scripts' = scripts, stopped' = stopped,
      results' = results, busy' = busy, jumped' = jumped, victims' = victims, emptied' = emptied, wellEnded' = wellEnded, wasUnread' = wasUnread, stuck' = stuck,
    }
  }

  action askScript = {
    nondet i = IDS.oneOf()
    all {
      st.get(i) == "thinking", scripts.get(i) < MAX_SCRIPTS, not(stopped),
      st' = st.set(i, "queued"), queue' = queue.append(i),
      phase' = phase, frames' = frames, slot' = slot, scripts' = scripts, used' = used, stopped' = stopped,
      results' = results, lateStart' = lateStart, busy' = busy, jumped' = jumped, victims' = victims, emptied' = emptied, wellEnded' = wellEnded, wasUnread' = wasUnread, stuck' = stuck,
    }
  }

  action runScript = {
    nondet k = queue.indices().oneOf()
    val i = queue[k]
    all {
      queue.length() > 0,
      not(G_ONE) or slot == Set(),
      not(G_FIFO) or k == 0,
      not(G_STOP) or not(stopped),
      st' = st.set(i, "running"), queue' = without(queue, i), slot' = slot.union(Set(i)),
      jumped' = (jumped or k > 0), lateStart' = (lateStart or stopped),
      phase' = phase, frames' = frames, scripts' = scripts, used' = used, stopped' = stopped, results' = results,
      busy' = busy, victims' = victims, emptied' = emptied, wellEnded' = wellEnded, wasUnread' = wasUnread, stuck' = stuck,
    }
  }

  action scriptEnds = {
    nondet i = IDS.oneOf()
    all {
      slot.contains(i), st.get(i) == "running",
      st' = st.set(i, "thinking"), slot' = slot.exclude(Set(i)), scripts' = scripts.set(i, scripts.get(i) + 1),
      phase' = phase, frames' = frames, queue' = queue, used' = used, stopped' = stopped, results' = results,
      lateStart' = lateStart, busy' = busy, jumped' = jumped, victims' = victims, emptied' = emptied, wellEnded' = wellEnded, wasUnread' = wasUnread, stuck' = stuck,
    }
  }

  // The time limit a waiting script has today (MUTEX_WAIT_MS). Off in the design.
  action refuseBusy = {
    nondet i = IDS.oneOf()
    all {
      not(G_NOBUSY), st.get(i) == "queued", slot != Set(),
      st' = st.set(i, "thinking"), queue' = without(queue, i), busy' = true,
      phase' = phase, frames' = frames, slot' = slot, scripts' = scripts, used' = used, stopped' = stopped,
      results' = results, lateStart' = lateStart, jumped' = jumped, victims' = victims, emptied' = emptied, wellEnded' = wellEnded, wasUnread' = wasUnread, stuck' = stuck,
    }
  }

  // The board is counted as soon as its worker ends. The count may fail; after Stop nothing is called done.
  action workerDone = {
    nondet i = IDS.oneOf()
    nondet unreadable = Set(true, false).oneOf()
    all {
      st.get(i) == "thinking",
      st' = st.set(i, if (not(unreadable)) "done" else if (stopped) "stopped" else "unread"),
      wellEnded' = wellEnded.union(Set(i)),
      wasUnread' = if (unreadable and not(stopped)) wasUnread.union(Set(i)) else wasUnread,
      stuck' = stuck,
      phase' = phase, frames' = frames, queue' = queue, slot' = slot, scripts' = scripts, used' = used,
      stopped' = stopped, results' = results, lateStart' = lateStart, busy' = busy, jumped' = jumped, victims' = victims, emptied' = emptied,
    }
  }

  // The provider refuses, the step limit is reached, a script throws...
  action workerFails = {
    nondet i = IDS.oneOf()
    val others = if (G_ALONE) Set() else active.exclude(Set(i))
    val out = others.union(Set(i))
    all {
      active.contains(i),
      st' = IDS.mapBy(j => if (out.contains(j)) "failed" else st.get(j)),
      queue' = if (G_RELEASE) queue.select(j => not(out.contains(j))) else queue,
      slot' = if (G_RELEASE) slot.exclude(out) else slot,
      victims' = victims.union(others), emptied' = emptied, wellEnded' = wellEnded, wasUnread' = wasUnread, stuck' = stuck,
      phase' = phase, frames' = frames, scripts' = scripts, used' = used, stopped' = stopped, results' = results,
      lateStart' = lateStart, busy' = busy, jumped' = jumped,
    }
  }

  action pressStop = all {
    phase == "building", not(stopped),
    stopped' = true,
    st' = IDS.mapBy(i => if (st.get(i) == "unread") "stopped" else st.get(i)),
    phase' = phase, frames' = frames, queue' = queue, slot' = slot, scripts' = scripts, used' = used,
    results' = results, lateStart' = lateStart, busy' = busy, jumped' = jumped, victims' = victims, emptied' = emptied, wellEnded' = wellEnded, wasUnread' = wasUnread, stuck' = stuck,
  }

  // After Stop each screen ends in its own time. A running script may already have drawn something.
  action workerStops = {
    nondet i = IDS.oneOf()
    nondet partial = Set(true, false).oneOf()
    all {
      stopped, phase == "building", not(ENDED.contains(st.get(i))),
      st' = st.set(i, "stopped"),
      queue' = without(queue, i), slot' = slot.exclude(Set(i)),
      scripts' = if (st.get(i) == "running" and partial) scripts.set(i, scripts.get(i) + 1) else scripts,
      phase' = phase, frames' = frames, used' = used, stopped' = stopped, results' = results,
      lateStart' = lateStart, busy' = busy, jumped' = jumped, victims' = victims, emptied' = emptied, wellEnded' = wellEnded, wasUnread' = wasUnread, stuck' = stuck,
    }
  }

  action returnResult = {
    nondet ignored = IDS.powerset().oneOf()
    val unread = IDS.filter(i => st.get(i) == "unread")
    val ended = IDS.filter(i => ENDED.contains(st.get(i))).union(unread)
    val empty = IDS.exclude(drawn(scripts))
    // the removal keeps a board with something in it and takes the others, unless Penpot ignores it
    val stayed = if (G_CLEAN) ignored.intersect(empty) else Set()
    val hollowBoards = if (G_STUCK) empty else empty.exclude(stayed)
    val settled = if (G_SETTLE) unread.exclude(hollowBoards) else Set()
    val unsettled = unread.exclude(settled)
    val bad = IDS.filter(i => st.get(i) != "done")
    val gone = if (not(G_CLEAN)) Set() else if (G_KEEP) empty else bad
    val hollow = if (G_DRAWN) empty.filter(i => st.get(i) == "done") else Set()
    all {
      phase == "building",
      if (G_ALL) ended == IDS else ended.size() > 0,
      phase' = "returned",
      results' = ended,
      stuck' = stayed,
      frames' = frames.keys().exclude(gone.exclude(stayed)).mapBy(i => frames.get(i)),
      st' = IDS.mapBy(i =>
        if (settled.contains(i)) "done" else if (hollow.union(unsettled).contains(i)) "failed" else st.get(i)),
      queue' = queue, slot' = slot, scripts' = scripts, used' = used, stopped' = stopped,
      lateStart' = lateStart, busy' = busy, jumped' = jumped, victims' = victims, emptied' = hollow.union(unsettled.intersect(empty)), wellEnded' = wellEnded, wasUnread' = wasUnread,
    }
  }

  action step = any {
    reserve, startWorker, askScript, runScript, scriptEnds, refuseBusy, workerDone, workerFails, pressStop, workerStops,
    returnResult,
  }

  // Only for the witness w_all_done: the steps of a build in which nothing goes wrong.
  action stepNoTrouble = any { reserve, startWorker, askScript, runScript, scriptEnds, workerDone, returnResult }

  val inv_apart = tuples(frames.keys(), frames.keys()).forall(((a, b)) =>
    a < b implies frames.get(a).x + frames.get(a).w + GAP <= frames.get(b).x)
  val inv_framed = phase == "building" implies active.subseteq(frames.keys())
  val inv_limit = active.size() <= MAX_WORKERS
  val inv_budget = used <= LIMIT
  val inv_one_script = slot.size() <= 1
  val inv_never_busy = not(busy)
  val inv_fifo = not(jumped)
  val inv_no_ghost = and {
    slot.forall(i => st.get(i) == "running"),
    queue.indices().forall(k => st.get(queue[k]) == "queued"),
  }
  val inv_alone = victims == Set()
  val inv_stop = not(lateStart)
  val inv_all = phase == "returned" implies and { results == IDS, active == Set() }
  val inv_clean = phase == "returned" implies frames.keys().subseteq(drawn(scripts).union(stuck))
  val inv_keep = phase == "returned" implies drawn(scripts).intersect(IDS).subseteq(frames.keys())
  val inv_done_drawn = phase == "returned" implies IDS.forall(i => st.get(i) == "done" implies scripts.get(i) > 0)

  // not after Stop: then done is only said for a screen that was counted in time
  val inv_drawn_done = phase == "returned" and not(stopped) implies
    wellEnded.forall(i => scripts.get(i) > 0 implies st.get(i) == "done")

  val all_inv = and {
    inv_apart, inv_framed, inv_limit, inv_budget, inv_one_script, inv_never_busy, inv_fifo, inv_no_ghost, inv_alone,
    inv_stop, inv_all, inv_clean, inv_keep, inv_done_drawn, inv_drawn_done,
  }

  // Witnesses: each must be violated (w_all_done with --step=stepNoTrouble).
  val w_three_active = active.size() < 3
  val w_two_waiting = queue.length() < 2
  val w_all_done = not(phase == "returned" and IDS.forall(i => st.get(i) == "done"))
  val w_mixed = not(phase == "returned" and IDS.exists(i => st.get(i) == "done") and IDS.exists(i => st.get(i) == "failed"))
  val w_stopped_partial = not(phase == "returned" and stopped and frames.keys().size() > 0 and frames.keys().size() < N)
  val w_no_budget = not(used == LIMIT and phase == "returned")
  val w_done_empty = emptied == Set()
  val w_unread_stuck = stuck.intersect(wasUnread) == Set()
  val w_unread_done = not(phase == "returned" and wasUnread.exists(i => st.get(i) == "done"))
  val w_unread_empty = not(phase == "returned" and wasUnread.exists(i => st.get(i) == "failed"))

  run nothingStartsWithoutFramesTest = init.then(startWorker).fail()
}
