// SRS-23: Project search. One glob / grep / read tree over the open file, its connected libraries
// and the agent's skills. The index is built in the background and refreshed after changes; a search
// answers from the index and says whether the answer is complete.
//
// Sub-systems (one state machine; any action can interleave with any other):
//   F  content: the open file (source 0) and two libraries (1, 2) change at any time, by the user,
//      by agent writes and by scripts. Every change marks its source dirty (FR-2.4).
//   I  index: reindex copies a connected source's content into the index and clears its dirty flag.
//      Connecting a library makes its index stale until it is reindexed (FR-2.4).
//   S  search: answers from the index. It is complete only when every searched source is clean and
//      no source is left unsearched (FR-2.2, FR-2.3). Otherwise it is partial, and it names the
//      out-of-date sources and the unconnected libraries in two separate lists (FR-2.2, FR-2.6).
//   K  skills: a search returns only the skills owned by the agent that asks (FR-3.1).
//
// The G_* vals are guards. All are true in the product model. Flipping one to false in a scratch
// copy is the non-vacuity mutant: the matching invariant must then be violated.
//
// Abstractions: sources 0 (open file, always connected), 1 and 2 (libraries, connectable and
// disconnectable). Items 1..3 per source. Four skills, owned by agent k % 2, two agents. Skills are
// fixed (they are not written in this model). Notes, names, layer tree, sizes, the read budget and
// the result limits are not modelled. A search is one atomic step: the index is read at one instant.
// A source that is still being indexed for the first time is not told apart from one that is out of
// date: both are dirty. The time a source takes to become clean (FR-2.5) is not modelled.
module srs23_project_search {
  val G_DIRTY_CHECK  = true // FR-2.3: a search with a dirty connected source is partial
  val G_UNSEARCHED   = true // FR-2.2: a search with an unconnected library is partial
  val G_SKILL_FILTER = true // FR-3.1: a search returns only the asking agent's skills
  val G_REASONS      = true // FR-2.6: out-of-date sources and unconnected libraries are listed apart

  pure val FILE = 0
  pure val SOURCES = Set(0, 1, 2)
  pure val LIBRARIES = Set(1, 2)
  pure val ITEMS = Set(1, 2, 3)
  pure val AGENTS = Set(0, 1)
  pure val SKILLS = Set(0, 1, 2, 3)

  pure def owner(k: int): int = k % 2

  var content: int -> Set[int]   // what each source holds now
  var indexed: int -> Set[int]   // what the index holds for each source
  var dirty: int -> bool         // content changed since the last reindex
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

  pure def union_of(m: int -> Set[int], srcs: Set[int]): Set[int] =
    srcs.fold(Set(), (acc, s) => acc.union(m.get(s)))

  action init = all {
    content' = SOURCES.mapBy(s => Set(1)),
    indexed' = SOURCES.mapBy(s => Set(1)),
    dirty' = SOURCES.mapBy(s => false),
    connected' = Set(0, 1),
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
  }
  action keepContent = all {
    content' = content,
    dirty' = dirty,
  }

  // F: changes to the file (the agent's writes, scripts, the user's edits).
  action addToFile(i: int): bool = all {
    ITEMS.contains(i),
    content' = content.set(FILE, content.get(FILE).union(Set(i))),
    dirty' = dirty.set(FILE, true),
    keepIndex,
    keepLast,
  }

  action removeFromFile(i: int): bool = all {
    ITEMS.contains(i),
    content' = content.set(FILE, content.get(FILE).exclude(Set(i))),
    dirty' = dirty.set(FILE, true),
    keepIndex,
    keepLast,
  }

  // F: a library owner publishes a change. The change reaches a connected library only through reindex.
  action publishToLibrary(l: int, i: int): bool = all {
    LIBRARIES.contains(l),
    ITEMS.contains(i),
    content' = content.set(l, content.get(l).union(Set(i))),
    dirty' = dirty.set(l, true),
    keepIndex,
    keepLast,
  }

