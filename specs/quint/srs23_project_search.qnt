// SRS-23: Project search. One glob / grep / read tree over the open file, its connected libraries
// and the agent's skills. The index is built in the background and refreshed after changes; a search
// answers from the index and says whether the answer is complete.
//
// Sub-systems (one state machine; any action can interleave with any other):
//   F  content: the open file (source 0) and two libraries (1, 2) change at any time, by the user,
//      by agent writes and by scripts. Every change marks its source dirty (FR-2.4).
//   I  index: an update has two steps. updateStart reads a connected source; updateFinish writes what
//      was read into the index. Anything can happen in between. The finish clears the dirty flag only
//      if nothing marked the source dirty after the start (FR-2.5).
//      Connecting a library makes its index stale until it is updated (FR-2.4).
//   S  search: answers from the index. It is complete only when every searched source is clean and
//      no source is left unsearched (FR-2.2, FR-2.3). Otherwise it is partial, and it names the
//      out-of-date sources, the unconnected libraries and the connected libraries the plugin does not
//      read in separate lists (FR-2.2, FR-2.6).
//   W  writes: a long write or script marks the file when it begins and when it ends, and changes it in
//      between. A read made while it runs does not leave the file clean (FR-2.4).
//   C  create: an agent creates an asset in the file. When the latest search of this turn that reached a
//      source found it out of date, the user is asked first: create, do not create, or create and do
//      not ask again in this chat (FR-2.12, D-8). Only a later clean search of that source takes it away.
//   K  skills: a search returns only the skills owned by the agent that asks (FR-3.1).
//
// The G_* vals are guards. All are true in the product model. Flipping one to false in a scratch
// copy is the non-vacuity mutant: the invariant named after "->" must then be violated. The w_* vals
// are witnesses: each must be violated in the unchanged model, so the state it names is reached.
// scripts/checkSrs23Mutants.js runs both (npm run test:formal:srs23:mutants).
//
// Abstractions: sources 0 (open file, always connected), 1 and 2 (libraries, connectable and
// disconnectable). Chosen once per run: the set `readable` of sources the plugin reads, the file alone
// (what is built now: with a connected library no answer is complete) or all three (step 4); and the
// libraries connected at the start (none, one or both). Items 1..3 per source. Four skills, owned by agent k % 2, two agents. Skills are
// fixed (they are not written in this model). Notes, names, layer tree, sizes, the read budget and
// the result limits are not modelled. A search is one atomic step: the index is read at one instant.
// An update reads its whole source at one instant (its start) and writes it at another (its finish).
// A source that is still being indexed for the first time is not told apart from one that is out of
// date: both are dirty. The time a source takes to become clean (FR-2.5) is not modelled, nor is
// waiting for it (FR-2.11). A library being connected but not read is not a dirty source.
module srs23_project_search {
  val G_DIRTY_CHECK  = true // FR-2.3: a search with a dirty connected source is partial -> complete_is_fresh
  val G_UNSEARCHED   = true // FR-2.2: a search with an unconnected library is partial -> unsearched_flagged
  val G_SKILL_FILTER = true // FR-3.1: a search returns only the asking agent's skills -> skills_private
  val G_REASONS      = true // FR-2.6: out-of-date sources and unconnected libraries are listed apart -> reasons_exact
  val G_LATE_CHANGE  = true // FR-2.5: an update does not clear a flag set after it started -> clean_means_fresh
  val G_UNREAD       = true // FR-2.2 (P-1): a search with a connected library that is not read is partial -> unread_flagged
  val G_ASK          = true // FR-2.12: creating after the latest search of a source found it out of date needs the user's answer -> no_silent_create
  val G_RUNNING      = true // FR-2.4: a read made while a write runs does not leave the file clean -> clean_means_fresh

