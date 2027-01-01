// SRS-26: Reuse guardrails. The life of a reuse finding and of its fix action (the FR-3 contract).
//
// Sub-systems (one state machine; any action can interleave with any other):
//   D  design: three layers on the open page, and two library items that are targets of asset fixes
//      (3 in the open file's own library, 4 in a connected one). Users, collaborators and the agent
//      change them at any time. A target is (value, text, link, lost): `value` 0 or 1 is reported, 2 is
//      fine; `text` is something a lossy fix would overwrite; `link` is 0 not linked, 1 linked (or
//      renamed) by a fix, 2 linked by somebody to something else.
//   L  check: reads the page and lists the targets that are not linked and have a reported value (FR-1).
//   I  ignore: one finding, known by its target and value, or a whole group, known by its value (FR-4.5).
//   X  fix action (FR-3). Lossless: one click on a finding, compares value and link only. Lossy: preview,
//      then apply. Apply reads every target again in the same step. A lossy fix may have to wait after it
//      placed the new instances: then it checks again after the wait, and removes what it placed when it
//      does not go on (FR-3.6). A token link is lossless and waits too: one click writes the targets that
//      still match, and after the wait they are checked again; the token is taken off where it does not
//      go on (FR-5.5). That wait lasts until the targets show their token, or a time limit; Penpot writes
//      it some ms after the call, and the undo block stays open meanwhile (TR-1). A target in `bad` is one
//      whose token did not show: it is reported as failed. A token that shows after the time limit is not
//      modelled, and neither is that the code reports "not known" when no target shows one by then.
//      An undo during the wait and a page change, after which the token stays on and the
//      target is reported as not known, are not modelled.
//   A  what the agent is given: findings that are not hidden (FR-4.5, FR-6.6).
//   S  library search: which libraries are connected and read; the empty-state claim (FR-4.6).
//
// The G_* vals are guards. All are true in the product model. Flipping one to false in a scratch
// copy is the non-vacuity mutant: the invariant named beside it must then be violated. Run all of
// them, and the reachability witnesses, with: npm run test:formal:srs26:mutants
//
// Abstractions: the re-check and the write are one atomic step, before and after the wait. A failed target
// is a nondeterministic choice. Asset 0 or 1 is what value 0 or 1 matches; it is "same", "changed" (another
// value) or "gone". Undo is a stack of whole designs, at most MAX_UNDO deep; an instance placed before a
// wait is not in it. Times, wording, rule detection, limits, `choices` and new ids are not modelled.
module srs26_reuse_guardrails {
  val G_RECHECK      = true // FR-3.6: a target that differs from the preview is skipped    -> applied_unchanged
  val G_RECHECK_WAIT = true // FR-3.6: the targets are checked again after a wait           -> applied_unchanged
  val G_LINK_STATE   = true // FR-3.6: a lossless fix compares the link, not only the value -> keeps_other_link
  val G_SCOPE        = true // FR-3.5: only targets named by the fix are written            -> only_named_changed
  val G_SAME_ASSET   = true // FR-3.11: one fix uses one asset                              -> one_asset_per_fix
  val G_SKIP_IGNORED = true // FR-3.11: ignored findings are not part of a fix              -> no_ignored_named
  val G_ONE_UNDO     = true // FR-3.8: the whole fix is one undo step                       -> one_undo
  val G_HOLD         = true // FR-5.5: the undo block stays open until the tokens show     -> one_undo
  val G_TURN         = true // FR-3.7: no fix while an agent turn runs                      -> no_fix_in_turn
  val G_MOVE         = true // FR-3.7: no fix while a design system move runs               -> no_fix_in_move
  val G_PAGE         = true // FR-3.7: no fix of layers on a page that is not open          -> no_fix_off_page
  val G_OWN          = true // FR-3.7: no fix of an asset of another file                   -> only_own_assets
  val G_ASSET_GONE   = true // FR-3.6: no fix to an asset that is gone                      -> no_dead_link
  val G_ASSET_VALUE  = true // FR-3.6: no fix to an asset whose value changed               -> no_changed_asset
  val G_DELETE_LAST  = true // FR-3.9: the original is removed last                         -> failed_kept
  val G_CLEAN        = true // FR-3.6, FR-3.9: placed instances of skipped targets go       -> no_leftover
  val G_REPORT       = true // FR-3.10: applied, skipped and failed are told apart          -> report_exact
  val G_IGNORE       = true // FR-4.5: an ignored finding stays hidden while unchanged      -> ignored_hidden
  val G_GROUP        = true // FR-4.5: an ignored group also hides later findings of it     -> group_hidden
  val G_SEND         = true // FR-4.5, FR-6.6: a hidden finding is not given to the agent   -> hidden_not_sent
  val G_LINKED       = true // FR-1.3: a linked target is never reported                    -> linked_not_listed
  val G_PARTIAL      = true // FR-4.6: "none" is claimed only after a complete comparison   -> no_false_none

