// SRS-37 FR-5.3 and FR-5.5 as limits: the mark of an undo block, the wait of the writes after a cut run, and the line
// "not saved yet" (src/plugin/undoKeep.js, src/stores/fileChangeStore.js). One step is one second. The times of the
// events are drawn at the start, so that random traces get there.
// Each G_ constant is one rule. Switched off, it gives a mutant that must break the invariant beside it.
// Check: node scripts/checkSrs37Mutants.js srs37_cut_run
// max-steps: 80
// Not modelled: a clock set forward, storage that refuses, the user's own undo or drawing during the wait, whether
// Penpot really frees a block at 24 s and saves after 3 s (AC-6, AC-14), Penpot's own blocks, several blocks
// (src/plugin/__tests__/undoKeep.test.js), late timers, a second reload, the texts.
module srs37_cut_run_base {
  const G_MARK: bool       // a block begun, and each beat, writes the mark
  const G_WAIT: bool       // a start with a young own mark holds writes until 25 s after it
  const G_BEAT_TIME: bool  // the age counts from the last beat, not from the first open
  const G_CLAMP: bool      // a mark in the future counts as written now
  const G_OWN: bool        // only the mark of this tab and file is read
  const G_UNMARK: bool     // the mark goes when the last block closes
  const G_STOP: bool       // Stop drops what waits
  const G_LATE: bool       // a write of the stopped turn that is asked during the wait is refused
  const G_FRESH: bool      // a write after a gap of 3 s starts with the line off
  const G_TELL: bool       // after 10 s of writing without a 3 s gap the line is on
  const G_GOES: bool       // 4 s after the last write the line is off

  pure val BEAT = 5
  pure val FREE = 24       // Penpot frees a block this long after the last begin: the worst measured
  pure val WAIT = 25
  pure val BACK = 1000     // how far the clock is set back

  // drawn at the start
  var closeAt: int         // the write of the first plugin ends and its block closes
  var cutAt: int           // the plugin is closed
  var restartAt: int
  var askAt: int           // a write is asked for
  var stopAt: int
  var clockAt: int         // the wall clock is set back once
  var runs: { a: int, gap1: int, b: int, gap2: int, c: int }  // the writes of the panel, for the line

  var t: int
  var open: bool           // our block is open in Penpot (also when its plugin is gone)
  var lastBegin: int
  var left: bool           // it was open when the plugin stopped
  var mark: { has: bool, at: int }   // of this tab and file, by the wall clock
  var started: { done: bool, wait: int, cutOpen: bool, setBack: bool }   // the restart
  var held: bool           // the asked write waits
  var sent: bool
  var stopped: bool        // Stop was pressed while the write waited
  var bad: bool            // a write of ours was sent into a block left by a stopped plugin

  // saving
  var writing: bool
  var streak: { on: bool, since: int }
  var due: bool
  var endedAt: int
  var unsaved: { on: bool, since: int }
  var line: bool
  var lineSeen: bool

  pure def wallAt(n: int, setBackAt: int): int = if (n >= setBackAt) n - BACK else n
  pure def runsAt(n: int, r: { a: int, gap1: int, b: int, gap2: int, c: int }): bool = or {
    n < r.a,
    and { n >= r.a + r.gap1, n < r.a + r.gap1 + r.b },
    and { n >= r.a + r.gap1 + r.b + r.gap2, n < r.a + r.gap1 + r.b + r.gap2 + r.c },
  }

  action init = {
    nondet e = 1.to(45).oneOf()
    nondet c = 1.to(35).oneOf()
    nondet d = 1.to(30).oneOf()
    nondet q = 0.to(20).oneOf()
    nondet s = 0.to(80).oneOf()
    nondet k = 1.to(80).oneOf()
    nondet a = 1.to(25).oneOf()
    nondet g1 = 1.to(6).oneOf()
    nondet b = 1.to(15).oneOf()
    nondet g2 = 1.to(6).oneOf()
    nondet z = 1.to(15).oneOf()
    all {
      closeAt' = e, cutAt' = c, restartAt' = c + d, askAt' = c + d + q, stopAt' = s, clockAt' = k,
      runs' = { a: a, gap1: g1, b: b, gap2: g2, c: z },
      t' = 0, open' = true, left' = false, lastBegin' = 0, mark' = { has: G_MARK, at: 0 },
      started' = { done: false, wait: 0, cutOpen: false, setBack: false },
      held' = false, sent' = false, stopped' = false, bad' = false,
      writing' = true, streak' = { on: true, since: 0 }, due' = false, endedAt' = 0,
      unsaved' = { on: true, since: 0 }, line' = false, lineSeen' = false,
    }
  }

