// SRS-8 v0.4: skill system with three scopes (built-in, personal, file), per-user approval of
// file skills by a hash the panel recomputes, one winner per name across all scopes, personal
// assignments, user-only skills, and skills that stay loaded for the rest of a conversation.
// Agents reach skill files through a read-only virtual file system (/skills/<name>/...) with
// read, grep and glob tools, as coding agents do.
// Sources to model once implemented: src/skills/resolve.js (usable, winners, listing, cap),
// src/stores/skillsStore.js (library, on/off, assignments, approvals), src/stores/
// streamingMessageStore.js (getTurnSkills: the snapshot), src/skills/vfs.js and
// src/assets/tools/skillFsTools.js (glob, read, grep, formerly skill-glob, skill-read,
// skill-grep; SRS-23 D-1: one access check),
// src/plugin/skillHandlers.js (file skills in shared plugin data).
//
// State: the library (slot 0 built-in, slots 1-2 personal, slots 3-4 stored in the Penpot file),
// each skill's name, content version, the version claimed by the stored hash field, on/off,
// whether the model may invoke it; this user's assignments and approvals; the running turn
// (per-agent listing, the skill invoked with /name, bodies re-added from earlier turns, and
// file-system reads) and the conversation's sticky skills per agent.
// A slot stands for a skill id. The real code gives a re-added skill a new id; here a re-add
// gets a fresh version from one global counter, so an old approval can never match it.
// One `load` action stands for every file-system tool call that returns content from a skill
// (read, grep matches, glob paths): all share the same access check and read
// the same snapshot (FR-6.4), and the hash covers every file of the skill. Every read makes the
// skill sticky here; the product does so only for a read of SKILL.md from line 1 (a safe
// over-approximation: more sticky entries can only add re-added bodies, which are checked).
//
// The G_* vals are guards. All are true in the product model. Flipping one to false in a scratch
// copy is the non-vacuity mutant: the matching invariant must then be violated.
//
// Abstractions: 5 slots, 3 names, 2 agents, at most 2 listed skills per agent, versions bounded
// by MAX_COUNTER. The slot number stands for name order inside a scope (renames do not reorder).
// Skill text, files and paths, parsing, sizes, character budgets, timing between collaborators,
// the bridge timeout and the UI are not modelled. The listing and the re-added bodies are fixed
// at send by construction; only reads during the turn are checked against later changes.
module srs8_skills {
  val G_VISIBLE    = true  // FR-6.4: file-system tools serve only skills visible to the calling agent this turn
  val G_SNAPSHOT   = true  // FR-7.2: file-system tools serve the version captured at send
  val G_APPROVAL   = true  // FR-5.4: a file skill is used only at a version this user approved
  val G_RECOMPUTE  = true  // FR-5.3: the approval check uses the hash recomputed from the content
  val G_OFF        = true  // FR-4.1: a skill that is off is never used, not even with /name
  val G_MODE       = true  // FR-1.4: a skill with disable-model-invocation is never listed
  val G_PRECEDENCE = true  // FR-2.4: one winner per name across all scopes
  val G_UNIQUE     = true  // FR-1.2: names are unique inside a scope (add, rename, collaborators)
  val G_READONLY   = true  // FR-3.6: built-in skills cannot be edited by the user
  val G_CAP        = true  // FR-4.3: at most MAX_LISTED skills listed per agent, in priority order
  val G_STICKY     = true  // FR-6.7: re-add a sticky skill only if it still wins, and is listed or was invoked

  pure val SKILLS = 0.to(4)
  pure val AGENTS = 0.to(1)
  pure val NAMES = 0.to(2)   // 3 names: with 2, unique names alone would cap listings at 2 (found by the G_CAP mutant)
  pure val MAX_LISTED = 2
  pure val MAX_COUNTER = 7   // model bound only
  pure val NONE = -1
  pure val BY_LOAD = 0
  pure val BY_USER = 1

  pure def scopeOf(s: int): str = if (s == 0) "builtin" else if (s <= 2) "personal" else "file"
  pure def rank(s: int): int = if (scopeOf(s) == "personal") 3 else if (scopeOf(s) == "file") 2 else 1
  pure def beats(t: int, s: int): bool = rank(t) > rank(s) or (rank(t) == rank(s) and t < s)

