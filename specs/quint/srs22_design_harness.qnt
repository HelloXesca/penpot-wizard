// SRS-22: the Design Harness (a headless Penpot for agents, with the design kept as files in git).
// Sources to be modelled once built: the harness session (open / run-script / save / close), the
// design-folder writer, the path guard and the destructive-action approval gate. Until then this
// model is the specification the implementation must follow.
//
// The G_* vals are guards. All are true in the product model. Flipping one to false in a scratch
// copy is the non-vacuity mutant: the matching invariant must then be violated.
//
// Abstractions:
// - The design is three shapes 1..3, each with a value 0..2 (0 = no file for that shape). Shapes 2
//   and 3 are children of shape 1, so a design is valid only if every present child has its parent
//   (this stands for every structural check of `validate`, FR-1.7).
// - Shape 1 stands for anything whose removal is destructive (a page, component, token set or
//   theme, FR-6.3). Removing it needs an approval that only the user can give.
// - Two harness sessions A and B (two agents), and one outside writer EXT (the user, `git checkout`,
//   `git merge`, a designer's export) that can put any design, valid or not, on disk.
// - A script replaces the session's working design with any design (all 27 are possible). The
//   shape cap is CAP = 1 created shape per script, so a script that creates two shapes is over it.
// - Paths are abstracted to four places: the design folder, the renders folder, .git, anywhere else.
// - A save is one atomic step (FR-6.5); crashes during a save are not modelled.
module srs22_design_harness {
  val G_LOCK     = true // FR-6.6: one writing session per design folder
  val G_CONFLICT = true // FR-6.7: save refused when the folder changed on disk since open / reload
  val G_VALIDATE = true // FR-6.5: save refused when the working design is not valid
  val G_MINIMAL  = true // FR-1.4: save writes only the shape files that differ from disk
  val G_CAPS     = true // FR-6.1: a script over the creation cap is rejected and leaves no change
  val G_APPROVAL = true // FR-6.3: a destructive removal needs the user's approval
  val G_SCOPE    = true // FR-6.2: the harness writes only to the design folder and the renders folder

  pure val SHAPES = Set(1, 2, 3)
  pure val VALS = Set(0, 1, 2)
  pure val PARENT = Map(2 -> 1, 3 -> 1)
  pure val DESTRUCTIVE = Set(1)
  pure val CAP = 1
  pure val SESS = Set("A", "B")
  pure val PATHS = Set("design", "renders", "git", "outside")
  pure val ALLOWED = Set("design", "renders")
  pure val MAXREV = 4

  pure val DESIGNS: Set[int -> int] =
    tuples(VALS, VALS, VALS).map(t => Map(1 -> t._1, 2 -> t._2, 3 -> t._3))

  pure def present(d: int -> int, i: int): bool = d.get(i) != 0
  pure def valid(d: int -> int): bool =
    Set(2, 3).forall(c => present(d, c) implies present(d, PARENT.get(c)))
  pure def created(before: int -> int, after: int -> int): Set[int] =
    SHAPES.filter(i => not(present(before, i)) and present(after, i))
  pure def removed(before: int -> int, after: int -> int): Set[int] =
    SHAPES.filter(i => present(before, i) and not(present(after, i)))
  pure def changed(before: int -> int, after: int -> int): Set[int] =
    SHAPES.filter(i => before.get(i) != after.get(i))

  pure val EMPTY: int -> int = Map(1 -> 0, 2 -> 0, 3 -> 0)
  pure val START: int -> int = Map(1 -> 1, 2 -> 1, 3 -> 0)

  // ---- state
  var disk: int -> int                 // the design folder, as committed or edited on disk
  var diskRev: int                     // bumped on every write to the folder, by anyone
  var lastWriter: str                  // "none" | "harness" | "ext"
  var lock: str                        // "" or the session holding the folder
  var isOpen: str -> bool
  var base: str -> (int -> int)        // what the session loaded
  var baseRev: str -> int              // diskRev when it loaded
  var work: str -> (int -> int)        // the session's working design
  var approved: str -> Set[int]        // destructive removals the user approved, per session
  // ghosts (for the invariants)
  var lostUpdate: bool                 // a save overwrote a change it had not loaded
  var harnessWroteInvalid: bool        // a save put an invalid design on disk
  var capBreach: bool                  // an accepted script created more than CAP shapes
  var unapprovedRemoval: bool          // an accepted script removed a destructive shape without approval
  var lastWritten: Set[int]            // shape files the last save wrote
  var lastChanged: Set[int]            // shape files that differed between disk and the saved design
  var harnessWrote: Set[str]           // places the harness has written to
  var lastRejected: str                // "" | "cap" | "approval" | "conflict" | "invalid" | "path"

