// SRS-23: Project search. One glob / grep / read tree over the open file, its connected libraries
// and the agent's skills. The index is built in the background and refreshed after changes; a search
// answers from the index and says whether the answer is complete.
//
// Sub-systems (one state machine; any action can interleave with any other):
//   F  content: the open file (source 0) and two libraries (1, 2) change at any time, the file by the
//      user, by agent writes and by scripts, a library by its owner. A change of the file marks it dirty
//      (FR-2.4). Nothing tells the plugin of a change in a library (FR-2.8).
//      The file is read in two records: its assets and its screens, each with its own dirty flag.
//   I  index of the file: an update has two steps. updateStart reads the file; updateFinish writes what
//      was read into the index. Anything can happen in between, and a long read sees parts of the file
//      at two instants (updateMid). The finish clears the dirty flag only if nothing marked the file
//      dirty after the start (FR-2.5).
//   L  libraries: each turn checks them (FR-2.8). A check that works puts the library's content, as it
//      is then, into the index; one that fails or is too slow does not happen. A library not checked in
//      this turn makes the answer partial. A search that waits tries the check again, once per turn
//      (FR-2.11). The user connects and disconnects libraries without telling the plugin: it learns it
//      from a check or from the lists.
//   B  background: each turn reads the comments and the library lists again (FR-2.10). A comment of
//      another person tells nothing; an agent's comment starts the read again.
//   S  search: answers from the index. It is complete only when the assets and the screens are clean, every library the
//      plugin knows was checked in this turn, the background read is done and no library is left
//      unconnected (FR-2.2, FR-2.3, FR-2.8, FR-2.10). Otherwise it is partial, and it names each
//      reason in its own list (FR-2.6).
//   W  writes: a long write or script marks the file when it begins and when it ends, and changes it in
//      between. A read made while it runs does not leave the file clean (FR-2.4).
//   C  create: an agent creates an asset in the file. When the latest search of this turn found the file
//      out of date, the user is asked first: create, do not create, or create and do not ask again in
//      this chat (FR-2.12, D-8). Screens, comments, lists and a library that was only not checked do not ask.
//   K  skills: a search returns only the skills owned by the agent that asks (FR-3.1).
//
// The G_* vals are guards. All are true in the product model. Flipping one to false in a scratch
// copy is the non-vacuity mutant: the invariant named after "->" must then be violated. The w_* vals
// are witnesses: each must be violated in the unchanged model, so the state it names is reached.
// scripts/checkSrs23Mutants.js runs both (npm run test:formal:srs23:mutants).
//
// Abstractions: sources 0 (open file, always connected), 1 and 2 (libraries). The libraries connected
// at the start are chosen once per run (none, one or both). Items 1..3 per source and for the comments.
// Four skills, owned by agent k % 2, two agents. Skills are fixed. Notes, names, the layer tree,
// sizes, slices, caps, the read budget and the result limits are not modelled; the screens hold the same
// items as the assets, their read takes one instant, and that they are only read while somebody needs
// them is not modelled; nor is the 10 s label of late comments. A search is one atomic step over the whole
// project. A check reads and answers in one instant. The limits of 1 s and 10 s and the age of a check
// are not modelled, nor is the hash that says "same". A library that was never read, and a source
// still being indexed for the first time, are not told apart.
module srs23_project_search {
  val G_DIRTY_CHECK  = true // FR-2.3: a search with a dirty file is partial -> complete_is_fresh
  val G_UNSEARCHED   = true // FR-2.2: a search with an unconnected library is partial -> unsearched_flagged
  val G_SKILL_FILTER = true // FR-3.1: a search returns only the asking agent's skills -> skills_private
  val G_REASONS      = true // FR-2.6: out-of-date sources and unconnected libraries are listed apart -> reasons_exact
  val G_LATE_CHANGE  = true // FR-2.5: an update does not clear a flag set after it started -> clean_means_fresh
  val G_ASK          = true // FR-2.12: creating after the latest search found the file out of date needs the user's answer -> no_silent_create
  val G_RUNNING      = true // FR-2.4: a read made while a write runs does not leave the file clean -> clean_means_fresh
  val G_CHECK        = true // FR-2.8: a library not checked in this turn makes the answer partial -> unchecked_flagged
  val G_BACKGROUND   = true // FR-2.10: comments or lists still being read make the answer partial -> background_flagged
  val G_BG_NO_CARD   = true // FR-2.12: comments and lists never cause the card -> card_only_for_sources
  val G_RECHECK_ONCE = true // FR-2.11: waiting tries a library check again at most once per turn -> recheck_once
  val G_SCREENS      = true // FR-2.3: a search with screens out of date is partial -> complete_is_fresh
  val G_SCREENS_NO_CARD = true // FR-2.12: screens never cause the card (plan Q-3) -> card_only_for_sources