  var present: int -> bool
  var name: int -> int
  var ver: int -> int                      // content version (the hash recomputed from the files)
  var claimed: int -> int                  // the hash field stored next to the content
  var isOn: int -> bool
  var modelInv: int -> bool                // false when the skill has disable-model-invocation
  var agentsOf: int -> Set[int]            // this user's assignments (personal, FR-4.2)
  var counter: int
  var approved: int -> int                 // this user's approved version per file slot
  var approvedEver: Set[(int, int)]        // ghost
  var busy: bool
  var activeAgent: int
  var listed: int -> Set[(int, int, int)]  // agent -> (slot, version, name) listed this turn
  var invoked: Set[(int, int, int)]        // the skill the user invoked with /name this turn
  var injected: int -> Set[(int, int, int)] // agent -> sticky bodies re-added this turn
  var visible: int -> Set[(int, int, int)]  // agent -> skills whose files it may open this turn (FR-6.4)
  var sticky: int -> Set[(int, int)]       // agent -> (slot, BY_LOAD | BY_USER) in this conversation
  var loads: Set[(int, int, int)]          // (agent, slot, version) served by the file-system tools
  var winnersAtStart: Set[(int, int)]      // ghost: winners at send, with precedence always applied
  var userStickyAtStart: int -> Set[int]   // ghost
  var offAtStart: Set[int]                 // ghost
  var notModelAtStart: Set[int]            // ghost
  var builtinTouched: bool                 // ghost

  def usable(s) = present.get(s) and (not(G_OFF) or isOn.get(s))
    and (not(G_APPROVAL) or scopeOf(s) != "file"
         or approved.get(s) == (if (G_RECOMPUTE) ver.get(s) else claimed.get(s)))
  def usableSet = SKILLS.filter(s => usable(s))
  def loses(s) = usableSet.exists(t => t != s and name.get(t) == name.get(s) and beats(t, s))
  def winners = usableSet.filter(s => not(G_PRECEDENCE) or not(loses(s)))
  def trueWinners = usableSet.filter(s => not(loses(s)))
  def cands(a) = winners.filter(s => agentsOf.get(s).contains(a) and (not(G_MODE) or modelInv.get(s)))
  def listing(a) = {
    val c = cands(a)
    c.filter(s => not(G_CAP) or c.filter(t => beats(t, s)).size() < MAX_LISTED)
     .map(s => (s, ver.get(s), name.get(s)))
  }
  def nameTakenInScope(s, n) = SKILLS.exists(t => t != s and present.get(t) and scopeOf(t) == scopeOf(s) and name.get(t) == n)
  def triple(s) = (s, ver.get(s), name.get(s))
  // FR-6.6, FR-6.7: bodies added to agent b's instructions when the user sends to agent a,
  // maybe invoking skill inv. These skills are also visible to b (FR-6.4).
  def reAdded(b, a, inv) =
    sticky.get(b)
      .filter(e => if (G_STICKY)
                      winners.contains(e._1)
                      and (e._2 == BY_USER or listing(b).exists(l => l._1 == e._1))
                   else present.get(e._1))
      .map(e => triple(e._1))
      .union(if (b == a and inv != NONE) Set(triple(inv)) else Set())

  action unchangedTurn = all {
    busy' = busy, activeAgent' = activeAgent, listed' = listed, invoked' = invoked,
    injected' = injected, visible' = visible, sticky' = sticky, loads' = loads, winnersAtStart' = winnersAtStart,
    userStickyAtStart' = userStickyAtStart, offAtStart' = offAtStart, notModelAtStart' = notModelAtStart,
  }
  action unchangedApprovals = all { approved' = approved, approvedEver' = approvedEver }
  action unchangedLibrary = all {
    present' = present, name' = name, ver' = ver, claimed' = claimed, isOn' = isOn,
    modelInv' = modelInv, agentsOf' = agentsOf, counter' = counter, builtinTouched' = builtinTouched,
  }