  pure val FILE = 0
  pure val SOURCES = Set(0, 1, 2)
  pure val LIBRARIES = Set(1, 2)
  pure val ITEMS = Set(1, 2, 3)
  pure val AGENTS = Set(0, 1)
  pure val SKILLS = Set(0, 1, 2, 3)
  pure val ANSWERS = Set("create", "decline", "always")

  pure def owner(k: int): int = k % 2

  var content: int -> Set[int]   // what each source holds now
  var indexed: int -> Set[int]   // what the index holds for each source
  var dirty: int -> bool         // content changed since the last update
  var building: int -> bool      // an index update of this source is running
  var snapshot: int -> Set[int]  // what the running update read at its start
  var touched: int -> bool       // the source was marked dirty after the running update started
  var keptDirty: bool            // ghost: some update ended and left its source dirty
  var connected: Set[int]        // sources the open file can see
  var lastStatus: str            // "none", "complete" or "partial"
  var lastFound: Set[int]        // items the last search returned (from the index)
  var lastMatchesTruth: bool     // lastFound equals the content of the searched sources at search time
  var lastUnsearched: bool       // the last search left a connectable source out
  var lastOutdated: Set[int]     // sources the last answer names as out of date
  var lastNotConnected: Set[int] // libraries the last answer names as not connected
  var trueOutdated: Set[int]     // ghost: connected sources that were dirty at search time
  var trueNotConnected: Set[int] // ghost: libraries that were not connected at search time
  var lastAgent: int
  var lastSkills: Set[int]       // skills the last search returned
  var readable: Set[int]         // the sources the plugin reads; fixed for a run
  var lastUnread: Set[int]       // connected libraries the last answer names as not searched
  var trueUnread: Set[int]       // ghost: connected libraries that were not read at search time
  var turnDirty: Set[int]        // sources that the latest search of this turn to reach them found out of date
  var writing: bool              // a long write of the file is running
  var readWhileWriting: bool     // the running update of the file read it while a write ran
  var noAsk: bool                // the user chose "do not ask again" in this chat
  var silentCreate: bool         // ghost: an asset was created without the question FR-2.12 requires
  var cardShown: bool            // ghost: the question was asked
  var declined: bool             // ghost: the user answered "do not create"
  var skippedCard: bool          // ghost: "do not ask again" let a creation through without a question

  pure def union_of(m: int -> Set[int], srcs: Set[int]): Set[int] =
    srcs.fold(Set(), (acc, s) => acc.union(m.get(s)))

  action init = {
   nondet read = oneOf(Set(Set(0), SOURCES))
   nondet seen = oneOf(Set(Set(0), Set(0, 1), SOURCES))
   all {
    readable' = read,
    writing' = false,
    readWhileWriting' = false,
    lastUnread' = Set(),
    trueUnread' = Set(),
    turnDirty' = Set(),
    noAsk' = false,
    silentCreate' = false,
    cardShown' = false,
    declined' = false,
    skippedCard' = false,
    content' = SOURCES.mapBy(s => Set(1)),
    indexed' = SOURCES.mapBy(s => Set(1)),
    dirty' = SOURCES.mapBy(s => false),
    building' = SOURCES.mapBy(s => false),
    snapshot' = SOURCES.mapBy(s => Set()),
    touched' = SOURCES.mapBy(s => false),
    keptDirty' = false,
    connected' = seen,
    lastStatus' = "none",
    lastFound' = Set(),
    lastMatchesTruth' = true,
    lastUnsearched' = false,
    lastOutdated' = Set(),
    lastNotConnected' = Set(),
    trueOutdated' = Set(),
    trueNotConnected' = Set(),
    lastAgent' = -1,
    lastSkills' = Set(),
   }
  }