  type Target = { value: int, text: int, link: int, lost: bool }
  type Design = int -> Target
  type Key = { target: int, value: int }

  pure val LAYERS = Set(0, 1, 2)
  pure val OWN_ITEM = 3
  pure val OTHER_ITEM = 4
  pure val ITEMS = Set(3, 4)
  pure val TARGETS = Set(0, 1, 2, 3, 4)
  pure val ASSETS = Set(0, 1)
  pure val LIBS = Set(0, 1) // 0 the open file's own library, always connected; 1 a shared library
  pure val MAX_UNDO = 6
  pure val NOTHING: Design = TARGETS.mapBy(l => { value: 2, text: 0, link: 0, lost: false })

  // D
  var design: Design
  var undoStack: List[Design]
  var assetState: int -> str  // "same", "changed" or "gone"
  var turn: bool
  var moving: bool            // a design system move runs (SRS-25)
  var onPage: bool            // the page of the findings is the open page
  // L, I
  var found: Set[Key]         // findings of the last check
  var atCheck: Design         // what the last check read
  var ignored: Set[Key]
  var ignoredGroups: Set[int] // values of ignored groups (rule + asset + page); layers only
  // X
  var phase: str              // "none", "preview", or "waiting" (instances placed, not finished)
  var named: Set[int]         // the targets the preview names
  var seen: Design            // what the preview read
  var temp: Set[int]          // targets for which a new instance was placed (or a token applied) and is not settled
  var waitLossless: bool      // the fix that waits is a token link
  // last fix (ghosts, plus the report the user gets)
  var lastKind: str           // "none", "applied", "undone", "other"
  var lastPre: Design
  var lastPost: Design
  var lastSeen: Design
  var lastNamed: Set[int]
  var lastLossless: bool
  var lastWaited: bool
  var lastNamedIgnored: bool
  var lastUndoSteps: int
  var lastWorld: { turn: bool, moving: bool, onPage: bool, assets: int -> str }
  var repApplied: Set[int]
  var repSkipped: Set[int]
  var repFailed: Set[int]
  // A
  var sent: Set[Key]          // the findings last given to the agent
  var sentHidden: bool        // ghost: one of them was hidden at that moment
  var sentBesideGroup: bool   // ghost: at that moment a group was ignored, and another finding was given
  // S
  var connected: Set[int]
  var readLibs: Set[int]
  var claim: str              // "", "none" or "none-in-checked"
  var claimWasFull: bool      // ghost: at the claim, every library was connected and read

  pure def reported(d: Design, l: int, assets: int -> str): bool = and {
    d.get(l).link == 0, not(d.get(l).lost), d.get(l).value < 2,
    ITEMS.contains(l) or assets.get(d.get(l).value) == "same",
  }
  pure def keyOf(d: Design, l: int): Key = { target: l, value: d.get(l).value }
  pure def pushed(st: List[Design], d: Design): List[Design] =
    if (st.length() < MAX_UNDO) st.append(d) else st.tail().append(d)

  def isIgnored(k: Key): bool =
    ignored.contains(k) or (LAYERS.contains(k.target) and ignoredGroups.contains(k.value))
  // The findings the user sees. The G_GROUP mutant hides only the findings ignored one by one.
  val visible = found.filter(k => and {
    not(G_IGNORE) or not(ignored.contains(k)),
    not(G_GROUP) or not(LAYERS.contains(k.target) and ignoredGroups.contains(k.value)),
  })
  // What a fix may name.
  val fixable = found.filter(k => and {
    not(G_SKIP_IGNORED) or not(isIgnored(k)),
    not(G_OWN) or k.target != OTHER_ITEM,
  })