  pure val FILE = 0
  pure val BACKGROUND = 3 // comments and lists, in the card's set; only the mutant puts them there
  pure val SCREENS = 4    // the screens of the file, in an answer's list of what is out of date
  pure val LIBRARIES = Set(1, 2)
  pure val SOURCES = Set(0, 1, 2)
  pure val ITEMS = Set(1, 2, 3)
  pure val AGENTS = Set(0, 1)
  pure val SKILLS = Set(0, 1, 2, 3)
  pure val ANSWERS = Set("create", "decline", "always")
  pure val NEVER = -1

  pure def owner(k: int): int = k % 2

  var content: int -> Set[int]   // what each source holds now
  var indexed: int -> Set[int]   // what the index holds for each source
  var dirty: bool                // the file changed since the last update
  var building: bool             // an index update of the file is running
  var snapshot: Set[int]         // what the running update has read
  var touched: bool              // the file was marked dirty after the running update started
  var keptDirty: bool            // ghost: some update ended and left the file dirty
  var writing: bool              // a long write of the file is running
  var readWhileWriting: bool     // the running update read the file while a write ran
  var twoInstants: bool          // ghost: the running update saw the file change between its two reads
  var twoInstantsKept: bool      // ghost: such an update ended and left the file dirty
  var connected: Set[int]        // libraries connected to the file, as Penpot has it
  var known: Set[int]            // libraries the plugin knows are connected
  var turn: int
  var checkedTurn: int -> int    // the turn of the last check that worked, per library
  var atCheck: int -> Set[int]   // ghost: what each library held at that check
  var rechecked: bool            // the retry of this turn was used
  var retries: int               // ghost: retries made in this turn
  var screensIndexed: Set[int]   // what the index holds of the screens
  var screensDirty: bool         // the file changed since the last read of the screens
  var screensBuilding: bool      // a read of the screens is running
  var screensSnapshot: Set[int]  // what it has read
  var screensTouched: bool       // the screens were marked dirty after it started
  var screensWhileWriting: bool  // it read while a write ran
  var comments: Set[int]         // the comments of the file now
  var indexedComments: Set[int]  // what the index holds
  var atBgRead: Set[int]         // ghost: what the file held at the last read of the comments that worked
  var bg: str                    // the background read of this turn: "reading", "done" or "failed"
  var lastStatus: str            // "none", "complete" or "partial"
  var lastMatchesTruth: bool     // what the last search returned is what the sources held
  var lastOutdated: Set[int]     // sources the last answer names as out of date
  var lastUnchecked: Set[int]    // libraries it names as not checked in this turn
  var lastNotConnected: Set[int] // libraries it names as not connected
  var lastBg: bool               // it says comments or lists are still being read
  var trueOutdated: Set[int]     // ghosts: the same, as they were at search time
  var trueUnchecked: Set[int]
  var trueNotConnected: Set[int]
  var trueBg: bool
  var lastAgent: int
  var lastSkills: Set[int]       // skills the last search returned
  var turnDirty: Set[int]        // what the latest search of this turn found that asks before creating
  var noAsk: bool                // the user chose "do not ask again" in this chat
  var silentCreate: bool         // ghost: an asset was created without the question FR-2.12 requires
  var cardShown: bool            // ghost: the question was asked
  var declined: bool             // ghost: the user answered "do not create"
  var skippedCard: bool          // ghost: "do not ask again" let a creation through without a question