  action step = {
    val n = t + 1
    val wall = wallAt(n, clockAt)
    // the first plugin: the block ends, or a beat restarts Penpot's clock
    val alive = n < cutAt
    val closes = open and alive and n == closeAt
    val beats = open and alive and not(closes) and n % BEAT == 0
    val freed = open and not(alive) and n - lastBegin >= FREE
    val openNow = open and not(closes) and not(freed)
    val begunAt = if (beats) n else lastBegin
    val markNow =
      if (closes and G_UNMARK) { has: false, at: 0 }
      else if (beats and G_MARK and G_BEAT_TIME) { has: true, at: wall }
      else mark
    val leftNow = if (n == cutAt) openNow else left
    // the new plugin. B is another tab whose mark is 3 s old
    val read = if (G_OWN or markNow.has) markNow else { has: true, at: wall - 3 }
    val age = wall - read.at
    val wait =
      if (not(G_WAIT) or not(read.has) or age >= WAIT) 0
      else if (age >= 0 or not(G_CLAMP)) WAIT - age
      else WAIT
    val starts = n == restartAt
    val startedNow =
      if (starts) { done: true, wait: wait, cutOpen: leftNow and n - begunAt < WAIT, setBack: n >= clockAt }
      else started
    // the asked write
    val asks = n == askAt
    val waiting = held or asks
    val stops = n == stopAt and waiting and n < restartAt + startedNow.wait
    // Stop was pressed before the write was asked: the turn's write starts late
    val late = asks and stopAt >= restartAt and stopAt < n and n < restartAt + startedNow.wait
    val dropped = (stops and G_STOP) or (late and G_LATE)
    val sends = waiting and not(dropped) and n >= restartAt + startedNow.wait
    // saving
    val writes = runsAt(n, runs)
    val begins = writes and not(writing)
    val ends = writing and not(writes)
    val endedNow = if (ends) n else endedAt
    val gapOver = not(writes) and n - endedNow >= 3
    val newStreak = begins and not(streak.on)
    val streakNow =
      if (newStreak) { on: true, since: n }
      else if (gapOver) { on: false, since: streak.since }
      else streak
    val dueNow = if (newStreak) false else due or (streakNow.on and n - streakNow.since >= 10)
    val lineNow =
      if (G_GOES and not(writes) and n - endedNow >= 4) false
      else if (G_TELL and writes and dueNow) true
      else if (G_FRESH and newStreak) false
      else line
    val unsavedNow =
      if (writes and not(unsaved.on)) { on: true, since: n }
      else if (gapOver) { on: false, since: unsaved.since }
      else unsaved
    all {
      closeAt' = closeAt, cutAt' = cutAt, restartAt' = restartAt, askAt' = askAt, stopAt' = stopAt, clockAt' = clockAt,
      runs' = runs,
      t' = n, open' = openNow, left' = leftNow, lastBegin' = begunAt,
      mark' = if (starts and read.has and age < 0 and G_CLAMP) { has: true, at: wall } else markNow,
      started' = startedNow,
      held' = (waiting and not(dropped) and not(sends)),
      sent' = (sent or sends),
      stopped' = (stopped or stops or late),
      bad' = (bad or (sends and openNow and not(alive))),
      writing' = writes, streak' = streakNow, due' = dueNow, endedAt' = endedNow,
      unsaved' = unsavedNow, line' = lineNow, lineSeen' = (lineSeen or lineNow),
    }
  }

  // FR-5.3: no write of ours goes into a block left by a stopped plugin
  val no_stale_write = not(bad)
  // FR-5.3: a wait never lasts longer than 25 s from the start of the plugin
  val wait_ends = started.wait <= WAIT
  // FR-5.3: unless the clock was set back, a start waits only after a cut of an open block less than 25 s ago
  val waits_only_after_cut = (started.wait > 0 and not(started.setBack)) implies started.cutOpen
  // FR-5.3: a write that Stop found waiting is never sent
  val stop_holds = not(stopped and sent)
  // FR-5.5: work that we have kept unsaved for more than 10 s while we write is told
  val told_when_unsaved = (writing and unsaved.on and t - unsaved.since > 10) implies line
  // FR-5.5: the line of writes that a save is behind does not stay on the next writes
  val line_is_current = (writing and line) implies t - unsaved.since >= 10
  // FR-5.5: 4 s after the last write the line is off
  val line_goes = (not(writing) and t - endedAt >= 4) implies not(line)

  val all_inv = and { no_stale_write, wait_ends, waits_only_after_cut, stop_holds, told_when_unsaved, line_is_current, line_goes }