  action init = all {
    design' = TARGETS.mapBy(l => { value: 0, text: 0, link: 0, lost: false }),
    undoStack' = List(),
    assetState' = ASSETS.mapBy(a => "same"),
    turn' = false, moving' = false, onPage' = true,
    found' = Set(), atCheck' = NOTHING, ignored' = Set(), ignoredGroups' = Set(),
    phase' = "none", named' = Set(), seen' = NOTHING, temp' = Set(), waitLossless' = false,
    lastKind' = "none", lastPre' = NOTHING, lastPost' = NOTHING, lastSeen' = NOTHING,
    lastNamed' = Set(), lastLossless' = false, lastWaited' = false, lastNamedIgnored' = false,
    lastUndoSteps' = 0,
    lastWorld' = { turn: false, moving: false, onPage: true, assets: ASSETS.mapBy(a => "same") },
    repApplied' = Set(), repSkipped' = Set(), repFailed' = Set(),
    sent' = Set(), sentHidden' = false, sentBesideGroup' = false,
    connected' = Set(0), readLibs' = Set(), claim' = "", claimWasFull' = false,
  }

  // Helpers: the parts of the state an action does not change.
  action keepDesign = all { design' = design, undoStack' = undoStack }
  action keepWorld = all { assetState' = assetState, turn' = turn, moving' = moving, onPage' = onPage }
  action keepFound = all { found' = found, atCheck' = atCheck }
  action keepIgnored = all { ignored' = ignored, ignoredGroups' = ignoredGroups }
  action keepFix = all { phase' = phase, named' = named, seen' = seen, temp' = temp, waitLossless' = waitLossless }
  action keepLast = all {
    lastPre' = lastPre, lastPost' = lastPost, lastSeen' = lastSeen, lastNamed' = lastNamed,
    lastLossless' = lastLossless, lastWaited' = lastWaited, lastNamedIgnored' = lastNamedIgnored,
    lastUndoSteps' = lastUndoSteps, lastWorld' = lastWorld,
    repApplied' = repApplied, repSkipped' = repSkipped, repFailed' = repFailed,
  }
  action keepSent = all { sent' = sent, sentHidden' = sentHidden, sentBesideGroup' = sentBesideGroup }
  action keepSearch = all {
    keepSent,
    connected' = connected, readLibs' = readLibs, claim' = claim, claimWasFull' = claimWasFull,
  }

  // D: the user, a collaborator or the agent changes one target. Any edit can unlink or relink it.
  action edit(l: int, v: int, t: int, k: int): bool = all {
    not(design.get(l).lost),
    design' = design.set(l, { value: v, text: t, link: k, lost: false }),
    undoStack' = pushed(undoStack, design),
    lastKind' = "other",
    keepWorld, keepFound, keepIgnored, keepFix, keepLast, keepSearch,
  }
  action world(t: bool, m: bool, p: bool, a: int, s: str): bool = all {
    turn' = t, moving' = m, onPage' = p, assetState' = assetState.set(a, s), lastKind' = lastKind,
    keepDesign, keepFound, keepIgnored, keepFix, keepLast, keepSearch,
  }

  // L: the check reads the design. The mutant also reports linked targets.
  action check = all {
    found' = TARGETS.filter(l => reported(design, l, assetState)
      or (not(G_LINKED) and design.get(l).link > 0)).map(l => keyOf(design, l)),
    atCheck' = design,
    lastKind' = lastKind,
    keepDesign, keepWorld, keepIgnored, keepFix, keepLast, keepSearch,
  }

  // I
  action ignore(l: int): bool = all {
    visible.exists(k => k.target == l),
    ignored' = ignored.union(visible.filter(k => k.target == l)), ignoredGroups' = ignoredGroups,
    lastKind' = lastKind,
    keepDesign, keepWorld, keepFound, keepFix, keepLast, keepSearch,
  }
  action ignoreGroup(v: int): bool = all {
    visible.exists(k => LAYERS.contains(k.target) and k.value == v),
    ignoredGroups' = ignoredGroups.union(Set(v)), ignored' = ignored, lastKind' = lastKind,
    keepDesign, keepWorld, keepFound, keepFix, keepLast, keepSearch,
  }
  action restore(l: int): bool = all {
    ignored.exists(k => k.target == l),
    ignored' = ignored.filter(k => k.target != l), ignoredGroups' = ignoredGroups, lastKind' = lastKind,
    keepDesign, keepWorld, keepFound, keepFix, keepLast, keepSearch,
  }
  action restoreGroup(v: int): bool = all {
    ignoredGroups.contains(v),
    ignoredGroups' = ignoredGroups.exclude(Set(v)), ignored' = ignored, lastKind' = lastKind,
    keepDesign, keepWorld, keepFound, keepFix, keepLast, keepSearch,
  }

  // X: a preview names findings of one asset (one, or "all"), or one library item, and reads afresh.
  // It names only what still has the value the finding was about.
  action openPreview(ls: Set[int], v: int): bool = {
    val t = fixable.filter(k => ls.contains(k.target) and (not(G_SAME_ASSET) or k.value == v)
      and design.get(k.target).value == k.value and design.get(k.target).link == 0).map(k => k.target)
    all {
      phase != "waiting",
      t != Set(),
      t.subseteq(LAYERS) or t.size() == 1,
      phase' = "preview", named' = t, seen' = design, temp' = temp, waitLossless' = waitLossless, lastKind' = lastKind,
      keepDesign, keepWorld, keepFound, keepIgnored, keepLast, keepSearch,
    }
  }
  action closePreview = all {
    phase == "preview",
    phase' = "none", named' = Set(), seen' = seen, temp' = temp, waitLossless' = waitLossless, lastKind' = lastKind,
    keepDesign, keepWorld, keepFound, keepIgnored, keepLast, keepSearch,
  }

  // FR-3.7. `ns` are the targets of the fix.
  def allowed(ns: Set[int]): bool = and {
    not(G_TURN) or not(turn),
    not(G_MOVE) or not(moving),
    not(G_PAGE) or onPage or ns.intersect(LAYERS) == Set(),
  }

  // X: the write. `ns` named targets, `ref` what the fix relies on, `bad` where Penpot fails, `go` false
  // when a waiting fix may no longer run, `chk` whether the targets are compared.
  action write(ns: Set[int], ref: Design, bad: Set[int], lossless: bool, waited: bool, go: bool, chk: bool): bool = {
    // tokens that show after the block is closed are one undo step each
    val oneStep = G_ONE_UNDO and (G_HOLD or not(lossless and waited))
    val targets = if (G_SCOPE) ns else LAYERS
    val ok = targets.filter(l => and {
      go,
      not(design.get(l).lost),
      not(chk) or (if (lossless) design.get(l).value == ref.get(l).value
        and (not(G_LINK_STATE) or design.get(l).link == ref.get(l).link)
        else design.get(l) == ref.get(l)),
      ITEMS.contains(l) or ref.get(l).value > 1 or and {
        not(G_ASSET_GONE) or assetState.get(ref.get(l).value) != "gone",
        not(G_ASSET_VALUE) or assetState.get(ref.get(l).value) != "changed",
      },
    })
    val done = ok.exclude(bad)
    val failed = ok.intersect(bad)
    val post = TARGETS.mapBy(l =>
      if (done.contains(l)) (if (lossless) design.get(l).with("link", 1)
        else { value: ref.get(l).value, text: ref.get(l).text, link: 1, lost: false })
      else if (failed.contains(l) and not(G_DELETE_LAST)) design.get(l).with("lost", true)
      else design.get(l))
    val changed = TARGETS.filter(l => post.get(l) != design.get(l))
    all {
      design' = post,
      // The mutant opens one undo step per target.
      undoStack' = if (changed == Set()) undoStack
        else if (oneStep) pushed(undoStack, design)
        else changed.fold(undoStack, (st, l) => pushed(st, post.set(l, design.get(l)))),
      phase' = "none", named' = Set(), seen' = seen,
      temp' = if (G_CLEAN) Set() else temp.exclude(done), waitLossless' = waitLossless,
      lastKind' = "applied",
      lastPre' = design, lastPost' = post, lastSeen' = ref, lastNamed' = ns,
      lastLossless' = lossless, lastWaited' = waited,
      lastUndoSteps' = if (changed == Set()) 0 else if (oneStep) 1 else changed.size(),
      lastWorld' = { turn: turn, moving: moving, onPage: onPage, assets: assetState },
      repApplied' = if (G_REPORT) done else ns,
      repSkipped' = if (G_REPORT) targets.exclude(ok) else Set(),
      repFailed' = if (G_REPORT) failed else Set(),
      keepWorld, keepFound, keepIgnored, keepSearch,
    }
  }

  // Lossless: one click, no preview. Relies on what the check read (FR-3.3).
  action click(ls: Set[int], v: int, bad: Set[int]): bool = {
    val ns = fixable.filter(k => ls.contains(k.target) and LAYERS.contains(k.target)
      and (not(G_SAME_ASSET) or k.value == v)).map(k => k.target)
    all {
      phase == "none", ns != Set(), allowed(ns),
      lastNamedIgnored' = found.exists(k => ns.contains(k.target) and isIgnored(k)),
      write(ns, atCheck, bad, true, false, true, G_RECHECK),
    }
  }
  // Lossy, no wait needed.
  action apply(bad: Set[int]): bool = all {
    phase == "preview", allowed(named),
    lastNamedIgnored' = lastNamedIgnored,
    write(named, seen, bad, false, false, true, G_RECHECK),
  }
  // Lossy, with a wait: check, place the new instances, wait ...
  action place = all {
    phase == "preview", allowed(named), named.subseteq(LAYERS),
    named.exists(l => design.get(l) == seen.get(l)),
    phase' = "waiting", temp' = named.filter(l => design.get(l) == seen.get(l)),
    named' = named, seen' = seen, waitLossless' = false, lastKind' = lastKind,
    keepDesign, keepWorld, keepFound, keepIgnored, keepLast, keepSearch,
  }
  // Lossless with a wait (a token link): one click, the targets that still match are written, wait ...
  action clickWait(ls: Set[int], v: int): bool = {
    val ns = fixable.filter(k => ls.contains(k.target) and LAYERS.contains(k.target)
      and (not(G_SAME_ASSET) or k.value == v)).map(k => k.target)
    val t = ns.filter(l => and {
      not(design.get(l).lost),
      not(G_RECHECK) or and {
        design.get(l).value == atCheck.get(l).value,
        not(G_LINK_STATE) or design.get(l).link == atCheck.get(l).link,
      },
    })
    all {
      phase == "none", t != Set(), allowed(ns),
      phase' = "waiting", named' = t, seen' = atCheck, temp' = t, waitLossless' = true, lastKind' = lastKind,
      lastNamedIgnored' = found.exists(k => ns.contains(k.target) and isIgnored(k)),
      lastPre' = lastPre, lastPost' = lastPost, lastSeen' = lastSeen, lastNamed' = lastNamed,
      lastLossless' = lastLossless, lastWaited' = lastWaited, lastUndoSteps' = lastUndoSteps, lastWorld' = lastWorld,
      repApplied' = repApplied, repSkipped' = repSkipped, repFailed' = repFailed,
      keepDesign, keepWorld, keepFound, keepIgnored, keepSearch,
    }
  }
  // ... then check everything again, and remove the originals or the new instances (or take the token off).
  action finish(bad: Set[int]): bool = all {
    phase == "waiting",
    lastNamedIgnored' = lastNamedIgnored,
    write(named, seen, bad, waitLossless, true, allowed(named), G_RECHECK_WAIT),
  }

  action undo = all {
    undoStack.length() > 0,
    design' = undoStack[undoStack.length() - 1],
    undoStack' = undoStack.slice(0, undoStack.length() - 1),
    lastKind' = if (lastKind == "applied" and lastUndoSteps > 0) "undone" else "other",
    keepWorld, keepFound, keepIgnored, keepFix, keepLast, keepSearch,
  }

  // A: findings go to the agent, by the user's request or by the Send switch. The mutant looks only at
  // the findings ignored one by one, so those of an ignored group are still given.
  action giveToAgent = {
    val given = found.filter(k => if (G_SEND) not(isIgnored(k)) else not(ignored.contains(k)))
    all {
      given != Set(),
      sent' = given, sentHidden' = given.exists(k => isIgnored(k)),
      sentBesideGroup' = (found.exists(k => LAYERS.contains(k.target) and ignoredGroups.contains(k.value))
        and given.exists(k => not(isIgnored(k)))),
      connected' = connected, readLibs' = readLibs, claim' = claim, claimWasFull' = claimWasFull,
      lastKind' = lastKind,
      keepDesign, keepWorld, keepFound, keepIgnored, keepFix, keepLast,
    }
  }

