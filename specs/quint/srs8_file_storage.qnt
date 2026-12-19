// SRS-8 v0.6: the file storage protocol for file skills (FR-5.1, FR-5.2, FR-5.4, FR-5.6, FR-7.1).
//
// Covers what srs8_skills.qnt leaves abstract: one key per skill in the open file's shared plugin
// data; this user's reads (with the 3 s fallback to the last read); saves and deletes that write only
// if the key still holds the value the user read (`expected`), and count only if they read back;
// approval at the version saved or reviewed; collaborators' writes at any time; files that refuse
// writes (no edit rights); and opening another file.
//
// Guards are `val G_x = true`. Each guard's non-vacuity mutant sets it to false in a scratch copy;
// the matching invariant must then be violated (SRS-8 §10.5).
//
// Simplifications: a value is a version number (0 = '' = missing); content and its hash are the
// version, so "computed hash" is the version read (FR-5.3 is in srs8_skills.qnt). Messages between
// panel and plugin are atomic; the plugin's compare-and-write is atomic (one JS turn). `filechange`
// is delivered before the next panel action. Backend rollback (contentrollback) is a collaborator
// write of the old value. Not modelled: duplicating a file (FR-5.8), where approvals per file id
// make each user review the copy again.
module srs8_file_storage {
  pure val FILES = Set(1, 2)
  pure val KEYS = Set(1, 2)
  pure val NONE = 0

  // Guards (each must be needed)
  val G_EXPECTED = true   // FR-5.2: the plugin writes only if the key holds the value the user read
  val G_READBACK = true   // FR-5.6: a save counts (and is approved) only if it reads back
  val G_APPROVAL = true   // FR-5.4: a turn uses a file skill only at the version this user approved
  val G_RESET = true      // FR-5.2: opening another file drops the last read

  var openFile: int
  var stored: (int, int) -> int              // (file, key) -> version; 0 = '' (missing)
  var nextVer: int
  var canEdit: bool                          // this user's edit rights on the open file
  var readFile: int                          // the file of the last good read (0 = none this session)
  var readVals: int -> int                   // key -> version, as last read
  var approvals: (int, int) -> int           // (file id, key) -> version this user approved
  var turnUses: Set[(int, int, int)]         // (file, key, version) used by the current turn
  // ghosts
  var existed: Set[(int, int, int)]          // every (file, key, version) the file ever held
  var shown: Set[(int, int, int)]            // versions this user read, reviewed or wrote
  var lost: Set[(int, int)]                  // (overwritten, expected): a user save replaced another version
  var turnOk: bool                           // at send: every use was approved for its file and shown
  var refused: Set[str]                      // "conflict" / "readback": user writes that were refused

