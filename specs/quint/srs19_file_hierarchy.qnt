// SRS-19: the file hierarchy panel (a tree of pages and layers opened from the chat header).
// Sources modelled: src/stores/settingsPanelStore.js, conversationHistoryPanelStore.js and
// fileTreePanelStore.js (three header panels, at most one open), src/stores/fileTreeStore.js
// (load on open, refresh, request ids, go-to) and src/plugin/fileTreeHandlers.js (the capped,
// breadth-first read of the layer tree).
//
// The G_* vals are guards. All are true in the product model. Flipping one to false in a scratch
// copy is the non-vacuity mutant: the matching invariant must then be violated.
//
// Abstractions: one page (node 0, always shown) with six layers 1..6 in a fixed shape:
//   0 -> {5, 6};  5 -> {1, 2, 3};  1 -> {4}       (depths: 5,6 = 1; 1,2,3 = 2; 4 = 3)
// The node cap is MAX = 3 and the depth cap MAXDEPTH = 2, so both caps bite. Names, types,
// layer order among siblings, the time budget and the UI layout are not modelled. The plugin
// answers a request with a snapshot of the design at that moment; replies can arrive in any order.
module srs19_file_hierarchy {
  val G_EXCLUSIVE   = true // FR-2.3: opening one header panel closes the other two
  val G_LATEST      = true // FR-6.3: the store applies only the reply to its latest request
  val G_CAP         = true // FR-3.5: at most MAX layers in a read
  val G_DEPTH       = true // FR-3.5: no layer deeper than MAXDEPTH
  val G_BFS         = true // FR-3.6: the read is breadth first, so a layer's parent is always in the tree
  val G_FLAG        = true // FR-3.7: `truncated` is true exactly when a layer was left out
  val G_GOTO_SHOWN  = true // FR-5.1: go-to is offered only on nodes of the tree shown
  val G_NOTICE      = true // FR-5.4: a go-to that fails shows a notice

  pure val LAYERS = Set(1, 2, 3, 4, 5, 6)
  pure val PARENT = Map(1 -> 5, 2 -> 5, 3 -> 5, 4 -> 1, 5 -> 0, 6 -> 0)
  pure val DEPTH = Map(1 -> 2, 2 -> 2, 3 -> 2, 4 -> 3, 5 -> 1, 6 -> 1)
  pure val SUBTREE = Map(1 -> Set(1, 4), 2 -> Set(2), 3 -> Set(3), 4 -> Set(4), 5 -> Set(5, 1, 2, 3, 4), 6 -> Set(6))
  pure val MAX = 3
  pure val MAXDEPTH = 2
  pure val MAXREQ = 4

  // ---- the plugin's read (FR-3.5 to FR-3.7)
  pure def key(n: int): int = if (G_BFS) DEPTH.get(n) * 10 + n else n
  pure def eligible(alive: Set[int]): Set[int] =
    alive.filter(n => not(G_DEPTH) or DEPTH.get(n) <= MAXDEPTH)
  pure def readTree(alive: Set[int]): Set[int] =
    val el = eligible(alive)
    el.filter(n => not(G_CAP) or el.filter(m => key(m) < key(n)).size() < MAX)
  pure def readTruncated(alive: Set[int]): bool =
    if (G_FLAG) alive.exists(n => not(readTree(alive).contains(n))) else alive.size() > MAX

  // ---- state
  var settingsOpen: bool
  var historyOpen: bool
  var treeOpen: bool
  var alive: Set[int]                          // the design: layers that exist
  var latestReq: int                           // the store's latest request id (0 = none yet)
  var replies: Set[(int, Set[int], bool, Set[int])] // in flight: (id, layers, truncated, ghost: alive at read)
  var status: str                              // "idle" | "loading" | "ready" | "error"
  var shown: Set[int]
  var shownTrunc: bool
  var shownReq: int
  var shownFrom: Set[int]                      // ghost: the design the shown tree was read from
  var lastGoto: int                            // -1 = none
  var gotoWasShown: bool                       // ghost
  var gotoTargetAlive: bool                    // ghost
  var notice: bool