  // S
  action search(c: Set[int], r: Set[int]): bool = all {
    connected' = c, readLibs' = r.intersect(c), claim' = "", claimWasFull' = false, lastKind' = lastKind,
    keepDesign, keepWorld, keepFound, keepIgnored, keepFix, keepLast, keepSent,
  }
  // The empty state of the list, when there is no visible finding.
  action showEmpty = {
    val full = connected == LIBS and readLibs == LIBS
    all {
      visible == Set(),
      claim' = if (full or not(G_PARTIAL)) "none" else "none-in-checked",
      claimWasFull' = full,
      connected' = connected, readLibs' = readLibs, lastKind' = lastKind,
      keepDesign, keepWorld, keepFound, keepIgnored, keepFix, keepLast, keepSent,
    }
  }

  action step = {
    nondet l = TARGETS.oneOf()
    nondet v = Set(0, 1, 2).oneOf()
    nondet t = Set(0, 1).oneOf()
    nondet k = Set(0, 0, 1, 2).oneOf()
    nondet ls = LAYERS.powerset().oneOf()
    nondet a = ASSETS.oneOf()
    nondet s = Set("same", "changed", "gone").oneOf()
    nondet b = Set(true, false).oneOf()
    nondet lib = Set(Set(0), LIBS).oneOf()
    any {
      edit(l, v, t, k), edit(l, a, t, 0),
      world(b, moving, onPage, a, assetState.get(a)), world(turn, b, onPage, a, assetState.get(a)),
      world(turn, moving, b, a, assetState.get(a)), world(turn, moving, onPage, a, s),
      world(false, false, true, a, "same"),
      check, check,
      ignore(l), ignoreGroup(a), restore(l), restoreGroup(a),
      openPreview(LAYERS, a), openPreview(ls, a), openPreview(Set(l), a), closePreview,
      click(LAYERS, a, Set()), click(ls, a, ls), click(Set(l), a, Set()),
      clickWait(LAYERS, a), clickWait(ls, a), clickWait(Set(l), a),
      apply(Set()), apply(ls), place, finish(Set()), finish(ls),
      undo, giveToAgent, search(lib, lib), search(lib, Set(a)), showEmpty,
    }
  }