  action init = all {
    present' = SKILLS.mapBy(s => s == 0),
    name' = SKILLS.mapBy(s => 0),
    ver' = SKILLS.mapBy(s => 0),
    claimed' = SKILLS.mapBy(s => 0),
    isOn' = SKILLS.mapBy(s => true),
    modelInv' = SKILLS.mapBy(s => true),
    agentsOf' = SKILLS.mapBy(s => if (s == 0) Set(0) else Set()),
    counter' = 1,
    approved' = SKILLS.mapBy(s => NONE),
    approvedEver' = Set(),
    busy' = false,
    activeAgent' = 0,
    listed' = AGENTS.mapBy(a => Set()),
    invoked' = Set(),
    injected' = AGENTS.mapBy(a => Set()),
    visible' = AGENTS.mapBy(a => Set()),
    sticky' = AGENTS.mapBy(a => Set()),
    loads' = Set(),
    winnersAtStart' = Set(),
    userStickyAtStart' = AGENTS.mapBy(a => Set()),
    offAtStart' = Set(),
    notModelAtStart' = Set(),
    builtinTouched' = false,
  }

  // FR-3.2, FR-3.3: this user adds a personal or file skill (saving to the file approves it).
  action addSkill(s, n, a, mi) = all {
    s != 0, not(present.get(s)), counter < MAX_COUNTER,
    not(G_UNIQUE) or not(nameTakenInScope(s, n)),
    present' = present.set(s, true), name' = name.set(s, n), ver' = ver.set(s, counter),
    claimed' = claimed.set(s, counter), isOn' = isOn.set(s, true), modelInv' = modelInv.set(s, mi),
    agentsOf' = agentsOf.set(s, Set(a)), counter' = counter + 1,
    approved' = if (scopeOf(s) == "file") approved.set(s, counter) else approved,
    approvedEver' = if (scopeOf(s) == "file") approvedEver.union(Set((s, counter))) else approvedEver,
    builtinTouched' = builtinTouched,
    unchangedTurn,
  }

  // FR-3.4: this user edits a skill, maybe renaming it. Assignments follow the id (FR-1.6).
  action editSkill(s, n, mi) = all {
    present.get(s), counter < MAX_COUNTER,
    not(G_READONLY) or s != 0,
    not(G_UNIQUE) or not(nameTakenInScope(s, n)),
    name' = name.set(s, n), ver' = ver.set(s, counter), claimed' = claimed.set(s, counter),
    modelInv' = modelInv.set(s, mi), counter' = counter + 1,
    approved' = if (scopeOf(s) == "file") approved.set(s, counter) else approved,
    approvedEver' = if (scopeOf(s) == "file") approvedEver.union(Set((s, counter))) else approvedEver,
    builtinTouched' = (builtinTouched or s == 0),
    present' = present, isOn' = isOn, agentsOf' = agentsOf,
    unchangedTurn,
  }

  // FR-5.5: a collaborator adds or edits a file skill through the plugin (honest stored hash).
  // This user's assignments and approval do not change.
  action remoteChange(s, n, mi) = all {
    scopeOf(s) == "file", counter < MAX_COUNTER,
    not(G_UNIQUE) or not(nameTakenInScope(s, n)),
    present' = present.set(s, true), name' = name.set(s, n), ver' = ver.set(s, counter),
    claimed' = claimed.set(s, counter), modelInv' = modelInv.set(s, mi), counter' = counter + 1,
    isOn' = if (present.get(s)) isOn else isOn.set(s, true),
    agentsOf' = agentsOf, builtinTouched' = builtinTouched,
    unchangedApprovals, unchangedTurn,
  }

  // FR-5.3, FR-8.7: any writer outside the plugin's screens (another plugin, an agent script that
  // got past the deny list, edited data) changes the content and leaves the stored hash as it was.
  action tamper(s) = all {
    scopeOf(s) == "file", present.get(s), counter < MAX_COUNTER,
    ver' = ver.set(s, counter), counter' = counter + 1,
    present' = present, name' = name, claimed' = claimed, isOn' = isOn, modelInv' = modelInv,
    agentsOf' = agentsOf, builtinTouched' = builtinTouched,
    unchangedApprovals, unchangedTurn,
  }