  action init = {
    nondet seen = oneOf(Set(Set(), Set(1), LIBRARIES))
    all {
      content' = SOURCES.mapBy(s => Set(1)),
      indexed' = SOURCES.mapBy(s => Set(1)),
      dirty' = false,
      building' = false,
      snapshot' = Set(),
      touched' = false,
      keptDirty' = false,
      writing' = false,
      readWhileWriting' = false,
      twoInstants' = false,
      twoInstantsKept' = false,
      connected' = seen,
      known' = seen,
      turn' = 0,
      checkedTurn' = LIBRARIES.mapBy(l => if (seen.contains(l)) 0 else NEVER),
      atCheck' = LIBRARIES.mapBy(l => Set(1)),
      rechecked' = false,
      retries' = 0,
      screensIndexed' = Set(1),
      screensDirty' = false,
      screensBuilding' = false,
      screensSnapshot' = Set(),
      screensTouched' = false,
      screensWhileWriting' = false,
      comments' = Set(1),
      indexedComments' = Set(1),
      atBgRead' = Set(1),
      bg' = "done",
      lastStatus' = "none",
      lastMatchesTruth' = true,
      lastOutdated' = Set(),
      lastUnchecked' = Set(),
      lastNotConnected' = Set(),
      lastBg' = false,
      trueOutdated' = Set(),
      trueUnchecked' = Set(),
      trueNotConnected' = Set(),
      trueBg' = false,
      lastAgent' = -1,
      lastSkills' = Set(),
      turnDirty' = Set(),
      noAsk' = false,
      silentCreate' = false,
      cardShown' = false,
      declined' = false,
      skippedCard' = false,
    }
  }

  // Helpers: the parts of the state an action does not change.
  action keepFileIndex = all {
    building' = building,
    snapshot' = snapshot,
    keptDirty' = keptDirty,
    readWhileWriting' = readWhileWriting,
    twoInstants' = twoInstants,
    twoInstantsKept' = twoInstantsKept,
  }
  action keepLibraries = all {
    known' = known,
    checkedTurn' = checkedTurn,
    atCheck' = atCheck,
  }
  action keepTurn = all {
    turn' = turn,
    rechecked' = rechecked,
    retries' = retries,
  }
  action keepBackground = all {
    indexedComments' = indexedComments,
    atBgRead' = atBgRead,
    bg' = bg,
  }
  action keepLast = all {
    lastStatus' = lastStatus,
    lastMatchesTruth' = lastMatchesTruth,
    lastOutdated' = lastOutdated,
    lastUnchecked' = lastUnchecked,
    lastNotConnected' = lastNotConnected,
    lastBg' = lastBg,
    trueOutdated' = trueOutdated,
    trueUnchecked' = trueUnchecked,
    trueNotConnected' = trueNotConnected,
    trueBg' = trueBg,
    lastAgent' = lastAgent,
    lastSkills' = lastSkills,
  }
  action keepCard = all {
    turnDirty' = turnDirty,
    noAsk' = noAsk,
    silentCreate' = silentCreate,
    cardShown' = cardShown,
    declined' = declined,
    skippedCard' = skippedCard,
  }
  // FR-2.4: every change of the file marks it dirty, also for an update that is already running.
  action markDirty = all {
    dirty' = true,
    touched' = true,
    screensDirty' = true,
    screensTouched' = true,
  }
  action keepScreenRead = all {
    screensIndexed' = screensIndexed,
    screensBuilding' = screensBuilding,
    screensSnapshot' = screensSnapshot,
    screensWhileWriting' = screensWhileWriting,
  }

