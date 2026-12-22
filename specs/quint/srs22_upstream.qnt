// SRS-22 FR-9: modularity against Penpot upgrades. Our code reaches Penpot only through ports;
// only engine adapters know Penpot; a Penpot release can break only the adapters that depend on
// what it changed; an upgrade edits only those adapters; the core is never edited for an upgrade.
// The pin moves only when every contract test passes, and no engine reads a design newer than itself.
//
// The G_* vals are guards. All are true in the product model. Flipping one to false in a scratch
// copy is the non-vacuity mutant: the matching invariant must then be violated.
//
// Abstractions:
// - Penpot is five parts (UPSTREAM): two public, versioned contracts (pluginApi, format), the
//   frontend-backend protocol (rpc), and two internals (store, renderInternals).
// - Our code is five modules (OURS) with the Penpot parts each one depends on (DEPS). With
//   G_PORTS the core depends on no Penpot part; without it the core also reaches into the store.
// - A release changes any set of Penpot parts, each change breaking or not (nondeterministic).
//   A contract test fails for a module that depends on a part that changed in a breaking way.
// - The active engine adapter is E1 (Penpot as a black box). E3 (Penpot internals built for Node)
//   exists but is not active, so its failures do not block an upgrade (FR-9.3).
// - File-format versions: release r has format FMT(r), never lower than the release before.
module srs22_upstream {
  val G_PORTS    = true // FR-9.1: the core depends only on ports, never on Penpot
  val G_GATES    = true // FR-9.6: the pin moves only when no active module's contract test fails
  val G_LOCAL    = true // FR-9.7: an upgrade fix edits only a module whose contract test failed
  val G_NEWER    = true // FR-9.8: the harness refuses a design folder newer than its engine
  val G_ROLLBACK = true // FR-9.9: rollback only when no folder is newer than the rollback target

  pure val UPSTREAM = Set("pluginApi", "format", "rpc", "store", "renderInternals")
  pure val OURS = Set("core", "designPort", "formatPort", "engineE1", "engineE3")
  pure val ACTIVE = Set("core", "designPort", "formatPort", "engineE1")
  pure val DEPS: str -> Set[str] = Map(
    "core" -> (if (G_PORTS) Set() else Set("store")),
    "designPort" -> Set("pluginApi"),
    "formatPort" -> Set("format"),
    "engineE1" -> Set("pluginApi", "format", "rpc"),
    "engineE3" -> Set("store", "renderInternals", "format"),
  )
  pure val MAXREL = 3
  pure val FMT = Map(1 -> 60, 2 -> 67, 3 -> 67)

  var published: int
  var pin: int
  var prevPin: int
  var candidate: int                 // 0 = none
  var breaking: Set[str]             // Penpot parts the candidate changed in a breaking way
  var failing: Set[str]              // our modules whose contract test fails on the candidate
  var folderFmt: int
  // ghosts
  var edited: Set[str]               // our modules edited for upgrades, ever
  var editedNotFailing: bool         // an upgrade edit touched a module whose test was not failing
  var promotedFailing: bool          // the pin moved while an active module's test failed
  var readNewer: bool
  var stranded: bool
  var lastEvent: str

  pure def failingFor(b: Set[str]): Set[str] = OURS.filter(m => DEPS.get(m).intersect(b) != Set())

  action init = all {
    published' = 1, pin' = 1, prevPin' = 1, candidate' = 0, breaking' = Set(), failing' = Set(),
    folderFmt' = FMT.get(1), edited' = Set(), editedNotFailing' = false, promotedFailing' = false,
    readNewer' = false, stranded' = false, lastEvent' = "init",
  }

  // Upstream publishes a release; the upgrade job takes it as the candidate and runs every
  // contract test on it (FR-9.5, FR-9.6). `b` is what the release broke.
  action release(b: Set[str]): bool = all {
    published < MAXREL,
    published' = published + 1, candidate' = published + 1,
    breaking' = b, failing' = failingFor(b),
    pin' = pin, prevPin' = prevPin, folderFmt' = folderFmt,
    edited' = edited, editedNotFailing' = editedNotFailing, promotedFailing' = promotedFailing,
    readNewer' = readNewer, stranded' = stranded, lastEvent' = "release",
  }

  // FR-9.7: a fix PR edits one module, which then passes its contract test again.
  action fix(m: str): bool = all {
    candidate != 0, failing != Set(),
    not(G_LOCAL) or failing.contains(m),
    edited' = edited.union(Set(m)),
    editedNotFailing' = (editedNotFailing or not(failing.contains(m))),
    failing' = failing.exclude(Set(m)),
    published' = published, pin' = pin, prevPin' = prevPin, candidate' = candidate,
    breaking' = breaking, folderFmt' = folderFmt, promotedFailing' = promotedFailing,
    readNewer' = readNewer, stranded' = stranded, lastEvent' = "fix",
  }