  // FR-2.5: a plugin update ships new built-in content, maybe under a name already in use.
  action builtinUpgrade(n) = all {
    counter < MAX_COUNTER,
    name' = name.set(0, n), ver' = ver.set(0, counter), claimed' = claimed.set(0, counter),
    counter' = counter + 1,
    present' = present, isOn' = isOn, modelInv' = modelInv, agentsOf' = agentsOf,
    builtinTouched' = builtinTouched,
    unchangedApprovals, unchangedTurn,
  }

  // FR-3.5: delete (personal by this user; file by anyone who can edit the file).
  action deleteSkill(s) = all {
    present.get(s), s != 0,
    present' = present.set(s, false), agentsOf' = agentsOf.set(s, Set()),
    name' = name, ver' = ver, claimed' = claimed, isOn' = isOn, modelInv' = modelInv,
    counter' = counter, builtinTouched' = builtinTouched,
    unchangedApprovals, unchangedTurn,
  }

  // FR-4.1: on or off (this user's setting).
  action setOn(s, b) = all {
    present.get(s),
    isOn' = isOn.set(s, b),
    present' = present, name' = name, ver' = ver, claimed' = claimed, modelInv' = modelInv,
    agentsOf' = agentsOf, counter' = counter, builtinTouched' = builtinTouched,
    unchangedApprovals, unchangedTurn,
  }

  // FR-4.2: this user's assignments. The UI hint about the cap is not a guard (FR-4.3).
  action assignSkill(a, s) = all {
    present.get(s), not(agentsOf.get(s).contains(a)),
    agentsOf' = agentsOf.set(s, agentsOf.get(s).union(Set(a))),
    present' = present, name' = name, ver' = ver, claimed' = claimed, isOn' = isOn,
    modelInv' = modelInv, counter' = counter, builtinTouched' = builtinTouched,
    unchangedApprovals, unchangedTurn,
  }
  action unassignSkill(a, s) = all {
    agentsOf.get(s).contains(a),
    agentsOf' = agentsOf.set(s, agentsOf.get(s).exclude(Set(a))),
    present' = present, name' = name, ver' = ver, claimed' = claimed, isOn' = isOn,
    modelInv' = modelInv, counter' = counter, builtinTouched' = builtinTouched,
    unchangedApprovals, unchangedTurn,
  }

  // FR-5.4: this user reviews the content shown (recomputed hash) and approves it.
  action approve(s) = all {
    present.get(s), scopeOf(s) == "file", approved.get(s) != ver.get(s),
    approved' = approved.set(s, ver.get(s)),
    approvedEver' = approvedEver.union(Set((s, ver.get(s)))),
    unchangedLibrary, unchangedTurn,
  }

  // FR-7.1, FR-6.6, FR-6.7: the user sends a message to agent a, maybe starting with /name.
  action startTurn(a, inv) = all {
    not(busy),
    inv == NONE or winners.contains(inv),
    busy' = true,
    activeAgent' = a,
    listed' = AGENTS.mapBy(b => listing(b)),
    invoked' = if (inv == NONE) Set() else Set(triple(inv)),
    injected' = AGENTS.mapBy(b => reAdded(b, a, inv)),
    visible' = AGENTS.mapBy(b => listing(b).union(reAdded(b, a, inv))),
    sticky' = if (inv == NONE) sticky else sticky.set(a, sticky.get(a).union(Set((inv, BY_USER)))),
    loads' = Set(),
    winnersAtStart' = trueWinners.map(s => (s, ver.get(s))),
    userStickyAtStart' = AGENTS.mapBy(b => sticky.get(b).filter(e => e._2 == BY_USER).map(e => e._1)),
    offAtStart' = SKILLS.filter(s => present.get(s) and not(isOn.get(s))),
    notModelAtStart' = SKILLS.filter(s => present.get(s) and not(modelInv.get(s))),
    unchangedLibrary, unchangedApprovals,
  }