  action unchangedTree = all {
    latestReq' = latestReq, replies' = replies, status' = status, shown' = shown,
    shownTrunc' = shownTrunc, shownReq' = shownReq, shownFrom' = shownFrom,
  }
  action unchangedGoto = all {
    lastGoto' = lastGoto, gotoWasShown' = gotoWasShown, gotoTargetAlive' = gotoTargetAlive, notice' = notice,
  }
  action unchangedPanels = all { settingsOpen' = settingsOpen, historyOpen' = historyOpen, treeOpen' = treeOpen }

  action init = all {
    settingsOpen' = false, historyOpen' = false, treeOpen' = false,
    alive' = LAYERS,
    latestReq' = 0, replies' = Set(), status' = "idle",
    shown' = Set(), shownTrunc' = false, shownReq' = 0, shownFrom' = Set(),
    lastGoto' = -1, gotoWasShown' = false, gotoTargetAlive' = false, notice' = false,
  }

  // A new read request (FR-6.1 on open, FR-6.2 refresh). The plugin snapshots the design now.
  action request = all {
    latestReq < MAXREQ,
    latestReq' = latestReq + 1,
    replies' = replies.union(Set((latestReq + 1, readTree(alive), readTruncated(alive), alive))),
    status' = "loading",
    shown' = shown, shownTrunc' = shownTrunc, shownReq' = shownReq, shownFrom' = shownFrom,
  }

  // ---- header panels (FR-1, FR-2)
  action openSettings = all {
    settingsOpen' = true,
    historyOpen' = if (G_EXCLUSIVE) false else historyOpen,
    treeOpen' = if (G_EXCLUSIVE) false else treeOpen,
    alive' = alive, unchangedTree, unchangedGoto,
  }
  action openHistory = all {
    historyOpen' = true,
    settingsOpen' = if (G_EXCLUSIVE) false else settingsOpen,
    treeOpen' = if (G_EXCLUSIVE) false else treeOpen,
    alive' = alive, unchangedTree, unchangedGoto,
  }
  action openTree = all {
    not(treeOpen),
    treeOpen' = true,
    settingsOpen' = if (G_EXCLUSIVE) false else settingsOpen,
    historyOpen' = if (G_EXCLUSIVE) false else historyOpen,
    alive' = alive, unchangedGoto,
    request,
  }
  action closeAny = all {
    settingsOpen' = false, historyOpen' = false, treeOpen' = false,
    alive' = alive, unchangedTree, unchangedGoto,
  }
  action refresh = all {
    treeOpen,
    unchangedPanels, alive' = alive, unchangedGoto,
    request,
  }

  // ---- a reply arrives (any order)
  action deliver = all {
    replies.size() > 0,
    nondet r = replies.oneOf()
    val fresh = not(G_LATEST) or r._1 == latestReq
    all {
      replies' = replies.exclude(Set(r)),
      shown' = if (fresh) r._2 else shown,
      shownTrunc' = if (fresh) r._3 else shownTrunc,
      shownFrom' = if (fresh) r._4 else shownFrom,
      shownReq' = if (fresh) r._1 else shownReq,
      status' = if (fresh) "ready" else status,
      latestReq' = latestReq,
    },
    unchangedPanels, alive' = alive, unchangedGoto,
  }

  // The read failed (plugin timeout, standalone mode): FR-7.3.
  action failLatest = all {
    status == "loading",
    replies.exists(r => r._1 == latestReq),
    replies' = replies.filter(r => r._1 != latestReq),
    status' = "error",
    latestReq' = latestReq, shown' = shown, shownTrunc' = shownTrunc, shownReq' = shownReq, shownFrom' = shownFrom,
    unchangedPanels, alive' = alive, unchangedGoto,
  }

  // ---- go-to (FR-5)
  action goTo = all {
    treeOpen, status == "ready",
    nondet n = LAYERS.oneOf()
    all {
      not(G_GOTO_SHOWN) or shown.contains(n),
      lastGoto' = n,
      gotoWasShown' = shown.contains(n),
      gotoTargetAlive' = alive.contains(n),
      notice' = (G_NOTICE and not(alive.contains(n))),
    },
    unchangedPanels, alive' = alive, unchangedTree,
  }

  // ---- the user (or an agent) edits the design while the panel is open (no live updates, FR-6.4)
  action deleteLayer = all {
    nondet n = LAYERS.oneOf()
    all { alive.contains(n), alive' = alive.exclude(SUBTREE.get(n)) },
    unchangedPanels, unchangedTree, unchangedGoto,
  }
  action addLayer = all {
    nondet n = LAYERS.oneOf()
    val p = PARENT.get(n)
    all { not(alive.contains(n)), p == 0 or alive.contains(p), alive' = alive.union(Set(n)) },
    unchangedPanels, unchangedTree, unchangedGoto,
  }

  action step = any { openSettings, openHistory, openTree, closeAny, refresh, deliver, failLatest, goTo, deleteLayer, addLayer }

  // ---- invariants
  val inv_exclusive = (if (settingsOpen) 1 else 0) + (if (historyOpen) 1 else 0) + (if (treeOpen) 1 else 0) <= 1
  val inv_latest = status == "ready" implies shownReq == latestReq
  val inv_loadingPending = status == "loading" implies replies.exists(r => r._1 == latestReq)
  val inv_capped = shown.size() <= MAX
  val inv_depth = shown.forall(n => DEPTH.get(n) <= MAXDEPTH)
  val inv_parentClosed = shown.forall(n => PARENT.get(n) == 0 or shown.contains(PARENT.get(n)))
  val inv_truncFlag = shownReq > 0 implies (shownTrunc == shownFrom.exists(n => not(shown.contains(n))))
  val inv_gotoShown = lastGoto == -1 or gotoWasShown
  val inv_gotoNotice = (lastGoto != -1 and not(gotoTargetAlive)) implies notice
  val inv_shownWasReal = shown.subseteq(shownFrom)

  val all_inv = and {
    inv_exclusive, inv_latest, inv_loadingPending, inv_capped, inv_depth, inv_parentClosed,
    inv_truncFlag, inv_gotoShown, inv_gotoNotice, inv_shownWasReal,
  }

  // ---- witnesses (expected to be violated: the state is reachable)
  val w_staleIgnored = not(status == "ready" and replies.exists(r => r._1 < latestReq))
  val w_truncated = not(status == "ready" and shownTrunc)
  val w_gotoDeleted = not(lastGoto != -1 and not(gotoTargetAlive))
  val w_depthOnlyCut = not(shownReq > 0 and shownTrunc and shownFrom.size() <= MAX)
}