  // FR-9.6: promote the candidate to the pin.
  action promote = all {
    candidate != 0,
    not(G_GATES) or failing.intersect(ACTIVE) == Set(),
    pin' = candidate, prevPin' = pin, candidate' = 0, breaking' = Set(), failing' = Set(),
    promotedFailing' = (promotedFailing or failing.intersect(ACTIVE) != Set()),
    published' = published, folderFmt' = folderFmt, edited' = edited,
    editedNotFailing' = editedNotFailing, readNewer' = readNewer, stranded' = stranded,
    lastEvent' = "promote",
  }

  // FR-9.9: roll the pin back.
  action rollback = all {
    prevPin != pin,
    not(G_ROLLBACK) or folderFmt <= FMT.get(prevPin),
    pin' = prevPin, stranded' = (stranded or folderFmt > FMT.get(prevPin)),
    prevPin' = prevPin, candidate' = candidate, breaking' = breaking, failing' = failing,
    published' = published, folderFmt' = folderFmt, edited' = edited,
    editedNotFailing' = editedNotFailing, promotedFailing' = promotedFailing, readNewer' = readNewer,
    lastEvent' = "rollback",
  }

  // FR-9.8: the harness opens and saves the design folder; a save writes the engine's format.
  action openAndSave = {
    val eng = FMT.get(pin)
    val newer = folderFmt > eng
    all {
      if (G_NEWER and newer) all { folderFmt' = folderFmt, readNewer' = readNewer, lastEvent' = "refusedNewer" }
      else all {
        folderFmt' = if (newer) folderFmt else eng,
        readNewer' = (readNewer or newer), lastEvent' = "saved",
      },
      published' = published, pin' = pin, prevPin' = prevPin, candidate' = candidate,
      breaking' = breaking, failing' = failing, edited' = edited, editedNotFailing' = editedNotFailing,
      promotedFailing' = promotedFailing, stranded' = stranded,
    }
  }

  // Outside the harness: the user unpacks a file exported from their own Penpot, at any release.
  action userUnpack(r: int): bool = all {
    r <= published, folderFmt' = FMT.get(r),
    published' = published, pin' = pin, prevPin' = prevPin, candidate' = candidate,
    breaking' = breaking, failing' = failing, edited' = edited, editedNotFailing' = editedNotFailing,
    promotedFailing' = promotedFailing, readNewer' = readNewer, stranded' = stranded,
    lastEvent' = "userUnpack",
  }

  // Outside the harness: the user reverts the format migration commit in git.
  action revertMigration = all {
    folderFmt > FMT.get(prevPin), folderFmt' = FMT.get(prevPin),
    published' = published, pin' = pin, prevPin' = prevPin, candidate' = candidate,
    breaking' = breaking, failing' = failing, edited' = edited, editedNotFailing' = editedNotFailing,
    promotedFailing' = promotedFailing, readNewer' = readNewer, stranded' = stranded,
    lastEvent' = "revert",
  }

  action step = any {
    nondet b = UPSTREAM.powerset().oneOf()
    release(b),
    nondet m = OURS.oneOf()
    fix(m),
    promote, rollback, openAndSave, revertMigration,
    nondet r = 1.to(MAXREL).oneOf()
    userUnpack(r),
  }

  // ---- invariants
  val inv_coreUntouched = not(edited.contains("core"))   // FR-9.1, FR-9.7
  val inv_editsLocal = not(editedNotFailing)             // FR-9.7
  val inv_promotedChecked = not(promotedFailing)          // FR-9.6
  val inv_neverReadNewer = not(readNewer)                 // FR-9.8
  val inv_notStranded = not(stranded)                     // FR-9.9
  // FR-9.2: a test fails only for a module that depends on a part the release broke (structural)
  val inv_blastRadius = failing.forall(m => DEPS.get(m).intersect(breaking) != Set())

  val all_inv = and {
    inv_coreUntouched, inv_editsLocal, inv_promotedChecked, inv_neverReadNewer, inv_notStranded,
    inv_blastRadius,
  }

  // ---- witnesses: each must be violated (reachable)
  // An upgrade whose release broke only Penpot internals is promoted with no edit at all.
  val w_internalsFree = not(lastEvent == "promote" and edited == Set() and pin >= 2)
  val w_adapterFixed = not(edited.contains("engineE1"))
  val w_refusedNewer = lastEvent != "refusedNewer"
  val w_rolledBack = lastEvent != "rollback"
}
