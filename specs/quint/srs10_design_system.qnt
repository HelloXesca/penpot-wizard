// SRS-10: full Plugin API coverage (pages, libraries, design systems, tokens, versions,
// comments, export). Models the stateful rules the new tools must keep; not the drawing itself.
//
// Sub-systems (one state machine; any action can interleave with any other):
//   P  pages: the user can switch page at any time; a write without pageId must not land on a
//      page the agent did not see (FR-2.6). The API always creates on the active page (spike S-2),
//      so a pageId that is not the current page is refused.
//   T  token themes: at most one active theme per group (FR-5.4).
//   C  composite tools (create-design-system and friends): check the whole input before the first
//      write; on failure remove what can be removed and report what is left (FR-4.6, FR-4.7).
//      Library colours and typographies cannot be removed by the Plugin API (removable = false).
//   K  checkpoint: a destructive operation runs only after a version was saved in this turn
//      (FR-9.4). run-script counts as destructive.
//   M  comments: the agent never deletes threads other people started (FR-10.5).
//   V  components and variants: place, swap and switch target only live components, and a variant
//      switch stays in the instance's variant set (FR-3.10, FR-3.13).
//   W  silent no-ops (spikes S-2, S-4, S-6): Penpot can ignore a write without an error; a tool
//      reports success only when its read-back shows the change (FR-1.8). Its vars live with P.
//
// The G_* vals are guards. All are true in the product model. Flipping one to false in a scratch
// copy is the non-vacuity mutant: the matching invariant must then be violated.
//
// Abstractions: 3 page slots, 4 themes in 2 groups, composite calls of 3 steps (each step creates
// one element, removable or not), 4 comment threads (0-1 the user's own, 2-3 other people's),
// 4 components in 2 variant sets of 2 values, 2 instances. Shapes, styles, token values, file
// content and the model's choices are not modelled.
module srs10_design_system {
  val G_PAGE_CHECK      = true  // FR-2.6: a write without pageId is refused after the page changed
  val G_THEME_EXCLUSIVE = true  // FR-5.4: activating a theme turns off the others in its group
  val G_PREFLIGHT       = true  // FR-4.6: invalid input is refused before any write
  val G_ROLLBACK        = true  // FR-4.7: on failure, removable elements of the call are removed
  val G_REPORT          = true  // FR-4.7: a failed call reports every element it left behind
  val G_CHECKPOINT      = true  // FR-9.4: destructive operations need a version saved this turn
  val G_OWN_COMMENTS    = true  // FR-10.5: only the user's own threads can be deleted by tools
  val G_LIVE_COMPONENT  = true  // FR-3.10, FR-3.13: live targets, same variant set
  val G_PAGE_ACTIVE     = true  // FR-2.6 (S-2): a write with a pageId that is not the current page is refused
  val G_READ_BACK       = true  // FR-1.8 (S-2, S-4, S-6): success only if the read-back shows the change

  pure val NONE = -1
  pure val PAGES = 0.to(2)
  pure val THEMES = 0.to(3)
  pure def groupOf(t: int): int = t / 2
  pure val THREADS = 0.to(3)
  pure def isMine(t: int): bool = t < 2
  pure val COMPONENTS = 0.to(3)
  pure def variantSetOf(c: int): int = c / 2
  pure def valueOf(c: int): int = c % 2
  pure val INSTANCES = 0.to(1)
  pure val STEPS = 3
  pure val MAX_CALLS = 3
  pure val CALLS = 0.to(MAX_CALLS)
  pure val IDLE = 0
  pure val RUNNING = 1
  pure val OK = 2
  pure val FAILED = 3