  val changedByFix = TARGETS.filter(l => lastPre.get(l) != lastPost.get(l))
  val fixRan = lastKind == "applied"

  // FR-3.6: every target the fix changed was, just before, what the fix relied on: all of it for a lossy
  // fix, its value and link for a lossless one.
  val applied_unchanged = not(fixRan) or changedByFix.forall(l =>
    if (lastLossless) lastPre.get(l).value == lastSeen.get(l).value
    else lastPre.get(l) == lastSeen.get(l))
  // FR-3.6: a link that somebody made in the meantime is not overwritten.
  val keeps_other_link = not(fixRan) or changedByFix.forall(l => lastPre.get(l).link == 0)
  // FR-3.3, FR-3.6: a lossless fix changes the link and nothing else.
  val lossless_loses_nothing = not(fixRan and lastLossless) or changedByFix.forall(l =>
    lastPost.get(l) == lastPre.get(l).with("link", 1) or lastPost.get(l).lost)
  // FR-3.5
  val only_named_changed = not(fixRan) or changedByFix.subseteq(lastNamed)
  // FR-3.11
  val one_asset_per_fix = not(fixRan) or lastNamed.map(l => lastSeen.get(l).value).size() <= 1
  val no_ignored_named = and {
    not(fixRan) or not(lastNamedIgnored),
    phase != "preview" or named != Set(),
  }
  // FR-3.8: a fix that changed something is exactly one undo step, and undoing it gives back the design.
  val one_undo = and {
    not(fixRan) or lastUndoSteps == (if (changedByFix == Set()) 0 else 1),
    lastKind != "undone" or design == lastPre,
  }
  // FR-3.7: nothing was changed in a forbidden moment, also not after a wait.
  val no_fix_in_turn = not(fixRan) or changedByFix == Set() or not(lastWorld.turn)
  val no_fix_in_move = not(fixRan) or changedByFix == Set() or not(lastWorld.moving)
  val no_fix_off_page = not(fixRan) or changedByFix.intersect(LAYERS) == Set() or lastWorld.onPage
  val only_own_assets = not(fixRan) or not(changedByFix.contains(OTHER_ITEM))
  // FR-3.6: no layer was linked to an asset that is gone, or that has another value now.
  def linkedTo(st: str): bool = fixRan and changedByFix.intersect(LAYERS).exists(l =>
    lastPost.get(l).link == 1 and lastWorld.assets.get(lastPost.get(l).value) == st)
  val no_dead_link = not(linkedTo("gone"))
  val no_changed_asset = not(linkedTo("changed"))
  // FR-3.9: a target on which the fix failed still exists.
  val failed_kept = not(fixRan) or TARGETS.forall(l => lastPost.get(l).lost implies lastPre.get(l).lost)
  // FR-3.6, FR-3.9: no placed instance is left once the fix has ended.
  val no_leftover = phase == "waiting" or temp == Set()
  // FR-3.10: the report covers every named target once, and "applied" is what the fix linked.
  val report_exact = not(fixRan) or and {
    repApplied.union(repSkipped).union(repFailed) == lastNamed,
    repApplied.intersect(repSkipped) == Set(),
    repApplied.intersect(repFailed) == Set(),
    repSkipped.intersect(repFailed) == Set(),
    repApplied == changedByFix,
  }
  // FR-4.5
  val ignored_hidden = visible.intersect(ignored) == Set()
  val group_hidden = visible.forall(k => not(LAYERS.contains(k.target) and ignoredGroups.contains(k.value)))
  // FR-4.5, FR-6.6: what the user hid, one by one or as a group, is not given to the agent.
  val hidden_not_sent = not(sentHidden)
  // FR-1.3, FR-4.4: a check never lists a target that was linked when it ran.
  val linked_not_listed = found.forall(k => atCheck.get(k.target).link == 0)
  // FR-4.6
  val no_false_none = claim != "none" or claimWasFull