  // F: changes to the file (the agent's writes, scripts, the user's edits).
  action changeFile(items: Set[int]): bool = all {
      keepScreenRead,
    content' = content.set(FILE, items),
    markDirty,
    indexed' = indexed,
    connected' = connected,
    writing' = writing,
    comments' = comments,
    keepFileIndex, keepLibraries, keepTurn, keepBackground, keepLast, keepCard,
  }
  action addToFile(i: int): bool = changeFile(content.get(FILE).union(Set(i)))
  action removeFromFile(i: int): bool = changeFile(content.get(FILE).exclude(Set(i)))

  // F: a library owner publishes a change. Only a check brings it into the index.
  action publishToLibrary(l: int, i: int): bool = all {
      keepScreenRead,
    content' = content.set(l, content.get(l).union(Set(i))),
    dirty' = dirty,
    touched' = touched,
    screensDirty' = screensDirty,
    screensTouched' = screensTouched,
    indexed' = indexed,
    connected' = connected,
    writing' = writing,
    comments' = comments,
    keepFileIndex, keepLibraries, keepTurn, keepBackground, keepLast, keepCard,
  }

  // I: an update of the file starts and reads it.
  action updateStart = all {
      keepScreenRead,
    not(building),
    building' = true,
    snapshot' = content.get(FILE),
    touched' = false,
    screensDirty' = screensDirty,
    screensTouched' = screensTouched,
    readWhileWriting' = writing,
    twoInstants' = false,
    keptDirty' = keptDirty,
    twoInstantsKept' = twoInstantsKept,
    dirty' = dirty,
    content' = content,
    indexed' = indexed,
    connected' = connected,
    writing' = writing,
    comments' = comments,
    keepLibraries, keepTurn, keepBackground, keepLast, keepCard,
  }

  // I: a long read comes to items 2 and 3 later, as the file is then.
  action updateMid = {
    val late = Set(2, 3)
    val reread = snapshot.exclude(late).union(content.get(FILE).intersect(late))
    all {
      keepScreenRead,
      building,
      snapshot' = reread,
      twoInstants' = (twoInstants or reread != snapshot),
      readWhileWriting' = (readWhileWriting or writing),
      building' = building,
      keptDirty' = keptDirty,
      twoInstantsKept' = twoInstantsKept,
      dirty' = dirty,
      touched' = touched,
      screensDirty' = screensDirty,
      screensTouched' = screensTouched,
      content' = content,
      indexed' = indexed,
      connected' = connected,
      writing' = writing,
      comments' = comments,
      keepLibraries, keepTurn, keepBackground, keepLast, keepCard,
    }
  }

  // I: the update ends. The index gets what was read, which may be old by now.
  action updateFinish = {
    val late = (G_LATE_CHANGE and touched) or (G_RUNNING and readWhileWriting)
    all {
      keepScreenRead,
      building,
      indexed' = indexed.set(FILE, snapshot),
      dirty' = late,
      building' = false,
      keptDirty' = (keptDirty or late),
      twoInstantsKept' = (twoInstantsKept or (twoInstants and late)),
      snapshot' = snapshot,
      touched' = touched,
      screensDirty' = screensDirty,
      screensTouched' = screensTouched,
      readWhileWriting' = readWhileWriting,
      twoInstants' = twoInstants,
      content' = content,
      connected' = connected,
      writing' = writing,
      comments' = comments,
      keepLibraries, keepTurn, keepBackground, keepLast, keepCard,
    }
  }

  // I: the screens are read on their own.
  action screensStart = all {
    not(screensBuilding),
    screensBuilding' = true,
    screensSnapshot' = content.get(FILE),
    screensTouched' = false,
    screensWhileWriting' = writing,
    screensIndexed' = screensIndexed,
    screensDirty' = screensDirty,
    dirty' = dirty,
    touched' = touched,
    content' = content,
    indexed' = indexed,
    connected' = connected,
    writing' = writing,
    comments' = comments,
    keepFileIndex, keepLibraries, keepTurn, keepBackground, keepLast, keepCard,
  }
  action screensFinish = {
    val late = (G_LATE_CHANGE and screensTouched) or (G_RUNNING and screensWhileWriting)
    all {
      screensBuilding,
      screensIndexed' = screensSnapshot,
      screensDirty' = late,
      screensBuilding' = false,
      screensSnapshot' = screensSnapshot,
      screensTouched' = screensTouched,
      screensWhileWriting' = screensWhileWriting,
      dirty' = dirty,
      touched' = touched,
      content' = content,
      indexed' = indexed,
      connected' = connected,
      writing' = writing,
      comments' = comments,
      keepFileIndex, keepLibraries, keepTurn, keepBackground, keepLast, keepCard,
    }
  }