  // P
  var pages: Set[int]
  var current: int
  var observed: int                 // page the agent last read in this turn
  var pageChanged: bool             // the page changed since that read
  var placements: Set[(int, int)]   // ghost: (page the agent meant, page it landed on)
  var staleRefused: bool            // ghost witness
  var silentSuccess: bool           // ghost: a tool reported success for a write Penpot ignored
  var readBackFailed: bool          // ghost witness
  // T
  var themes: Set[int]
  var activeThemes: Set[int]
  // C
  var callNo: int
  var running: bool
  var callStatus: int -> int
  var callValid: int -> bool
  var callStep: int
  var callPlan: int -> bool         // step -> removable, for the running call
  var elems: Set[(int, int, bool)]  // (call, step, removable) still in the file
  var reported: Set[(int, int)]
  var rollbackFailed: Set[(int, int)]
  // K
  var inTurn: bool
  var checkpointed: bool
  var unsafeDestroy: bool           // ghost: a destructive op ran with no version saved this turn
  var refusedForCheckpoint: bool    // ghost witness
  // M
  var threads: Set[int]
  var agentRemovedOthers: bool      // ghost
  // V
  var deleted: Set[int]
  var instances: int -> int
  var badTarget: bool               // ghost

  // ---------- unchanged helpers ----------
  action keepP = all {
    pages' = pages, current' = current, observed' = observed, pageChanged' = pageChanged,
    placements' = placements, staleRefused' = staleRefused, silentSuccess' = silentSuccess, readBackFailed' = readBackFailed,
  }
  action keepT = all { themes' = themes, activeThemes' = activeThemes }
  action keepC = all {
    callNo' = callNo, running' = running, callStatus' = callStatus, callValid' = callValid,
    callStep' = callStep, callPlan' = callPlan, elems' = elems, reported' = reported,
    rollbackFailed' = rollbackFailed,
  }
  action keepK = all {
    inTurn' = inTurn, checkpointed' = checkpointed, unsafeDestroy' = unsafeDestroy,
    refusedForCheckpoint' = refusedForCheckpoint,
  }
  action keepM = all { threads' = threads, agentRemovedOthers' = agentRemovedOthers }
  action keepV = all { deleted' = deleted, instances' = instances, badTarget' = badTarget }

  // ---------- K: checkpoint rule shared by every destructive operation ----------
  // Returns whether the operation goes ahead, given whether saving a version would succeed.
  def proceeds(saveOk: bool): bool = checkpointed or not(G_CHECKPOINT) or saveOk
  // K-part of a destructive step (assigns the four K vars).
  action checkpointThen(saveOk: bool): bool = all {
    inTurn' = inTurn,
    checkpointed' = (checkpointed or (G_CHECKPOINT and saveOk)),
    unsafeDestroy' = (unsafeDestroy or (proceeds(saveOk) and not(checkpointed) and not(G_CHECKPOINT and saveOk))),
    refusedForCheckpoint' = (refusedForCheckpoint or not(proceeds(saveOk))),
  }

  action init = all {
    pages' = Set(0, 1), current' = 0, observed' = NONE, pageChanged' = false,
    placements' = Set(), staleRefused' = false, silentSuccess' = false, readBackFailed' = false,
    themes' = Set(0, 1, 2), activeThemes' = Set(0),
    callNo' = 0, running' = false,
    callStatus' = CALLS.mapBy(_ => IDLE), callValid' = CALLS.mapBy(_ => true),
    callStep' = 0, callPlan' = 0.to(STEPS - 1).mapBy(_ => true),
    elems' = Set(), reported' = Set(), rollbackFailed' = Set(),
    inTurn' = false, checkpointed' = false, unsafeDestroy' = false, refusedForCheckpoint' = false,
    threads' = Set(0, 2), agentRemovedOthers' = false,
    deleted' = Set(), instances' = INSTANCES.mapBy(_ => NONE), badTarget' = false,
  }

  // ---------- turns ----------
  action startTurn = all {
    not(inTurn),
    inTurn' = true, checkpointed' = false, unsafeDestroy' = unsafeDestroy,
    refusedForCheckpoint' = refusedForCheckpoint,
    observed' = NONE, pageChanged' = false,
    pages' = pages, current' = current, placements' = placements, staleRefused' = staleRefused, silentSuccess' = silentSuccess, readBackFailed' = readBackFailed,
    keepT, keepC, keepM, keepV,
  }

  action endTurn = all {
    inTurn, not(running),
    inTurn' = false, checkpointed' = false, unsafeDestroy' = unsafeDestroy,
    refusedForCheckpoint' = refusedForCheckpoint,
    keepP, keepT, keepC, keepM, keepV,
  }

  // ---------- P: pages ----------
  // A read tool (get-pages, get-page, get-current-page) records the page the agent saw.
  action agentRead = all {
    inTurn,
    observed' = current, pageChanged' = false,
    pages' = pages, current' = current, placements' = placements, staleRefused' = staleRefused, silentSuccess' = silentSuccess, readBackFailed' = readBackFailed,
    keepT, keepC, keepK, keepM, keepV,
  }

  // The user switches page in Penpot (any time). The plugin hears `pagechange`.
  action userSwitchPage = all {
    nondet p = pages.oneOf()
    all {
      current' = p,
      pageChanged' = (pageChanged or p != current),
    },
    pages' = pages, observed' = observed, placements' = placements, staleRefused' = staleRefused, silentSuccess' = silentSuccess, readBackFailed' = readBackFailed,
    keepT, keepC, keepK, keepM, keepV,
  }

  // A write tool creates a shape, with an explicit pageId or on the current page.
  // Spike S-2: the Plugin API always creates on the ACTIVE page (appendChild to another page's
  // root lands on the active page), so a pageId that is not the current page must be refused.
  action createShape = all {
    inTurn,
    nondet usePageId = Bool.oneOf()
    nondet p = pages.oneOf()
    if (usePageId) all {
      if (G_PAGE_ACTIVE and p != current) all {
        placements' = placements, staleRefused' = true,
      } else all {
        placements' = placements.union(Set((p, current))), staleRefused' = staleRefused,
      },
    } else all {
      observed != NONE,
      if (G_PAGE_CHECK and pageChanged) all {
        placements' = placements, staleRefused' = true,
      } else all {
        placements' = placements.union(Set((observed, current))), staleRefused' = staleRefused,
      },
    },
    silentSuccess' = silentSuccess, readBackFailed' = readBackFailed,
    pages' = pages, current' = current, observed' = observed, pageChanged' = pageChanged,
    keepT, keepC, keepK, keepM, keepV,
  }

  // A write tool changes an existing shape (or calls a variant / colour API).
  // Spikes S-2, S-4, S-6: Penpot can ignore a write without an error: any write to a shape on a
  // page that is not active, createVariantFromComponents on bad input (returns null),
  // switchVariant to an unknown value, replaceColor to a library colour. `apiApplies` stands for
  // the cases we do not pre-check. FR-1.8: the tool reads back and reports failure if not applied.
  action writeShape = all {
    inTurn,
    nondet tp = pages.oneOf()              // page the target shape is on
    nondet apiApplies = Bool.oneOf()
    val applied = tp == current and apiApplies
    val reportsSuccess = if (G_READ_BACK) applied else true
    all {
      silentSuccess' = (silentSuccess or (reportsSuccess and not(applied))),
      readBackFailed' = (readBackFailed or (G_READ_BACK and not(applied))),
    },
    pages' = pages, current' = current, observed' = observed, pageChanged' = pageChanged,
    placements' = placements, staleRefused' = staleRefused,
    keepT, keepC, keepK, keepM, keepV,
  }

  // create-page, optionally opening it (the tool result tells the agent: it counts as a read).
  action createPage = all {
    inTurn,
    val free = PAGES.exclude(pages)
    all {
      free.size() > 0,
      nondet p = free.oneOf()
      nondet open = Bool.oneOf()
      all {
        pages' = pages.union(Set(p)),
        current' = if (open) p else current,
        observed' = if (open) p else observed,
        pageChanged' = if (open) false else pageChanged,
      },
    },
    placements' = placements, staleRefused' = staleRefused, silentSuccess' = silentSuccess, readBackFailed' = readBackFailed,
    keepT, keepC, keepK, keepM, keepV,
  }

  // open-page tool (counts as a read).
  action openPage = all {
    inTurn,
    nondet p = pages.oneOf()
    all { current' = p, observed' = p, pageChanged' = false },
    pages' = pages, placements' = placements, staleRefused' = staleRefused, silentSuccess' = silentSuccess, readBackFailed' = readBackFailed,
    keepT, keepC, keepK, keepM, keepV,
  }

  // delete-page (destructive). Never the last page. Deleting the current page moves the user.
  action deletePage = all {
    inTurn, pages.size() > 1,
    nondet p = pages.oneOf()
    nondet saveOk = Bool.oneOf()
    val rest = pages.exclude(Set(p))
    nondet q = rest.oneOf()
    all {
      checkpointThen(saveOk),
      if (proceeds(saveOk)) all {
        pages' = rest,
        current' = if (p == current) q else current,
        pageChanged' = (pageChanged or p == current or p == observed),
      } else all {
        pages' = pages, current' = current, pageChanged' = pageChanged,
      },
    },
    observed' = observed, placements' = placements, staleRefused' = staleRefused, silentSuccess' = silentSuccess, readBackFailed' = readBackFailed,
    keepT, keepC, keepM, keepV,
  }

  // ---------- T: token themes ----------
  pure def activate(active: Set[int], t: int): Set[int] =
    if (G_THEME_EXCLUSIVE) active.filter(x => groupOf(x) != groupOf(t)).union(Set(t))
    else active.union(Set(t))

  action activateTheme = all {
    inTurn,
    nondet t = themes.oneOf()
    activeThemes' = activate(activeThemes, t),
    themes' = themes,
    keepP, keepC, keepK, keepM, keepV,
  }

  action deactivateTheme = all {
    nondet t = THEMES.oneOf()
    activeThemes' = activeThemes.exclude(Set(t)),
    themes' = themes,
    keepP, keepC, keepK, keepM, keepV,
  }

  // The user picks a theme in Penpot's own Tokens panel (assumed exclusive per group: check V-6).
  action userActivateTheme = all {
    nondet t = themes.oneOf()
    activeThemes' = activeThemes.filter(x => groupOf(x) != groupOf(t)).union(Set(t)),
    themes' = themes,
    keepP, keepC, keepK, keepM, keepV,
  }

  action createTheme = all {
    inTurn,
    val free = THEMES.exclude(themes)
    all {
      free.size() > 0,
      nondet t = free.oneOf()
      nondet act = Bool.oneOf()
      all {
        themes' = themes.union(Set(t)),
        activeThemes' = if (act) activate(activeThemes, t) else activeThemes,
      },
    },
    keepP, keepC, keepK, keepM, keepV,
  }

  action deleteTheme = all {
    inTurn,
    nondet t = themes.oneOf()
    nondet saveOk = Bool.oneOf()
    all {
      checkpointThen(saveOk),
      themes' = if (proceeds(saveOk)) themes.exclude(Set(t)) else themes,
      activeThemes' = if (proceeds(saveOk)) activeThemes.exclude(Set(t)) else activeThemes,
    },
    keepP, keepC, keepM, keepV,
  }

  // ---------- C: composite tools ----------
  action startCall = all {
    inTurn, not(running), callNo < MAX_CALLS,
    nondet valid = Bool.oneOf()
    nondet r0 = Bool.oneOf()
    nondet r1 = Bool.oneOf()
    nondet r2 = Bool.oneOf()
    val n = callNo + 1
    all {
      callNo' = n,
      callValid' = callValid.set(n, valid),
      callPlan' = Map(0 -> r0, 1 -> r1, 2 -> r2),
      callStep' = 0,
      if (G_PREFLIGHT and not(valid)) all {
        running' = false, callStatus' = callStatus.set(n, FAILED),
      } else all {
        running' = true, callStatus' = callStatus.set(n, RUNNING),
      },
    },
    elems' = elems, reported' = reported, rollbackFailed' = rollbackFailed,
    keepP, keepT, keepK, keepM, keepV,
  }

  // One write step of the running call. Penpot can fail any step; invalid input fails at step 1.
  action stepCall = all {
    running,
    nondet penpotError = Bool.oneOf()
    val fails = penpotError or (not(callValid.get(callNo)) and callStep == 1)
    val mine = elems.filter(e => e._1 == callNo)
    nondet removedOk = mine.powerset().oneOf()
    val removed = if (G_ROLLBACK) mine.filter(e => e._3 and removedOk.contains(e)) else Set()
    val left = mine.exclude(removed)
    if (fails) all {
      elems' = elems.exclude(removed),
      rollbackFailed' = rollbackFailed.union(
        if (G_ROLLBACK) left.filter(e => e._3).map(e => (e._1, e._2)) else Set()),
      reported' = if (G_REPORT) reported.union(left.map(e => (e._1, e._2))) else reported,
      running' = false,
      callStatus' = callStatus.set(callNo, FAILED),
      callStep' = callStep,
    } else all {
      elems' = elems.union(Set((callNo, callStep, callPlan.get(callStep)))),
      rollbackFailed' = rollbackFailed,
      reported' = reported,
      running' = callStep + 1 < STEPS,
      callStatus' = callStatus.set(callNo, if (callStep + 1 < STEPS) RUNNING else OK),
      callStep' = callStep + 1,
    },
    callNo' = callNo, callValid' = callValid, callPlan' = callPlan,
    keepP, keepT, keepK, keepM, keepV,
  }

  // run-script: may delete anything, so it is destructive (needs the checkpoint).
  action runScript = all {
    inTurn, not(running),
    nondet saveOk = Bool.oneOf()
    checkpointThen(saveOk),
    keepP, keepT, keepC, keepM, keepV,
  }

  // restore-version: destructive (replaces the file content).
  action restoreVersion = all {
    inTurn, not(running),
    nondet saveOk = Bool.oneOf()
    checkpointThen(saveOk),
    keepP, keepT, keepC, keepM, keepV,
  }

  // ---------- M: comments ----------
  action agentAddThread = all {
    inTurn,
    nondet t = THREADS.filter(isMine).oneOf()
    threads' = threads.union(Set(t)),
    agentRemovedOthers' = agentRemovedOthers,
    keepP, keepT, keepC, keepK, keepV,
  }

  action othersAddThread = all {
    nondet t = THREADS.oneOf()
    threads' = threads.union(Set(t)),
    agentRemovedOthers' = agentRemovedOthers,
    keepP, keepT, keepC, keepK, keepV,
  }

  action agentDeleteThread = all {
    inTurn,
    nondet t = threads.oneOf()
    all {
      not(G_OWN_COMMENTS) or isMine(t),
      threads' = threads.exclude(Set(t)),
      agentRemovedOthers' = (agentRemovedOthers or not(isMine(t))),
    },
    keepP, keepT, keepC, keepK, keepV,
  }

  action userDeleteThread = all {
    nondet t = threads.oneOf()
    threads' = threads.exclude(Set(t)),
    agentRemovedOthers' = agentRemovedOthers,
    keepP, keepT, keepC, keepK, keepV,
  }

  // ---------- V: components and variants ----------
  action placeComponent = all {
    inTurn,
    nondet i = INSTANCES.oneOf()
    nondet c = COMPONENTS.oneOf()
    all {
      not(G_LIVE_COMPONENT) or not(deleted.contains(c)),
      instances' = instances.set(i, c),
      badTarget' = (badTarget or deleted.contains(c)),
    },
    deleted' = deleted,
    keepP, keepT, keepC, keepK, keepM,
  }

  // switch-variant (and swap within a set): to the component of the same set with value v.
  action switchVariant = all {
    inTurn,
    nondet i = INSTANCES.oneOf()
    nondet c = COMPONENTS.oneOf()   // the target the tool would pick
    val cur = instances.get(i)
    all {
      cur != NONE,
      not(G_LIVE_COMPONENT) or (variantSetOf(c) == variantSetOf(cur) and not(deleted.contains(c))),
      instances' = instances.set(i, c),
      badTarget' = (badTarget or deleted.contains(c) or variantSetOf(c) != variantSetOf(cur)),
    },
    deleted' = deleted,
    keepP, keepT, keepC, keepK, keepM,
  }

  action deleteComponent = all {
    inTurn,
    nondet c = COMPONENTS.oneOf()
    nondet saveOk = Bool.oneOf()
    all {
      checkpointThen(saveOk),
      deleted' = if (proceeds(saveOk)) deleted.union(Set(c)) else deleted,
    },
    instances' = instances, badTarget' = badTarget,
    keepP, keepT, keepC, keepM,
  }

  action restoreComponent = all {
    inTurn,
    nondet c = deleted.oneOf()
    deleted' = deleted.exclude(Set(c)),
    instances' = instances, badTarget' = badTarget,
    keepP, keepT, keepC, keepK, keepM,
  }

  action step = any {
    startTurn, endTurn,
    agentRead, userSwitchPage, createShape, writeShape, createPage, openPage, deletePage,
    activateTheme, deactivateTheme, userActivateTheme, createTheme, deleteTheme,
    startCall, stepCall, runScript, restoreVersion,
    agentAddThread, othersAddThread, agentDeleteThread, userDeleteThread,
    placeComponent, switchVariant, deleteComponent, restoreComponent,
  }

  // ---------- invariants ----------
  // FR-2.6: every shape a tool created is on the page the agent meant.
  val inv_createdWhereIntended = placements.forall(pl => pl._1 == pl._2)
  // FR-2.4: the file always has a page, and the user is on one of them.
  val inv_pagesSound = pages.size() > 0 and pages.contains(current)
  // FR-5.4: at most one active theme per group; active themes exist.
  val inv_oneThemePerGroup = 0.to(1).forall(g => activeThemes.filter(x => groupOf(x) == g).size() <= 1)
  val inv_activeThemesExist = activeThemes.subseteq(themes)
  // FR-4.6: a call with invalid input writes nothing.
  val inv_invalidWritesNothing = elems.forall(e => callValid.get(e._1))
  // FR-4.7: nothing a failed call left behind is unreported.
  val inv_noSilentPartial = elems.forall(e => callStatus.get(e._1) == FAILED implies reported.contains((e._1, e._2)))
  // FR-4.7: a removable element of a failed call remains only if its removal failed.
  val inv_removableRolledBack = elems.forall(e =>
    (callStatus.get(e._1) == FAILED and e._3) implies rollbackFailed.contains((e._1, e._2)))
  // FR-9.4: no destructive operation ran without a version saved earlier in the same turn.
  val inv_checkpointBeforeDestroy = not(unsafeDestroy)
  // FR-10.5: tools never deleted another person's thread.
  val inv_othersCommentsIntact = not(agentRemovedOthers)
  // FR-3.10, FR-3.13: place and switch never targeted a deleted component or another variant set.
  val inv_liveTargets = not(badTarget)
  // FR-1.8: no tool reported success for a write Penpot silently ignored.
  val inv_noSilentSuccess = not(silentSuccess)

  val all_inv = and {
    inv_createdWhereIntended, inv_pagesSound, inv_oneThemePerGroup, inv_activeThemesExist,
    inv_invalidWritesNothing, inv_noSilentPartial, inv_removableRolledBack,
    inv_checkpointBeforeDestroy, inv_othersCommentsIntact, inv_liveTargets, inv_noSilentSuccess,
  }

  // ---------- witnesses (each must be VIOLATED: the state is reachable) ----------
  val w_noStaleRefusal = not(staleRefused)
  val w_noCheckpointRefusal = not(refusedForCheckpoint)
  val w_noLeftover = elems.forall(e => callStatus.get(e._1) != FAILED)
  val w_noRollbackFailure = rollbackFailed == Set()
  val w_noCompletedCall = CALLS.forall(c => callStatus.get(c) != OK)
  val w_noThemeSwap = not(activeThemes.contains(1))
  val w_noDeletedPage = pages.contains(0) and pages.contains(1)
  val w_noReadBackFailure = not(readBackFailed)
}

// SRS-10 FR-1.10: a change writes only the fields it was given. A module of its own: it shares nothing with the
// machine above. Abstraction: one text with three fields of values 0..2; 1 is what a schema default would put in.
module srs10_modify {
  val G_NO_DEFAULT = true   // false: the schema fills in a field that was not given (the fault of February 2026)
  pure val FIELDS = Set("name", "fontSize", "lineHeight")
  pure val DEFAULT = 1

