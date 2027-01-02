// SRS-45: the plugin is closed at any moment, idle or during a write, and opened again. Penpot stops its timers, deletes its
// global names one by one and then runs its own last step. Code that waits for Penpot may still go on after that.
// Each G_ constant is one rule of the SRS. Switched off, it gives a mutant that must break the invariant beside it.
module srs45_base {
  const G_DELETE: bool  // FR-1.1 a locked name can be deleted
  const G_WRITE: bool   // FR-2.1 a locked name cannot be assigned
  const G_QUIET: bool   // FR-1.2 an answer that comes after the close is dropped
  const G_FRESH: bool   // FR-3.1 a script asks for Penpot again before it begins its block
  const G_MARK: bool    // FR-3.2 the mark goes only together with the block

  pure val NAMES = 1.to(4)      // Penpot deletes them in this order
  pure val LOCKED = Set(3, 4)   // such as Object and Promise; 1 is penpot

  var stage: str          // "open", "closing", "closed"
  var ended: bool         // Penpot's last step ran
  var there: Set[int]     // names that are not deleted
  var changed: Set[int]   // locked names that a script replaced
  var write: str          // "none", "waits", "begun", "waitsInside", "answers"
  var block: bool         // the undo block is open in Penpot
  var mark: bool
  var late: bool          // a block was begun after the close
  var red: bool           // an error of ours reached Penpot

  action init = all {
    stage' = "open", ended' = false, there' = NAMES, changed' = Set(), write' = "none", block' = false, mark' = false, late' = false, red' = false,
  }

  action same = all { changed' = changed, late' = late }
  val first = NAMES.filter(n => there.contains(n) and NAMES.forall(m => (m < n) implies not(there.contains(m))))

  // a script without the global object tries to replace a name
  action replaceName = {
    nondet n = LOCKED.oneOf()
    all {
      stage == "open", write == "begun", changed' = if (G_WRITE) changed else changed.union(Set(n)), stage' = stage, ended' = ended,
      there' = there, write' = write, block' = block, mark' = mark, late' = late, red' = red,
    }
  }

  action ask = all {
    stage == "open", write == "none", not(block), write' = "waits",
    stage' = stage, ended' = ended, there' = there, block' = block, mark' = mark, red' = red, same,
  }

  // the script goes on after a wait, also when the plugin is closed
  val gone = not(there.contains(1))
  action begin = all {
    write == "waits",
    if (gone and G_FRESH) all { write' = "answers", block' = block, mark' = mark, late' = late }
    else all { write' = "begun", block' = true, mark' = not(gone), late' = gone },
    stage' = stage, ended' = ended, there' = there, red' = red, changed' = changed,
  }
  action inside = all {
    write == "begun", write' = if (gone) "answers" else "waitsInside",
    stage' = stage, ended' = ended, there' = there, block' = block, mark' = mark, red' = red, same,
  }
  // its names may be gone: then it ends here, and the block stays open
  action finish = all {
    write == "waitsInside", write' = "answers",
    val whole = there.contains(1)
    all { block' = (not(whole) and block), mark' = if (whole or not(G_MARK)) false else mark },
    stage' = stage, ended' = ended, there' = there, red' = red, same,
  }
  action answer = all {
    write == "answers", write' = "none", red' = (red or (gone and not(G_QUIET))),
    stage' = stage, ended' = ended, there' = there, block' = block, mark' = mark, same,
  }

  action close = all {
    stage == "open", stage' = "closing", ended' = ended, there' = there, write' = write, block' = block, mark' = mark, red' = red, same,
  }
  // one name after the other, in one go: no code of ours runs in between
  action clean = all {
    stage == "closing",
    nondet n = first.oneOf()
    if (not(G_DELETE) and LOCKED.contains(n)) all { there' = there, stage' = "closed", ended' = false, red' = true }
    else all {
      there' = there.exclude(Set(n)), red' = red,
      if (there == Set(n)) all { stage' = "closed", ended' = true } else all { stage' = stage, ended' = ended },
    },
    write' = write, block' = block, mark' = mark, same,
  }
  // Penpot frees a left block after a while; the mark is too old by then
  action free = all {
    stage == "closed", block, write == "none", block' = false, mark' = false,
    stage' = stage, ended' = ended, there' = there, write' = write, red' = red, same,
  }
  action reopen = all {
    stage == "closed", write == "none", stage' = "open", ended' = false, there' = NAMES, changed' = Set(), late' = false,
    write' = write, block' = block, mark' = mark, red' = red,
  }

  action step = if (stage == "closing") clean else any { replaceName, ask, begin, inside, finish, answer, close, free, reopen }

  // --- what must hold
  val close_ends = stage == "closed" implies (ended and there == Set())                   // FR-1.1
  val no_late_error = not(red)                                                             // FR-1.1, FR-1.2
  val names_kept = changed == Set()                                                        // FR-2.1
  val nothing_begun_after = not(late)                                                      // FR-3.1
  val open_block_is_marked = (stage == "closed" and block and not(late)) implies mark      // FR-3.2

  val all_inv = and { close_ends, no_late_error, names_kept, nothing_begun_after, open_block_is_marked }

  // witnesses: each must be violated, which shows that the state is reached
  val w_idle = not(stage == "closed" and write == "none" and not(block))
  val w_waits = not(stage == "closed" and write == "waits")
  val w_inside = not(stage == "closed" and write == "waitsInside" and block)
  val w_left = not(stage == "closed" and write == "none" and block and mark)
  val w_again = not(stage == "open" and write == "none" and block and mark)   // opened again while the old block is open
}

module srs45_close {
  import srs45_base(G_DELETE = true, G_WRITE = true, G_QUIET = true, G_FRESH = true, G_MARK = true).*
}
module mut_delete { // close_ends
  import srs45_base(G_DELETE = false, G_WRITE = true, G_QUIET = true, G_FRESH = true, G_MARK = true).*
}
module mut_write { // names_kept
  import srs45_base(G_DELETE = true, G_WRITE = false, G_QUIET = true, G_FRESH = true, G_MARK = true).*
}
module mut_quiet { // no_late_error
  import srs45_base(G_DELETE = true, G_WRITE = true, G_QUIET = false, G_FRESH = true, G_MARK = true).*
}
module mut_fresh { // nothing_begun_after
  import srs45_base(G_DELETE = true, G_WRITE = true, G_QUIET = true, G_FRESH = false, G_MARK = true).*
}
module mut_mark { // open_block_is_marked
  import srs45_base(G_DELETE = true, G_WRITE = true, G_QUIET = true, G_FRESH = true, G_MARK = false).*
}