  // W: a long write of the file. It is told when it begins and when it ends, not at each change.
  action writeMark(running: bool): bool = all {
      keepScreenRead,
    writing' = running,
    markDirty,
    content' = content,
    indexed' = indexed,
    connected' = connected,
    comments' = comments,
    keepFileIndex, keepLibraries, keepTurn, keepBackground, keepLast, keepCard,
  }
  action writeStart = all { not(writing), writeMark(true) }
  action writeEnd = all { writing, writeMark(false) }
  action writeChange(i: int): bool = all {
      keepScreenRead,
    writing,
    content' = content.set(FILE, content.get(FILE).union(Set(i))),
    dirty' = dirty,
    touched' = touched,
    screensDirty' = screensDirty,
    screensTouched' = screensTouched,
    indexed' = indexed,
    connected' = connected,
    writing' = writing,
    comments' = comments,
    keepFileIndex, keepLibraries, keepTurn, keepBackground, keepLast, keepCard,
  }

  // L: the user connects or disconnects a library in Penpot. Nothing tells the plugin.
  action setConnected(libs: Set[int]): bool = all {
      keepScreenRead,
    connected' = libs,
    content' = content,
    dirty' = dirty,
    touched' = touched,
    screensDirty' = screensDirty,
    screensTouched' = screensTouched,
    indexed' = indexed,
    writing' = writing,
    comments' = comments,
    keepFileIndex, keepLibraries, keepTurn, keepBackground, keepLast, keepCard,
  }
  action connectByUser(l: int): bool = all { not(connected.contains(l)), setConnected(connected.union(Set(l))) }
  action disconnectByUser(l: int): bool = all { connected.contains(l), setConnected(connected.exclude(Set(l))) }

  // L: the lists are read. A library that left is forgotten, with its check.
  action listsRead = all {
      keepScreenRead,
    known' = connected,
    checkedTurn' = LIBRARIES.mapBy(l => if (connected.contains(l)) checkedTurn.get(l) else NEVER),
    atCheck' = atCheck,
    content' = content,
    dirty' = dirty,
    touched' = touched,
    screensDirty' = screensDirty,
    screensTouched' = screensTouched,
    indexed' = indexed,
    connected' = connected,
    writing' = writing,
    comments' = comments,
    keepFileIndex, keepTurn, keepBackground, keepLast, keepCard,
  }

  // L: a check of a connected library works. A failed or late one is this action not happening.
  action checkOk(l: int): bool = all {
      keepScreenRead,
    connected.contains(l),
    indexed' = indexed.set(l, content.get(l)),
    atCheck' = atCheck.set(l, content.get(l)),
    checkedTurn' = checkedTurn.set(l, turn),
    known' = known.union(Set(l)),
    content' = content,
    dirty' = dirty,
    touched' = touched,
    screensDirty' = screensDirty,
    screensTouched' = screensTouched,
    connected' = connected,
    writing' = writing,
    comments' = comments,
    keepFileIndex, keepTurn, keepBackground, keepLast, keepCard,
  }