  // I: reindex a connected source.
  action reindex(s: int): bool = all {
    connected.contains(s),
    indexed' = indexed.set(s, content.get(s)),
    dirty' = dirty.set(s, false),
    connected' = connected,
    content' = content,
    keepLast,
  }

  // I: connecting a library makes its index stale until it is reindexed.
  action connect(l: int): bool = all {
    LIBRARIES.contains(l),
    not(connected.contains(l)),
    connected' = connected.union(Set(l)),
    dirty' = dirty.set(l, true),
    indexed' = indexed,
    content' = content,
    keepLast,
  }

  action disconnect(l: int): bool = all {
    LIBRARIES.contains(l),
    connected.contains(l),
    connected' = connected.exclude(Set(l)),
    indexed' = indexed,
    keepContent,
    keepLast,
  }

  // S: a search by agent a. Answers from the index only.
  action search(a: int): bool = {
    val searchedDirty = connected.exists(s => dirty.get(s))
    val unsearched = connected != SOURCES
    val isPartial = (G_DIRTY_CHECK and searchedDirty) or (G_UNSEARCHED and unsearched)
    val outdated = connected.filter(s => dirty.get(s))
    val notConnected = SOURCES.exclude(connected)
    val found = union_of(indexed, connected)
    val truth = union_of(content, connected)
    all {
      AGENTS.contains(a),
      lastStatus' = if (isPartial) "partial" else "complete",
      lastFound' = found,
      lastMatchesTruth' = found == truth,
      lastUnsearched' = unsearched,
      // The mutant puts both reasons in one list, so a reader cannot tell them apart.
      lastOutdated' = if (G_REASONS) outdated else outdated.union(notConnected),
      lastNotConnected' = if (G_REASONS) notConnected else Set(),
      trueOutdated' = outdated,
      trueNotConnected' = notConnected,
      lastAgent' = a,
      lastSkills' = SKILLS.filter(k => not(G_SKILL_FILTER) or owner(k) == a),
      indexed' = indexed,
      connected' = connected,
      keepContent,
    }
  }

  action step = any {
    addToFile(1), addToFile(2), addToFile(3),
    removeFromFile(1), removeFromFile(2), removeFromFile(3),
    publishToLibrary(1, 1), publishToLibrary(1, 2), publishToLibrary(1, 3),
    publishToLibrary(2, 1), publishToLibrary(2, 2), publishToLibrary(2, 3),
    reindex(0), reindex(1), reindex(2),
    connect(1), connect(2),
    disconnect(1), disconnect(2),
    search(0), search(1),
  }

  // Every connected source that is clean is exactly what the index holds (FR-2.3).
  val clean_means_fresh = connected.forall(s => dirty.get(s) or indexed.get(s) == content.get(s))

  // A complete answer matches the content of the searched sources at the time of the search (FR-2.2, FR-2.3).
  val complete_is_fresh = lastStatus != "complete" or lastMatchesTruth

  // Any answer that left a connectable source out says so (FR-2.2).
  val unsearched_flagged = not(lastUnsearched) or lastStatus == "partial"

  // A search returns only the asking agent's skills (FR-3.1).
  val skills_private = lastSkills.forall(k => owner(k) == lastAgent)

  // A partial answer names exactly the out-of-date sources and exactly the unconnected libraries, in
  // separate lists, and an answer is partial exactly when one of the lists has an entry (FR-2.2, FR-2.6).
  val reasons_exact = and {
    lastOutdated == trueOutdated,
    lastNotConnected == trueNotConnected,
    (lastStatus == "partial") == (lastOutdated.union(lastNotConnected) != Set()),
  }

  val all_inv = and {
    clean_means_fresh,
    complete_is_fresh,
    unsearched_flagged,
    skills_private,
    reasons_exact,
  }
}