  // FR-6.3 to FR-6.5, FR-7.2: an agent (user-facing or a sub-agent) reads a skill through the
  // file system (read, grep or glob).
  action load(b, s) = {
    val visibleVer = visible.get(b).fold(NONE, (acc, e) => if (e._1 == s) e._2 else acc)
    all {
      busy,
      not(G_VISIBLE) or visibleVer != NONE,
      G_SNAPSHOT or present.get(s),
      G_VISIBLE or present.get(s),
      val v = if (G_SNAPSHOT and visibleVer != NONE) visibleVer else ver.get(s)
      all {
        loads' = loads.union(Set((b, s, v))),
        sticky' = sticky.set(b, sticky.get(b).union(Set((s, BY_LOAD)))),
      },
      busy' = busy, activeAgent' = activeAgent, listed' = listed, invoked' = invoked,
      injected' = injected, visible' = visible, winnersAtStart' = winnersAtStart, userStickyAtStart' = userStickyAtStart,
      offAtStart' = offAtStart, notModelAtStart' = notModelAtStart,
      unchangedLibrary, unchangedApprovals,
    }
  }

  action endTurn = all {
    busy,
    busy' = false,
    listed' = AGENTS.mapBy(a => Set()), invoked' = Set(), injected' = AGENTS.mapBy(a => Set()),
    visible' = AGENTS.mapBy(a => Set()), loads' = Set(), winnersAtStart' = Set(), userStickyAtStart' = AGENTS.mapBy(a => Set()),
    offAtStart' = Set(), notModelAtStart' = Set(),
    activeAgent' = activeAgent, sticky' = sticky,
    unchangedLibrary, unchangedApprovals,
  }

  // FR-6.7: a new conversation starts with no sticky skills.
  action newConversation = all {
    not(busy),
    sticky' = AGENTS.mapBy(a => Set()),
    busy' = busy, activeAgent' = activeAgent, listed' = listed, invoked' = invoked,
    injected' = injected, visible' = visible, loads' = loads, winnersAtStart' = winnersAtStart,
    userStickyAtStart' = userStickyAtStart, offAtStart' = offAtStart, notModelAtStart' = notModelAtStart,
    unchangedLibrary, unchangedApprovals,
  }

  action step = {
    nondet s = SKILLS.oneOf()
    nondet n = NAMES.oneOf()
    nondet a = AGENTS.oneOf()
    nondet b = Bool.oneOf()
    nondet inv = SKILLS.union(Set(NONE)).oneOf()
    any {
      addSkill(s, n, a, b), editSkill(s, n, b), remoteChange(s, n, b), tamper(s),
      builtinUpgrade(n), deleteSkill(s), setOn(s, b), assignSkill(a, s), unassignSkill(a, s),
      approve(s), startTurn(a, inv), load(a, s), endTurn, newConversation,
    }
  }

  // ---- Invariants ----
  def pairs(t: Set[(int, int, int)]): Set[(int, int)] = t.map(e => (e._1, e._2))
  def seenBy(b) = visible.get(b)
  def servedPairs = AGENTS.fold(pairs(invoked), (acc, b) => acc.union(pairs(listed.get(b))).union(pairs(injected.get(b))))
    .union(loads.map(l => (l._2, l._3)))