  // B: comments. One of another person tells nothing; an agent's starts the read again.
  action newComment(i: int, byAgent: bool): bool = all {
      keepScreenRead,
    comments' = comments.union(Set(i)),
    bg' = if (byAgent) "reading" else bg,
    indexedComments' = indexedComments,
    atBgRead' = atBgRead,
    content' = content,
    dirty' = dirty,
    touched' = touched,
    screensDirty' = screensDirty,
    screensTouched' = screensTouched,
    indexed' = indexed,
    connected' = connected,
    writing' = writing,
    keepFileIndex, keepLibraries, keepTurn, keepLast, keepCard,
  }
  action bgEnd(works: bool): bool = all {
      keepScreenRead,
    bg == "reading",
    bg' = if (works) "done" else "failed",
    indexedComments' = if (works) comments else indexedComments,
    atBgRead' = if (works) comments else atBgRead,
    comments' = comments,
    content' = content,
    dirty' = dirty,
    touched' = touched,
    screensDirty' = screensDirty,
    screensTouched' = screensTouched,
    indexed' = indexed,
    connected' = connected,
    writing' = writing,
    keepFileIndex, keepLibraries, keepTurn, keepLast, keepCard,
  }

  // S: the answer of a search by agent a, over an index that holds `idx` with these checks.
  action answer(a: int, idx: int -> Set[int], checks: int -> int, atc: int -> Set[int], seen: Set[int]): bool = {
    val assetsOld = if (dirty) Set(FILE) else Set()
    val screensOld = if (screensDirty) Set(SCREENS) else Set()
    val outdated = assetsOld.union(screensOld)
    val unchecked = seen.filter(l => checks.get(l) != turn)
    val notConnected = LIBRARIES.exclude(seen)
    val reading = bg != "done"
    val isPartial = or {
      G_DIRTY_CHECK and dirty,
      G_SCREENS and screensDirty,
      G_UNSEARCHED and notConnected != Set(),
      G_CHECK and unchecked != Set(),
      G_BACKGROUND and reading,
    }
    val fresh = and {
      idx.get(FILE) == content.get(FILE),
      screensIndexed == content.get(FILE),
      seen.forall(l => idx.get(l) == atc.get(l)),
      indexedComments == atBgRead,
    }
    // The card asks for the assets only: not for screens, a library that was only not checked, comments or lists.
    val forCard = if (G_SCREENS_NO_CARD) assetsOld else outdated
    val asks = if (G_BG_NO_CARD or not(reading)) forCard else forCard.union(Set(BACKGROUND))
    all {
      AGENTS.contains(a),
      lastStatus' = if (isPartial) "partial" else "complete",
      lastMatchesTruth' = fresh,
      // The mutant puts two reasons in one list, so a reader cannot tell them apart.
      lastOutdated' = if (G_REASONS) outdated else outdated.union(notConnected),
      lastNotConnected' = if (G_REASONS) notConnected else Set(),
      lastUnchecked' = unchecked,
      lastBg' = reading,
      trueOutdated' = outdated,
      trueNotConnected' = notConnected,
      trueUnchecked' = unchecked,
      trueBg' = reading,
      lastAgent' = a,
      lastSkills' = SKILLS.filter(k => not(G_SKILL_FILTER) or owner(k) == a),
      turnDirty' = asks,
      noAsk' = noAsk,
      silentCreate' = silentCreate,
      cardShown' = cardShown,
      declined' = declined,
      skippedCard' = skippedCard,
    }
  }

  action search(a: int): bool = all {
      keepScreenRead,
    answer(a, indexed, checkedTurn, atCheck, known),
    indexed' = indexed,
    checkedTurn' = checkedTurn,
    atCheck' = atCheck,
    known' = known,
    content' = content,
    dirty' = dirty,
    touched' = touched,
    screensDirty' = screensDirty,
    screensTouched' = screensTouched,
    connected' = connected,
    writing' = writing,
    comments' = comments,
    keepFileIndex, keepTurn, keepBackground,
  }