  val all_inv = and {
    applied_unchanged, keeps_other_link, lossless_loses_nothing, only_named_changed, one_asset_per_fix,
    no_ignored_named, one_undo, no_fix_in_turn, no_fix_in_move, no_fix_off_page, only_own_assets,
    no_dead_link, no_changed_asset, failed_kept, no_leftover, report_exact, ignored_hidden, group_hidden,
    hidden_not_sent, linked_not_listed, no_false_none,
  }

  // Reachability witnesses: each must be VIOLATED, which shows that the state named is reached.
  val w_fix_all = not(fixRan and lastLossless and repApplied.size() == 3)
  val w_replace_all = not(fixRan and not(lastLossless) and repApplied.size() == 3)
  val w_partly_applied = not(fixRan and repApplied != Set() and repSkipped != Set())
  val w_failed_target = not(fixRan and repFailed != Set() and repApplied != Set())
  val w_nothing_applied = not(fixRan and repSkipped == lastNamed)
  val w_link_after_text_edit = not(fixRan and lastLossless
    and repApplied.exists(l => lastPre.get(l).text != lastSeen.get(l).text))
  val w_waited_applied = not(fixRan and lastWaited and not(lastLossless) and repApplied != Set())
  val w_waited_stopped = not(fixRan and lastWaited and not(lastLossless) and repApplied == Set())
  val w_link_waited_applied = not(fixRan and lastWaited and lastLossless and repApplied != Set())
  val w_link_waited_stopped = not(fixRan and lastWaited and lastLossless and repApplied == Set())
  val w_asset_fixed_off_page = not(fixRan and repApplied == Set(OWN_ITEM) and not(lastWorld.onPage))
  val w_undone = not(lastKind == "undone")
  val w_fixed_then_checked = not(fixRan and repApplied != Set() and repApplied.forall(l => atCheck.get(l).link == 1))
  val w_ignored_reappears = not(visible.exists(k => ignored.exists(g => g.target == k.target and g.value != k.value)))
  val w_group_hides_new = not(found.exists(k => ignoredGroups.contains(k.value) and not(ignored.contains(k))))
  val w_sent_beside_group = not(sentBesideGroup)
  val w_none = not(claim == "none")
  val w_none_in_checked = not(claim == "none-in-checked")
}