  // Helpers: the parts of the state an action does not change.
  action keepIndex = all {
    indexed' = indexed,
    connected' = connected,
  }
  action keepLast = all {
    lastStatus' = lastStatus,
    lastFound' = lastFound,
    lastMatchesTruth' = lastMatchesTruth,
    lastUnsearched' = lastUnsearched,
    lastOutdated' = lastOutdated,
    lastNotConnected' = lastNotConnected,
    trueOutdated' = trueOutdated,
    trueNotConnected' = trueNotConnected,
    lastAgent' = lastAgent,
    lastSkills' = lastSkills,
    lastUnread' = lastUnread,
    trueUnread' = trueUnread,
  }
  action keepCard = all {
    turnDirty' = turnDirty,
    noAsk' = noAsk,
    silentCreate' = silentCreate,
    cardShown' = cardShown,
    declined' = declined,
    skippedCard' = skippedCard,
  }
  action keepContent = all {
    content' = content,
    dirty' = dirty,
    touched' = touched,
  }
  action keepUpdate = all {
    building' = building,
    snapshot' = snapshot,
    keptDirty' = keptDirty,
    writing' = writing,
    readWhileWriting' = readWhileWriting,
  }
  // FR-2.4: every change marks its source dirty, also for an update that is already running.
  action markDirty(s: int): bool = all {
    dirty' = dirty.set(s, true),
    touched' = touched.set(s, true),
  }

  // F: changes to the file (the agent's writes, scripts, the user's edits).
  action addToFile(i: int): bool = all {
    keepCard,
    readable' = readable,
    ITEMS.contains(i),
    content' = content.set(FILE, content.get(FILE).union(Set(i))),
    markDirty(FILE),
    keepIndex,
    keepUpdate,
    keepLast,
  }

  action removeFromFile(i: int): bool = all {
    keepCard,
    readable' = readable,
    ITEMS.contains(i),
    content' = content.set(FILE, content.get(FILE).exclude(Set(i))),
    markDirty(FILE),
    keepIndex,
    keepUpdate,
    keepLast,
  }

  // F: a library owner publishes a change. The change reaches a connected library only through an index update.
  action publishToLibrary(l: int, i: int): bool = all {
    keepCard,
    readable' = readable,
    LIBRARIES.contains(l),
    ITEMS.contains(i),
    content' = content.set(l, content.get(l).union(Set(i))),
    markDirty(l),
    keepIndex,
    keepUpdate,
    keepLast,
  }

  // I: an update of a connected source starts and reads its content.
  action updateStart(s: int): bool = all {
    keepCard,
    readable' = readable,
    connected.contains(s),
    readable.contains(s),
    not(building.get(s)),
    building' = building.set(s, true),
    snapshot' = snapshot.set(s, content.get(s)),
    touched' = touched.set(s, false),
    keptDirty' = keptDirty,
    writing' = writing,
    readWhileWriting' = if (s == FILE) writing else readWhileWriting,
    content' = content,
    dirty' = dirty,
    keepIndex,
    keepLast,
  }

  // I: the update ends. The index gets what was read at the start, which may be old by now.
  action updateFinish(s: int): bool = {
    val late = (G_LATE_CHANGE and touched.get(s)) or (G_RUNNING and s == FILE and readWhileWriting)
    all {
    keepCard,
    readable' = readable,
    connected.contains(s),
    building.get(s),
    indexed' = indexed.set(s, snapshot.get(s)),
    dirty' = dirty.set(s, late),
    building' = building.set(s, false),
    snapshot' = snapshot,
    touched' = touched,
    keptDirty' = (keptDirty or late),
    writing' = writing,
    readWhileWriting' = readWhileWriting,
    connected' = connected,
    content' = content,
    keepLast,
    }
  }

  // W: a long write of the file. It is told when it begins and when it ends, not at each change.
  action writeStart = all {
    keepCard,
    readable' = readable,
    not(writing),
    writing' = true,
    readWhileWriting' = readWhileWriting,
    markDirty(FILE),
    content' = content,
    building' = building,
    snapshot' = snapshot,
    keptDirty' = keptDirty,
    keepIndex,
    keepLast,
  }