  // S: a search with waitForFresh tries the check of a library not checked in this turn again, once
  // (FR-2.11). The try may fail.
  action searchWait(a: int, l: int, works: bool): bool = {
    val tries = known.contains(l) and checkedTurn.get(l) != turn and (not(G_RECHECK_ONCE) or not(rechecked))
    val got = tries and works and connected.contains(l)
    val idx = if (got) indexed.set(l, content.get(l)) else indexed
    val checks = if (got) checkedTurn.set(l, turn) else checkedTurn
    val atc = if (got) atCheck.set(l, content.get(l)) else atCheck
    all {
      keepScreenRead,
      answer(a, idx, checks, atc, known),
      indexed' = idx,
      checkedTurn' = checks,
      atCheck' = atc,
      known' = known,
      rechecked' = (rechecked or tries),
      retries' = if (tries) retries + 1 else retries,
      turn' = turn,
      content' = content,
      dirty' = dirty,
      touched' = touched,
      screensDirty' = screensDirty,
      screensTouched' = screensTouched,
      connected' = connected,
      writing' = writing,
      comments' = comments,
      keepFileIndex, keepBackground,
    }
  }

  // C: a new turn has no search yet. Every library is unchecked, comments and lists are read again.
  action turnStart = all {
      keepScreenRead,
    turn' = turn + 1,
    rechecked' = false,
    retries' = 0,
    bg' = "reading",
    indexedComments' = indexedComments,
    atBgRead' = atBgRead,
    turnDirty' = Set(),
    noAsk' = noAsk,
    silentCreate' = silentCreate,
    cardShown' = cardShown,
    declined' = declined,
    skippedCard' = skippedCard,
    content' = content,
    dirty' = dirty,
    touched' = touched,
    screensDirty' = screensDirty,
    screensTouched' = screensTouched,
    indexed' = indexed,
    connected' = connected,
    writing' = writing,
    comments' = comments,
    keepFileIndex, keepLibraries, keepLast,
  }

  // C: a new chat asks again.
  action newChat = all {
      keepScreenRead,
    turnDirty' = Set(),
    noAsk' = false,
    silentCreate' = silentCreate,
    cardShown' = cardShown,
    declined' = declined,
    skippedCard' = skippedCard,
    content' = content,
    dirty' = dirty,
    touched' = touched,
    screensDirty' = screensDirty,
    screensTouched' = screensTouched,
    indexed' = indexed,
    connected' = connected,
    writing' = writing,
    comments' = comments,
    keepFileIndex, keepLibraries, keepTurn, keepBackground, keepLast,
  }

  // C: an agent asks to create item i in the file; `reply` is what the user says if asked.
  action create(i: int, reply: str): bool = {
    val indexing = turnDirty != Set()
    val needed = indexing and not(noAsk)
    val asked = G_ASK and needed
    val creates = not(asked and reply == "decline")
    all {
      keepScreenRead,
      cardShown' = (cardShown or asked),
      declined' = (declined or (asked and reply == "decline")),
      noAsk' = (noAsk or (asked and reply == "always")),
      silentCreate' = (silentCreate or (needed and not(asked) and creates)),
      skippedCard' = (skippedCard or (indexing and noAsk)),
      turnDirty' = turnDirty,
      content' = if (creates) content.set(FILE, content.get(FILE).union(Set(i))) else content,
      dirty' = if (creates) true else dirty,
      touched' = if (creates) true else touched,
      screensDirty' = if (creates) true else screensDirty,
      screensTouched' = if (creates) true else screensTouched,
      indexed' = indexed,
      connected' = connected,
      writing' = writing,
      comments' = comments,
      keepFileIndex, keepLibraries, keepTurn, keepBackground, keepLast,
    }
  }

  action step = {
    nondet i = oneOf(ITEMS)
    nondet l = oneOf(LIBRARIES)
    nondet a = oneOf(AGENTS)
    nondet works = oneOf(Set(true, false))
    nondet reply = oneOf(ANSWERS)
    any {
      addToFile(i), removeFromFile(i), publishToLibrary(l, i),
      updateStart, updateMid, updateFinish, screensStart, screensFinish,
      writeStart, writeChange(i), writeEnd,
      connectByUser(l), disconnectByUser(l), listsRead, checkOk(l), checkOk(l),
      newComment(i, works), bgEnd(works), bgEnd(true),
      search(a), search(a), searchWait(a, l, works),
      turnStart, newChat,
      create(i, reply),
    }
  }