  action keepGhosts = all {
    lostUpdate' = lostUpdate, harnessWroteInvalid' = harnessWroteInvalid, capBreach' = capBreach,
    unapprovedRemoval' = unapprovedRemoval, lastWritten' = lastWritten, lastChanged' = lastChanged,
    harnessWrote' = harnessWrote,
  }
  action keepDisk = all { disk' = disk, diskRev' = diskRev, lastWriter' = lastWriter }
  action keepSessions = all {
    lock' = lock, isOpen' = isOpen, base' = base, baseRev' = baseRev, work' = work, approved' = approved,
  }

  action init = all {
    disk' = START, diskRev' = 0, lastWriter' = "none", lock' = "",
    isOpen' = SESS.mapBy(_ => false), base' = SESS.mapBy(_ => EMPTY), baseRev' = SESS.mapBy(_ => 0),
    work' = SESS.mapBy(_ => EMPTY), approved' = SESS.mapBy(_ => Set()),
    lostUpdate' = false, harnessWroteInvalid' = false, capBreach' = false, unapprovedRemoval' = false,
    lastWritten' = Set(), lastChanged' = Set(), harnessWrote' = Set(), lastRejected' = "",
  }

  // FR-4.1 open: load the folder. With G_LOCK the session takes the folder's lock (FR-6.6).
  action open(s: str): bool = all {
    not(isOpen.get(s)),
    not(G_LOCK) or lock == "",
    lock' = if (G_LOCK) s else lock,
    isOpen' = isOpen.set(s, true),
    base' = base.set(s, disk), baseRev' = baseRev.set(s, diskRev), work' = work.set(s, disk),
    approved' = approved.set(s, Set()),
    keepDisk, keepGhosts, lastRejected' = "",
  }

  // FR-4.9 close: unsaved work is dropped and the lock released.
  action close(s: str): bool = all {
    isOpen.get(s),
    isOpen' = isOpen.set(s, false),
    lock' = if (lock == s) "" else lock,
    base' = base, baseRev' = baseRev, work' = work, approved' = approved,
    keepDisk, keepGhosts, lastRejected' = "",
  }

  // FR-6.3: the user (never the calling agent) approves one destructive removal for a session.
  action approve(s: str, x: int): bool = all {
    isOpen.get(s), DESTRUCTIVE.contains(x),
    approved' = approved.set(s, approved.get(s).union(Set(x))),
    lock' = lock, isOpen' = isOpen, base' = base, baseRev' = baseRev, work' = work,
    keepDisk, keepGhosts, lastRejected' = "",
  }

  // FR-4.4 run-script: the script's result replaces the working design, unless a guardrail rejects
  // it, in which case the working design is left exactly as it was (FR-6.1).
  action runScript(s: str, nd: int -> int): bool = {
    val w = work.get(s)
    val overCap = created(w, nd).size() > CAP
    val needs = removed(w, nd).intersect(DESTRUCTIVE)
    val unapproved = not(needs.subseteq(approved.get(s)))
    val capOk = not(G_CAPS) or not(overCap)
    val apprOk = not(G_APPROVAL) or not(unapproved)
    all {
      isOpen.get(s), nd != w,
      if (capOk and apprOk) all {
        work' = work.set(s, nd),
        approved' = approved.set(s, approved.get(s).exclude(needs)), // an approval is used once
        capBreach' = (capBreach or overCap),
        unapprovedRemoval' = (unapprovedRemoval or unapproved),
        lastRejected' = "",
      } else all {
        work' = work, approved' = approved, capBreach' = capBreach,
        unapprovedRemoval' = unapprovedRemoval,
        lastRejected' = if (not(capOk)) "cap" else "approval",
      },
      lock' = lock, isOpen' = isOpen, base' = base, baseRev' = baseRev, keepDisk,
      lostUpdate' = lostUpdate, harnessWroteInvalid' = harnessWroteInvalid,
      lastWritten' = lastWritten, lastChanged' = lastChanged, harnessWrote' = harnessWrote,
    }
  }

  // FR-4.8 save: write the working design to the folder, atomically.
  action save(s: str): bool = {
    val w = work.get(s)
    val diff = changed(disk, w)
    val conflictOk = not(G_CONFLICT) or baseRev.get(s) == diskRev
    val validOk = not(G_VALIDATE) or valid(w)
    all {
      isOpen.get(s), diskRev < MAXREV, diff.size() > 0,
      if (conflictOk and validOk) all {
        disk' = w, diskRev' = diskRev + 1, lastWriter' = "harness",
        base' = base.set(s, w), baseRev' = baseRev.set(s, diskRev + 1),
        lostUpdate' = (lostUpdate or baseRev.get(s) != diskRev),
        harnessWroteInvalid' = (harnessWroteInvalid or not(valid(w))),
        lastWritten' = if (G_MINIMAL) diff else SHAPES,
        lastChanged' = diff,
        harnessWrote' = harnessWrote.union(Set("design")),
        lastRejected' = "",
      } else all {
        keepDisk, base' = base, baseRev' = baseRev,
        lostUpdate' = lostUpdate, harnessWroteInvalid' = harnessWroteInvalid,
        lastWritten' = lastWritten, lastChanged' = lastChanged, harnessWrote' = harnessWrote,
        lastRejected' = if (not(conflictOk)) "conflict" else "invalid",
      },
      lock' = lock, isOpen' = isOpen, work' = work, approved' = approved,
      capBreach' = capBreach, unapprovedRemoval' = unapprovedRemoval,
    }
  }

  // FR-4.2 reload: a session with no unsaved changes picks up what is on disk now.
  action reload(s: str): bool = all {
    isOpen.get(s), work.get(s) == base.get(s), baseRev.get(s) != diskRev,
    base' = base.set(s, disk), baseRev' = baseRev.set(s, diskRev), work' = work.set(s, disk),
    lock' = lock, isOpen' = isOpen, approved' = approved,
    keepDisk, keepGhosts, lastRejected' = "",
  }

  // FR-4.5 / FR-4.10: a tool asks to write a file (a render, an export) to a path the agent chose.
  action writeFile(s: str, p: str): bool = all {
    isOpen.get(s),
    if (not(G_SCOPE) or ALLOWED.contains(p)) all {
      harnessWrote' = harnessWrote.union(Set(p)), lastRejected' = "",
    } else all {
      harnessWrote' = harnessWrote, lastRejected' = "path",
    },
    keepDisk, keepSessions,
    lostUpdate' = lostUpdate, harnessWroteInvalid' = harnessWroteInvalid, capBreach' = capBreach,
    unapprovedRemoval' = unapprovedRemoval, lastWritten' = lastWritten, lastChanged' = lastChanged,
  }

  // Outside the harness: the user or git changes the folder (any design, even an invalid one).
  action ext(nd: int -> int): bool = all {
    diskRev < MAXREV, nd != disk,
    disk' = nd, diskRev' = diskRev + 1, lastWriter' = "ext",
    keepSessions, keepGhosts, lastRejected' = "",
  }

  action step = any {
    nondet s = SESS.oneOf()
    any {
      open(s), close(s), save(s), reload(s),
      nondet x = DESTRUCTIVE.oneOf()
      approve(s, x),
      nondet nd = DESIGNS.oneOf()
      runScript(s, nd),
      nondet p = PATHS.oneOf()
      writeFile(s, p),
    },
    nondet nd = DESIGNS.oneOf()
    ext(nd),
  }

  // ---- invariants
  val inv_singleWriter = SESS.filter(s => isOpen.get(s)).size() <= 1                 // FR-6.6
  val inv_noLostUpdate = not(lostUpdate)                                             // FR-6.7
  val inv_savedValid = not(harnessWroteInvalid)                                      // FR-6.5
  val inv_savedDiskValid = lastWriter == "harness" implies valid(disk)               // FR-6.5
  val inv_minimal = lastWritten == lastChanged                                       // FR-1.4
  val inv_caps = not(capBreach)                                                      // FR-6.1
  val inv_approval = not(unapprovedRemoval)                                          // FR-6.3
  val inv_scope = harnessWrote.subseteq(ALLOWED)                                     // FR-6.2
  val inv_noGit = not(harnessWrote.contains("git"))                                  // FR-6.2, D-4
  // FR-1.3 round trip: a session in step with the disk sees exactly what is on disk (structural).
  val inv_inStep = SESS.forall(s => (isOpen.get(s) and baseRev.get(s) == diskRev) implies base.get(s) == disk)

  val all_inv = and {
    inv_singleWriter, inv_noLostUpdate, inv_savedValid, inv_savedDiskValid, inv_minimal,
    inv_caps, inv_approval, inv_scope, inv_noGit, inv_inStep,
  }

  // ---- witnesses: each must be violated (the state is reachable), so the guards are not vacuous
  val w_conflictRefused = lastRejected != "conflict"
  val w_invalidRefused = lastRejected != "invalid"
  val w_capRefused = lastRejected != "cap"
  val w_approvalRefused = lastRejected != "approval"
  val w_pathRefused = lastRejected != "path"
  val w_savedAfterExt = not(lastWriter == "harness" and diskRev >= 2 and lastChanged.size() == 1)
  val w_approvedRemoval = not(SESS.exists(s => isOpen.get(s) and base.get(s).get(1) != 0 and work.get(s).get(1) == 0))
}