  action writeChange(i: int): bool = all {
    keepCard,
    readable' = readable,
    writing,
    ITEMS.contains(i),
    content' = content.set(FILE, content.get(FILE).union(Set(i))),
    dirty' = dirty,
    touched' = touched,
    keepIndex,
    keepUpdate,
    keepLast,
  }

  action writeEnd = all {
    keepCard,
    readable' = readable,
    writing,
    writing' = false,
    readWhileWriting' = readWhileWriting,
    markDirty(FILE),
    content' = content,
    building' = building,
    snapshot' = snapshot,
    keptDirty' = keptDirty,
    keepIndex,
    keepLast,
  }

  // I: connecting a library makes its index stale until it is updated.
  action connect(l: int): bool = all {
    keepCard,
    readable' = readable,
    LIBRARIES.contains(l),
    not(connected.contains(l)),
    connected' = connected.union(Set(l)),
    markDirty(l),
    keepUpdate,
    indexed' = indexed,
    content' = content,
    keepLast,
  }

  action disconnect(l: int): bool = all {
    keepCard,
    readable' = readable,
    LIBRARIES.contains(l),
    connected.contains(l),
    connected' = connected.exclude(Set(l)),
    indexed' = indexed,
    keepContent,
    keepUpdate,
    keepLast,
  }

  // S: a search by agent a. Answers from the index only.
  action search(a: int): bool = {
    val searched = connected.intersect(readable)
    val searchedDirty = searched.exists(s => dirty.get(s))
    val unsearched = connected != SOURCES
    val unread = connected.exclude(readable)
    val isPartial = (G_DIRTY_CHECK and searchedDirty) or (G_UNSEARCHED and unsearched) or (G_UNREAD and unread != Set())
    val outdated = searched.filter(s => dirty.get(s))
    val notConnected = SOURCES.exclude(connected)
    val found = union_of(indexed, searched)
    val truth = union_of(content, searched)
    all {
      AGENTS.contains(a),
      lastStatus' = if (isPartial) "partial" else "complete",
      lastFound' = found,
      lastMatchesTruth' = found == truth,
      lastUnsearched' = unsearched,
      // The mutant puts both reasons in one list, so a reader cannot tell them apart.
      lastOutdated' = if (G_REASONS) outdated else outdated.union(notConnected),
      lastNotConnected' = if (G_REASONS) notConnected else Set(),
      lastUnread' = unread,
      trueOutdated' = outdated,
      trueNotConnected' = notConnected,
      trueUnread' = unread,
      lastAgent' = a,
      lastSkills' = SKILLS.filter(k => not(G_SKILL_FILTER) or owner(k) == a),
      turnDirty' = turnDirty.exclude(searched).union(outdated),
      noAsk' = noAsk,
      silentCreate' = silentCreate,
      cardShown' = cardShown,
      declined' = declined,
      skippedCard' = skippedCard,
      readable' = readable,
      indexed' = indexed,
      connected' = connected,
      keepContent,
      keepUpdate,
    }
  }

  // C: a new turn has no search yet; a new chat asks again.
  action turnStart = all {
    turnDirty' = Set(),
    noAsk' = noAsk,
    silentCreate' = silentCreate,
    cardShown' = cardShown,
    declined' = declined,
    skippedCard' = skippedCard,
    readable' = readable,
    keepIndex,
    keepContent,
    keepUpdate,
    keepLast,
  }

  action newChat = all {
    turnDirty' = Set(),
    noAsk' = false,
    silentCreate' = silentCreate,
    cardShown' = cardShown,
    declined' = declined,
    skippedCard' = skippedCard,
    readable' = readable,
    keepIndex,
    keepContent,
    keepUpdate,
    keepLast,
  }