  // FR-6.4, FR-7.2: file-system tools serve only what was visible to that agent at send, at that version.
  val inv_readVisible = loads.forall(l => pairs(visible.get(l._1)).contains((l._2, l._3)))
  // FR-6.4: an agent's visible skills are exactly its listed skills, the skill the user invoked for
  // it, and its sticky skills that may be re-added. (Ties `visible` to the rule as written.)
  val inv_visibleIsRule = AGENTS.forall(b => visible.get(b) == listed.get(b).union(injected.get(b)))
  // FR-6.6, FR-6.7: a re-added body is listed to that agent, or is the skill the user invoked
  // now or earlier in the conversation for that agent.
  val inv_injectedAllowed = AGENTS.forall(b => injected.get(b).forall(e =>
    listed.get(b).contains(e) or (b == activeAgent and invoked.contains(e))
    or userStickyAtStart.get(b).contains(e._1)))
  // FR-5.3, FR-5.4: every file skill used is at a version this user approved.
  val inv_fileApproved = servedPairs.forall(p => scopeOf(p._1) != "file" or approvedEver.contains(p))
  // FR-4.1: a skill that was off at send is not used in that turn.
  val inv_offNeverUsed = servedPairs.forall(p => not(offAtStart.contains(p._1)))
  // FR-1.4: a skill the model may not invoke is never listed.
  val inv_userOnlyNotListed = AGENTS.forall(b => listed.get(b).forall(e => not(notModelAtStart.contains(e._1))))
  // FR-2.4: every skill used is the winner of its name at send.
  val inv_usedAreWinners = servedPairs.forall(p => winnersAtStart.contains(p))
  // FR-2.4: one agent never sees two different skills with the same name in one turn.
  val inv_uniqueNamesPerAgent = AGENTS.forall(b => seenBy(b).forall(e => seenBy(b).forall(f =>
    e._3 != f._3 or e._1 == f._1)))
  // FR-1.2: names are unique inside each scope.
  val inv_uniqueNamesInScope = SKILLS.forall(s => SKILLS.forall(t =>
    s == t or not(present.get(s) and present.get(t) and scopeOf(s) == scopeOf(t) and name.get(s) == name.get(t))))
  // FR-3.6: the user never edits built-in skills.
  val inv_builtinIntact = not(builtinTouched) and present.get(0)
  // FR-4.3: no agent is listed more than MAX_LISTED skills.
  val inv_listCap = AGENTS.forall(b => listed.get(b).size() <= MAX_LISTED)

  val all_inv = and {
    inv_readVisible, inv_visibleIsRule, inv_injectedAllowed, inv_fileApproved, inv_offNeverUsed, inv_userOnlyNotListed,
    inv_usedAreWinners, inv_uniqueNamesPerAgent, inv_uniqueNamesInScope, inv_builtinIntact, inv_listCap,
  }

  // ---- Witnesses (each must be violated: the state is reachable) ----
  def hiddenFileSkill(s) = busy and scopeOf(s) == "file" and present.get(s) and isOn.get(s)
    and agentsOf.get(s).contains(activeAgent) and not(listed.get(activeAgent).exists(e => e._1 == s))
  // A collaborator changed a file skill: assigned and on, but not listed until approved again.
  val w_unapprovedHidden = not(SKILLS.exists(s => hiddenFileSkill(s) and approved.get(s) != ver.get(s) and claimed.get(s) == ver.get(s)))
  // Content changed behind the stored hash: the stored hash still matches the approval, the content doesn't.
  val w_tamperHidden = not(SKILLS.exists(s => hiddenFileSkill(s) and claimed.get(s) == approved.get(s) and ver.get(s) != approved.get(s)))
  // An assigned file skill is hidden by a personal skill with the same name that is not assigned to that agent.
  val w_hiddenByUnassignedWinner = not(busy and AGENTS.exists(b => SKILLS.exists(s => SKILLS.exists(t =>
    scopeOf(s) == "file" and scopeOf(t) == "personal" and name.get(s) == name.get(t)
    and usable(s) and usable(t) and agentsOf.get(s).contains(b) and not(agentsOf.get(t).contains(b))
    and not(listed.get(b).exists(e => e._1 == s)) and winnersAtStart.contains((t, ver.get(t)))))))
  // A skill the user invoked in an earlier turn is re-added although the model may not invoke it.
  val w_userStickyNextTurn = not(injected.get(activeAgent).exists(e => not(invoked.contains(e)) and notModelAtStart.contains(e._1)))
  // A skill loaded in an earlier turn comes back without a new load.
  val w_stickyInjected = not(AGENTS.exists(b => injected.get(b).exists(e => not(invoked.contains(e)) and listed.get(b).contains(e))))
  // An agent reads a skill the user invoked for it with /name although it is not assigned to it.
  val w_readInvokedUnassigned = not(loads.exists(l => not(agentsOf.get(l._2).contains(l._1))
    and invoked.exists(e => e._1 == l._2) and l._1 == activeAgent))
  // A plugin update gave the built-in a name another skill already has.
  val w_builtinClash = not(SKILLS.exists(s => s != 0 and present.get(s) and name.get(s) == name.get(0)))
}