  var shape: str -> int
  var lost: bool            // ghost: a field that was not given changed

  action init = all { shape' = FIELDS.mapBy(_ => 2), lost' = false }

  action modify = {
    nondet given = FIELDS.powerset().oneOf()
    nondet v = 0.to(2).oneOf()
    val after = FIELDS.mapBy(f =>
      if (given.contains(f)) v
      else if (not(G_NO_DEFAULT) and f == "lineHeight") DEFAULT
      else shape.get(f))
    all {
      shape' = after,
      lost' = (lost or FIELDS.exclude(given).exists(f => after.get(f) != shape.get(f))),
    }
  }

  action step = modify

  val inv_keepsUngiven = not(lost)
}

// SRS-10 FR-12.3: a script says itself that Penpot took changes back. A module of its own: one rollback, whose
// contentrollback event comes before, during or after the run (or before the save is refused), and gated tool calls,
// from the chat between runs and from the script during one.
module srs10_rollback {
  val G_TOLD = true         // false: the event adds the notice although the script's answer said it
  val G_SEEN = true         // false: the answer drops the next notice also when the event is here already
  val G_COUNT = true        // false: only a refused save counts, not the event seen while the script ran
  val G_HOLD = true         // false: a call inside a script takes the notice, which the agent may never see
  val G_CARRY = true        // false: a script that is not undone answers without the notice that is waiting