  action unchangedGhosts = all { existed' = existed, shown' = shown, lost' = lost, turnOk' = turnOk, refused' = refused }

  action init = all {
    openFile' = 1,
    stored' = tuples(FILES, KEYS).mapBy(_ => NONE),
    nextVer' = 1,
    canEdit' = true,
    readFile' = NONE,
    readVals' = KEYS.mapBy(_ => NONE),
    approvals' = tuples(FILES, KEYS).mapBy(_ => NONE),
    turnUses' = Set(),
    existed' = Set(),
    shown' = Set(),
    lost' = Set(),
    turnOk' = true,
    refused' = Set(),
  }

  // FR-5.2: a good read of the open file (GET_FILE_SKILLS).
  action read = all {
    readFile' = openFile,
    readVals' = KEYS.mapBy(k => stored.get((openFile, k))),
    shown' = shown.union(KEYS.filter(k => stored.get((openFile, k)) != NONE).map(k => (openFile, k, stored.get((openFile, k))))),
    existed' = existed, lost' = lost, turnOk' = turnOk, refused' = refused,
    openFile' = openFile, stored' = stored, nextVer' = nextVer, canEdit' = canEdit,
    approvals' = approvals, turnUses' = turnUses,
  }

  // FR-5.5, R-7: a collaborator (or a rollback) writes or deletes any key of any file.
  action collaborator(f, k, del) = {
    val v = if (del) NONE else nextVer
    all {
      stored' = stored.set((f, k), v),
      nextVer' = nextVer + 1,
      existed' = if (v != NONE) existed.union(Set((f, k, v))) else existed,
      shown' = shown, lost' = lost, turnOk' = turnOk, refused' = refused,
      openFile' = openFile, canEdit' = canEdit, readFile' = readFile, readVals' = readVals,
      approvals' = approvals, turnUses' = turnUses,
    }
  }

  // FR-5.1, FR-5.2, FR-5.6, FR-5.4: this user saves a new version of key k (add: expected 0; edit:
  // expected the version read when the editor opened), or deletes it (newVer 0). The panel only
  // writes to the file it read; the plugin compares and writes; the panel reads back.
  action userWrite(k, del) = {
    val expected = readVals.get(k)
    val current = stored.get((openFile, k))
    val v = if (del) NONE else nextVer
    val compareOk = not(G_EXPECTED) or current == expected
    val applied = compareOk and canEdit                 // a refused commit leaves the value as it was
    val after = if (applied) v else current
    val counts = applied or not(G_READBACK)            // the read-back check
    all {
      readFile == openFile,                            // the panel read this file first
      stored' = stored.set((openFile, k), after),
      nextVer' = nextVer + 1,
      approvals' = if (counts and v != NONE) approvals.set((openFile, k), v) else approvals,
      existed' = if (applied and v != NONE) existed.union(Set((openFile, k, v))) else existed,
      shown' = if (v != NONE) shown.union(Set((openFile, k, v))) else shown,
      lost' = if (applied and current != expected) lost.union(Set((current, expected))) else lost,
      readVals' = if (applied) readVals.set(k, v) else readVals,
      turnOk' = turnOk,
      refused' = refused.union(if (not(compareOk)) Set("conflict") else if (not(canEdit)) Set("readback") else Set()),
      openFile' = openFile, canEdit' = canEdit, readFile' = readFile, turnUses' = turnUses,
    }
  }

  // FR-5.4: this user approves the version shown on the review screen (from the last read).
  action approve(k) = all {
    readFile != NONE,
    readVals.get(k) != NONE,
    approvals' = approvals.set((readFile, k), readVals.get(k)),
    openFile' = openFile, stored' = stored, nextVer' = nextVer, canEdit' = canEdit,
    readFile' = readFile, readVals' = readVals, turnUses' = turnUses, unchangedGhosts,
  }

  // FR-7.1: the user sends a message. The read succeeds, or times out and the turn uses the last
  // read of this session (none if there is none). Approvals are this user's for the read's file.
  action send(timeout) = {
    val rf = if (timeout) readFile else openFile
    val rv = if (timeout) readVals else KEYS.mapBy(k => stored.get((openFile, k)))
    val uses = if (rf == NONE) Set() else
      KEYS.filter(k => rv.get(k) != NONE and (not(G_APPROVAL) or approvals.get((rf, k)) == rv.get(k)))
          .map(k => (rf, k, rv.get(k)))
    val newShown = if (timeout or rf == NONE) shown else shown.union(KEYS.filter(k => rv.get(k) != NONE).map(k => (rf, k, rv.get(k))))
    all {
      turnUses' = uses,
      turnOk' = uses.forall(u => approvals.get((u._1, u._2)) == u._3 and newShown.contains(u)),
      readFile' = rf,
      readVals' = rv,
      shown' = newShown,
      existed' = existed, lost' = lost, refused' = refused,
      openFile' = openFile, stored' = stored, nextVer' = nextVer, canEdit' = canEdit, approvals' = approvals,
    }
  }

  // FR-5.2: another file opens (`filechange`); the panel drops the last read.
  action switchFile(f) = all {
    f != openFile,
    openFile' = f,
    readFile' = if (G_RESET) NONE else readFile,
    readVals' = if (G_RESET) KEYS.mapBy(_ => NONE) else readVals,
    turnUses' = Set(),
    stored' = stored, nextVer' = nextVer, canEdit' = canEdit, approvals' = approvals, unchangedGhosts,
  }

  action setCanEdit(b) = all {
    canEdit' = b,
    openFile' = openFile, stored' = stored, nextVer' = nextVer, readFile' = readFile,
    readVals' = readVals, approvals' = approvals, turnUses' = turnUses, unchangedGhosts,
  }

  action step = any {
    read,
    nondet f = FILES.oneOf()
    nondet k = KEYS.oneOf()
    nondet del = Set(true, false).oneOf()
    nondet b = Set(true, false).oneOf()
    any {
      collaborator(f, k, del),
      userWrite(k, del),
      approve(k),
      send(b),
      switchFile(f),
      setCanEdit(b),
    },
  }

  // ---- Invariants ----

  // FR-5.2, R-7: a save or delete by this user never replaces a version other than the one they read.
  val inv_noLostUpdate = lost.forall(p => p._1 == p._2)
  // FR-5.6: every approval is for a version the file really held (a refused write approves nothing).
  val inv_approvedExisted = tuples(FILES, KEYS).forall(fk =>
    approvals.get(fk) == NONE or existed.contains((fk._1, fk._2, approvals.get(fk))))
  // FR-5.4, FR-7.1, FR-7.2: at send, a turn uses only versions this user approved for that file, and
  // has read or written (approvals given during the turn apply from the next message).
  val inv_turnApproved = turnOk
  // FR-5.2, FR-7.1: a turn never uses another file's skills (also on the fallback).
  val inv_turnSameFile = turnUses.forall(u => u._1 == openFile)

  // FR-5.2: the last read is of the open file, or there is none. (Found while writing the model: a
  // `G_SAMEFILE` guard keying approvals by the read's file instead of the open file was not needed,
  // because of this.)
  val inv_readIsOpenFile = readFile == NONE or readFile == openFile

  val all_inv = inv_noLostUpdate and inv_approvedExisted and inv_turnApproved and inv_turnSameFile and inv_readIsOpenFile

  // ---- Witnesses (each must be violated, so the state is reachable) ----
  // The fallback serves a version older than the file now holds.
  val w_fallbackStale = not(turnUses.exists(u => stored.get((u._1, u._2)) != u._3))
  // A save was refused because a collaborator changed the skill first.
  val w_conflictRefused = not(refused.contains("conflict"))
  // A save to a file this user cannot edit did not read back.
  val w_readbackRefused = not(refused.contains("readback"))
  // A turn uses an approved file skill.
  val w_used = turnUses == Set()
}