  // The clean file, a library checked in this turn and comments read are exactly what the index holds.
  val clean_means_fresh = and {
    dirty or indexed.get(FILE) == content.get(FILE),
    screensDirty or screensIndexed == content.get(FILE),
    LIBRARIES.forall(l => checkedTurn.get(l) != turn or indexed.get(l) == atCheck.get(l)),
    bg != "done" or indexedComments == atBgRead,
  }

  // A complete answer matches the file at the time of the search, each library as it was at the check of
  // this turn and the comments as they were at the background read (FR-2.2, FR-2.3, FR-2.8, FR-2.10).
  val complete_is_fresh = lastStatus != "complete" or lastMatchesTruth

  // Any answer that left a connectable library out says so (FR-2.2).
  val unsearched_flagged = trueNotConnected == Set() or lastStatus == "partial"

  // A complete answer has every searched library checked in the turn of the search (FR-2.8).
  val unchecked_flagged = trueUnchecked == Set() or lastStatus == "partial"

  // Comments or lists still being read make the answer partial (FR-2.10).
  val background_flagged = not(trueBg) or lastStatus == "partial"

  // The comments and the lists never cause the card (FR-2.12).
  val card_only_for_sources = turnDirty.subseteq(Set(FILE))

  // At most one retry of a library check in a turn (FR-2.11).
  val recheck_once = retries <= 1

  // Nothing is created without the question when the latest search found the file out of date (FR-2.12).
  val no_silent_create = not(silentCreate)

  // A search returns only the asking agent's skills (FR-3.1).
  val skills_private = lastSkills.forall(k => owner(k) == lastAgent)

  // A partial answer names exactly the out-of-date sources, the unchecked libraries, the unconnected
  // libraries and the background read, each on its own, and an answer is partial exactly when one of
  // them has something (FR-2.2, FR-2.6).
  val reasons_exact = and {
    lastOutdated == trueOutdated,
    lastUnchecked == trueUnchecked,
    lastNotConnected == trueNotConnected,
    lastBg == trueBg,
    (lastStatus == "partial") == (lastOutdated.union(lastUnchecked).union(lastNotConnected) != Set() or lastBg),
  }

  // Witnesses: each says that a state is never reached, so each must be violated.
  val w_complete = lastStatus != "complete"
  val w_complete_with_library = not(lastStatus == "complete" and known == LIBRARIES)
  val w_dirty_only = not(lastOutdated != Set() and lastNotConnected == Set() and lastUnchecked == Set() and not(lastBg))
  val w_screens_only = not(lastOutdated == Set(SCREENS) and lastNotConnected == Set() and lastUnchecked == Set() and not(lastBg))
  val w_unconnected_only = not(lastOutdated == Set() and lastNotConnected != Set() and lastUnchecked == Set() and not(lastBg))
  val w_unchecked_only = not(lastOutdated == Set() and lastNotConnected == Set() and lastUnchecked != Set() and not(lastBg))
  val w_background_only = not(lastOutdated == Set() and lastNotConnected == Set() and lastUnchecked == Set() and lastBg)
  val w_published_after_check = not(lastStatus == "complete" and known.exists(l => indexed.get(l) != content.get(l)))
  val w_user_connected_unknown = not(lastStatus == "partial" and connected.exclude(known) != Set())
  val w_card_shown = not(cardShown)
  val w_declined = not(declined)
  val w_no_ask_skips_card = not(skippedCard)
  val w_both_reasons = not(lastOutdated != Set() and lastNotConnected != Set())
  val w_late_change = not(keptDirty)
  val w_read_while_writing = not(readWhileWriting and building)
  val w_two_instant_read_kept_dirty = not(twoInstantsKept)
  val w_retried = retries == 0

  val all_inv = and {
    clean_means_fresh,
    complete_is_fresh,
    unsearched_flagged,
    unchecked_flagged,
    background_flagged,
    card_only_for_sources,
    recheck_once,
    skills_private,
    reasons_exact,
    no_silent_create,
  }
}