  var phase: int            // 0 before the run, 1 running, 2 answered
  var pending: bool         // the notice is due on the next tool result
  var told: bool            // the next event's notice is to be dropped
  var evented: bool
  var inRun: bool           // the event came while the script ran
  var refused: bool         // the save was refused as rolled back
  var agentTold: bool       // ghost: something the agent sees said it
  var repeated: bool        // ghost: a notice after the script's answer had said it
  var failed: bool          // ghost: the answer was not a success
  var missed: bool          // ghost: a script answered and left the notice waiting

  action init = all {
    phase' = 0, pending' = false, told' = false, evented' = false, inRun' = false, refused' = false,
    agentTold' = false, repeated' = false, failed' = false, missed' = false,
  }

  action start = all {
    phase == 0,
    phase' = 1,
    pending' = pending, told' = told, evented' = evented, inRun' = inRun, refused' = refused,
    agentTold' = agentTold, repeated' = repeated, failed' = failed, missed' = missed,
  }

  action event = all {
    not(evented),
    evented' = true,
    inRun' = (phase == 1),
    pending' = (pending or not(told and G_TOLD)),
    told' = false,
    phase' = phase, refused' = refused, agentTold' = agentTold, repeated' = repeated, failed' = failed,
    missed' = missed,
  }

  action answer = all {
    phase == 1,
    nondet any_ = Set(true, false).oneOf()
    val rej = any_ and (inRun or not(evented))   // a rollback from before the run refuses no save of this one
    val undone = rej or (inRun and G_COUNT)
    val carries = not(undone) and pending and G_CARRY
    val left = pending and not(undone) and not(carries)
    all {
      phase' = 2,
      refused' = rej,
      failed' = undone,
      agentTold' = (agentTold or undone or carries),
      pending' = left,
      missed' = left,
      told' = (if (undone) not(inRun and G_SEEN) else told),
    },
    evented' = evented, inRun' = inRun, repeated' = repeated,
  }

  action call = all {
    val held = phase == 1 and G_HOLD
    val seen = phase != 1 and pending
    all {
      pending' = (pending and held),
      agentTold' = (agentTold or seen),
      repeated' = (repeated or (seen and refused)),
    },
    phase' = phase, told' = told, evented' = evented, inRun' = inRun, refused' = refused, failed' = failed,
    missed' = missed,
  }

  action step = any { start, event, answer, call }

  val inv_saidOnce = not(repeated)
  val inv_failsWhenUndone = (phase == 2 and (inRun or refused)) implies failed
  // every rollback is told at least once: said already, or still due
  val inv_told = (evented and phase != 1) implies (agentTold or pending)
  val inv_nothingDropped = told implies not(evented)
  val inv_answerCarries = not(missed)
  val all_rollback = and { inv_saidOnce, inv_failsWhenUndone, inv_told, inv_nothingDropped, inv_answerCarries }
}