  // witnesses: each must be violated, which shows that the state is reached
  val w_cut = not(started.done and started.cutOpen and started.wait > 0)
  val w_waited = not(sent and started.wait > 0 and askAt < restartAt + started.wait)   // a held write went after the wait
  val w_stopped = not(stopped)
  val w_future = not(started.setBack and started.wait == WAIT and t >= restartAt + WAIT)
  val w_other = not(started.done and started.wait == 0 and not(mark.has))   // B's mark was there and this tab did not wait
  val w_late = not(stopped and stopAt < askAt)            // a write that started after Stop was asked during the wait
  val w_unsaved = not(line)
  val w_saved = not(lineSeen and not(line))
}

module srs37_cut_run {
  import srs37_cut_run_base(G_MARK = true, G_WAIT = true, G_BEAT_TIME = true, G_CLAMP = true, G_OWN = true, G_UNMARK = true, G_STOP = true, G_LATE = true, G_FRESH = true, G_TELL = true, G_GOES = true).*
}
module mut_no_mark { // no_stale_write
  import srs37_cut_run_base(G_MARK = false, G_WAIT = true, G_BEAT_TIME = true, G_CLAMP = true, G_OWN = true, G_UNMARK = true, G_STOP = true, G_LATE = true, G_FRESH = true, G_TELL = true, G_GOES = true).*
}
module mut_no_wait { // no_stale_write
  import srs37_cut_run_base(G_MARK = true, G_WAIT = false, G_BEAT_TIME = true, G_CLAMP = true, G_OWN = true, G_UNMARK = true, G_STOP = true, G_LATE = true, G_FRESH = true, G_TELL = true, G_GOES = true).*
}
module mut_first_open_time { // no_stale_write
  import srs37_cut_run_base(G_MARK = true, G_WAIT = true, G_BEAT_TIME = false, G_CLAMP = true, G_OWN = true, G_UNMARK = true, G_STOP = true, G_LATE = true, G_FRESH = true, G_TELL = true, G_GOES = true).*
}
module mut_future_mark { // wait_ends
  import srs37_cut_run_base(G_MARK = true, G_WAIT = true, G_BEAT_TIME = true, G_CLAMP = false, G_OWN = true, G_UNMARK = true, G_STOP = true, G_LATE = true, G_FRESH = true, G_TELL = true, G_GOES = true).*
}
module mut_any_mark { // waits_only_after_cut
  import srs37_cut_run_base(G_MARK = true, G_WAIT = true, G_BEAT_TIME = true, G_CLAMP = true, G_OWN = false, G_UNMARK = true, G_STOP = true, G_LATE = true, G_FRESH = true, G_TELL = true, G_GOES = true).*
}
module mut_mark_stays { // waits_only_after_cut
  import srs37_cut_run_base(G_MARK = true, G_WAIT = true, G_BEAT_TIME = true, G_CLAMP = true, G_OWN = true, G_UNMARK = false, G_STOP = true, G_LATE = true, G_FRESH = true, G_TELL = true, G_GOES = true).*
}
module mut_stop_ignored { // stop_holds
  import srs37_cut_run_base(G_MARK = true, G_WAIT = true, G_BEAT_TIME = true, G_CLAMP = true, G_OWN = true, G_UNMARK = true, G_STOP = false, G_LATE = true, G_FRESH = true, G_TELL = true, G_GOES = true).*
}
module mut_silent { // told_when_unsaved
  import srs37_cut_run_base(G_MARK = true, G_WAIT = true, G_BEAT_TIME = true, G_CLAMP = true, G_OWN = true, G_UNMARK = true, G_STOP = true, G_LATE = true, G_FRESH = true, G_TELL = false, G_GOES = true).*
}
module mut_line_stays { // line_goes
  import srs37_cut_run_base(G_MARK = true, G_WAIT = true, G_BEAT_TIME = true, G_CLAMP = true, G_OWN = true, G_UNMARK = true, G_STOP = true, G_LATE = true, G_FRESH = true, G_TELL = true, G_GOES = false).*
}
module mut_late_write { // stop_holds
  import srs37_cut_run_base(G_MARK = true, G_WAIT = true, G_BEAT_TIME = true, G_CLAMP = true, G_OWN = true, G_UNMARK = true, G_STOP = true, G_LATE = false, G_FRESH = true, G_TELL = true, G_GOES = true).*
}
module mut_old_line { // line_is_current
  import srs37_cut_run_base(G_MARK = true, G_WAIT = true, G_BEAT_TIME = true, G_CLAMP = true, G_OWN = true, G_UNMARK = true, G_STOP = true, G_LATE = true, G_FRESH = false, G_TELL = true, G_GOES = true).*
}