  // C: an agent asks to create item i in the file; `answer` is what the user says if asked.
  action create(i: int, answer: str): bool = {
    val indexing = turnDirty != Set()
    val needed = indexing and not(noAsk)
    val asked = G_ASK and needed
    val creates = not(asked and answer == "decline")
    all {
      ITEMS.contains(i),
      ANSWERS.contains(answer),
      cardShown' = (cardShown or asked),
      declined' = (declined or (asked and answer == "decline")),
      noAsk' = (noAsk or (asked and answer == "always")),
      silentCreate' = (silentCreate or (needed and not(asked) and creates)),
      skippedCard' = (skippedCard or (indexing and noAsk)),
      turnDirty' = turnDirty,
      readable' = readable,
      content' = if (creates) content.set(FILE, content.get(FILE).union(Set(i))) else content,
      dirty' = if (creates) dirty.set(FILE, true) else dirty,
      touched' = if (creates) touched.set(FILE, true) else touched,
      keepIndex,
      keepUpdate,
      keepLast,
    }
  }

  action step = any {
    addToFile(1), addToFile(2), addToFile(3),
    removeFromFile(1), removeFromFile(2), removeFromFile(3),
    publishToLibrary(1, 1), publishToLibrary(1, 2), publishToLibrary(1, 3),
    publishToLibrary(2, 1), publishToLibrary(2, 2), publishToLibrary(2, 3),
    updateStart(0), updateStart(1), updateStart(2),
    updateFinish(0), updateFinish(1), updateFinish(2),
    connect(1), connect(2),
    disconnect(1), disconnect(2),
    search(0), search(1),
    turnStart, newChat,
    writeStart, writeChange(2), writeChange(3), writeEnd,
    create(1, "create"), create(2, "decline"), create(3, "always"),
    create(1, "decline"), create(2, "always"), create(3, "create"),
  }

  // Every connected source that is read and clean is exactly what the index holds (FR-2.3).
  val clean_means_fresh = connected.intersect(readable).forall(s => dirty.get(s) or indexed.get(s) == content.get(s))

  // A complete answer matches the content of the searched sources at the time of the search (FR-2.2, FR-2.3).
  val complete_is_fresh = lastStatus != "complete" or lastMatchesTruth

  // Any answer that left a connectable source out says so (FR-2.2).
  val unsearched_flagged = not(lastUnsearched) or lastStatus == "partial"

  // Any answer that left a connected library unread says so (FR-2.2, P-1).
  val unread_flagged = trueUnread == Set() or lastStatus == "partial"

  // Nothing is created without the question when the latest search of a source found it out of date (FR-2.12).
  val no_silent_create = not(silentCreate)

  // A search returns only the asking agent's skills (FR-3.1).
  val skills_private = lastSkills.forall(k => owner(k) == lastAgent)

  // A partial answer names exactly the out-of-date sources, exactly the unconnected libraries and
  // exactly the connected libraries that are not read, in separate lists, and an answer is partial
  // exactly when one of the lists has an entry (FR-2.2, FR-2.6).
  val reasons_exact = and {
    lastOutdated == trueOutdated,
    lastNotConnected == trueNotConnected,
    lastUnread == trueUnread,
    (lastStatus == "partial") == (lastOutdated.union(lastNotConnected).union(lastUnread) != Set()),
  }

  // Witnesses: each says that a state is never reached, so each must be violated.
  val w_complete = lastStatus != "complete"
  val w_dirty_only = not(lastOutdated != Set() and lastNotConnected == Set() and lastUnread == Set())
  val w_unconnected_only = not(lastOutdated == Set() and lastNotConnected != Set() and lastUnread == Set())
  val w_unread_only = not(lastOutdated == Set() and lastNotConnected == Set() and lastUnread != Set())
  val w_card_shown = not(cardShown)
  val w_declined = not(declined)
  val w_no_ask_skips_card = not(skippedCard)
  val w_both_reasons = not(lastOutdated != Set() and lastNotConnected != Set())
  val w_late_change = not(keptDirty)
  val w_read_while_writing = not(readWhileWriting and building.get(FILE))

  val all_inv = and {
    clean_means_fresh,
    complete_is_fresh,
    unsearched_flagged,
    skills_private,
    reasons_exact,
    unread_flagged,
    no_silent_create,
  }
}
