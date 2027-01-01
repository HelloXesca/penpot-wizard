// SRS-37 FR-1 to FR-4: switches, known faults, the stop rule, the evidence rule and the gate before a release to main.
// Three switches and four faults (two of switch 1). A fault is hidden, listed or gone (taken off the list). "present"
// says whether the code really has it. Evidence belongs to one state of the code: a change of the code voids it.
// Each G_ constant is one rule of the SRS. Switched off, it gives a mutant that must break the invariant beside it.
module srs37_faults_base {
  const G_ALONE: bool     // FR-1.3 a switch goes off alone
  const G_SAFE: bool      // FR-1.4 switching on leaves every protection in place
  const G_STOP: bool      // FR-2.1 a new fault that damages a design stops its switch
  const G_KNOWN: bool     // FR-2.2 a listed fault does not stop a switch
  const G_LIST: bool      // FR-1.2 every fault that is seen goes on the list
  const G_USER: bool      // FR-2.3 only the user starts a stopped switch again
  const G_TESTS: bool     // FR-3.1 a fault leaves the list only with passed tests
  const G_TRIES: bool     // FR-3.1 and with all the tries in real Penpot
  const G_VOID: bool      // FR-3.3 a change of the code voids the evidence
  const G_OFFKEEPS: bool  // FR-3.4 switching off takes no fault off the list
  const G_GATE: bool      // FR-4.1 only what the user said yes to goes into a release
  const G_RESET: bool     // FR-3.2 a try that meets the fault starts the count again
  const G_ALL: bool       // FR-4.1 no release without an answer for every switch
  const G_APART: bool     // FR-4.3 a release changes nothing in develop
  const G_FRESH: bool     // FR-4.2 a change of the code or of the list voids the user's answer

  pure val SWITCHES = Set(1, 2, 3)
  pure val FAULTS = Set(1, 2, 3, 4)
  pure def switchOf(k: int): int = if (k == 4) 1 else k
  pure val PROTECTIONS = Set("locks", "approval", "undo", "sandbox", "limits")
  pure val TRIES = 2       // stands for the number of FR-3.2; small, so that the runs reach it
  pure val MAX_CODE = 3

  var on: int -> bool                 // in develop
  var stopped: int -> bool            // stopped by FR-2.1, waits for the user
  var safe: Set[str]
  var fault: int -> str               // "hidden", "listed", "gone"
  var present: int -> bool
  var damages: int -> bool            // loses or silently damages a design; fixed at the start
  var unanswered: Set[int]            // new damaging faults that were seen, no answer of the user yet
  var seen: Set[int]                  // faults seen since they were last taken off the list
  var code: int -> int                // state of the code of a switch
  var proof: int -> { tests: bool, tries: int, at: int }
  var goneWith: int -> { tests: bool, tries: int, at: int, code: int }   // what it left the list with
  var answer: int -> { said: str, code: int, known: Set[int] }           // "none", "yes", "no", and what the user saw
  var main: int -> { on: bool, said: str, sawCode: int, code: int, sawKnown: Set[int], known: Set[int] }
  var last: { act: str, s: int, k: int, on: int -> bool, listed: bool, open: Set[int] }   // the last step and the state before it
  var saw: { stop: bool, again: bool, knownOn: bool, gone: bool, back: bool, mixed: bool, void: bool }

  pure val NO_PROOF = { tests: false, tries: 0, at: 0 }
  pure val NO_ANSWER = { said: "none", code: 0, known: Set() }
  pure def withCode(p: { tests: bool, tries: int, at: int }, c: int): { tests: bool, tries: int, at: int, code: int } =
    { tests: p.tests, tries: p.tries, at: p.at, code: c }
  def step_(act: str, s: int, k: int): { act: str, s: int, k: int, on: int -> bool, listed: bool, open: Set[int] } =
    { act: act, s: s, k: k, on: on, listed: fault.get(k) == "listed", open: unanswered }
  def listedOf(s: int): Set[int] = FAULTS.filter(k => switchOf(k) == s and fault.get(k) == "listed")

  action init = {
    nondet p = FAULTS.setOfMaps(Set(true, false)).oneOf()
    nondet d = FAULTS.setOfMaps(Set(true, false)).oneOf()
    nondet l = FAULTS.powerset().oneOf()
    all {
      on' = SWITCHES.mapBy(_ => false), stopped' = SWITCHES.mapBy(_ => false), safe' = PROTECTIONS,
      fault' = FAULTS.mapBy(k => if (l.contains(k)) "listed" else "hidden"),
      present' = FAULTS.mapBy(k => p.get(k) or l.contains(k)), damages' = d,
      unanswered' = Set(), seen' = l, code' = SWITCHES.mapBy(_ => 0),
      proof' = FAULTS.mapBy(_ => NO_PROOF),
      goneWith' = FAULTS.mapBy(_ => { tests: true, tries: TRIES, at: 0, code: 0 }),
      answer' = SWITCHES.mapBy(_ => NO_ANSWER),
      main' = SWITCHES.mapBy(_ => { on: false, said: "none", sawCode: 0, code: 0, sawKnown: Set(), known: Set() }),
      last' = { act: "none", s: 1, k: 1, on: SWITCHES.mapBy(_ => false), listed: false, open: Set() },
      saw' = { stop: false, again: false, knownOn: false, gone: false, back: false, mixed: false, void: false },
    }
  }

  // FR-1.1, FR-1.4. Agents may switch on what is not stopped
  action switchOn(s: int): bool = all {
    not(on.get(s)), if (G_USER) not(stopped.get(s)) else true,
    on' = on.set(s, true), stopped' = stopped.set(s, false),
    safe' = if (G_SAFE) safe else safe.exclude(Set("approval")),
    last' = step_("on", s, 1),
    unanswered' = unanswered.filter(k => switchOf(k) != s),
    saw' = { ...saw, knownOn: saw.knownOn or listedOf(s).exists(k => damages.get(k)) },
    fault' = fault, present' = present, damages' = damages, seen' = seen, code' = code, proof' = proof,
    goneWith' = goneWith, answer' = answer, main' = main,
  }

  // FR-2.3: the user starts a stopped switch again, knowing the fault, which is on the list now
  action userStartsAgain(s: int): bool = all {
    stopped.get(s),
    on' = on.set(s, true), stopped' = stopped.set(s, false),
    unanswered' = unanswered.filter(k => switchOf(k) != s),
    saw' = { ...saw, again: true },
    safe' = safe, fault' = fault, present' = present, damages' = damages, seen' = seen, code' = code, proof' = proof,
    goneWith' = goneWith, answer' = answer, main' = main, last' = step_("again", s, 1),
  }

  // FR-1.3, FR-3.4
  action switchOff(s: int): bool = all {
    on.get(s),
    on' = if (G_ALONE) on.set(s, false) else SWITCHES.mapBy(_ => false),
    last' = step_("off", s, 1),
    fault' = if (G_OFFKEEPS) fault else FAULTS.mapBy(k => if (switchOf(k) == s and fault.get(k) == "listed") "gone" else fault.get(k)),
    seen' = if (G_OFFKEEPS) seen else seen.filter(k => switchOf(k) != s),
    goneWith' = if (G_OFFKEEPS) goneWith else FAULTS.mapBy(k => if (switchOf(k) == s and fault.get(k) == "listed")
      withCode(proof.get(k), code.get(s)) else goneWith.get(k)),
    stopped' = stopped, safe' = safe, present' = present, damages' = damages, unanswered' = unanswered,
    code' = code, proof' = proof, answer' = answer, main' = main, saw' = saw,
  }

  // FR-1.2, FR-2.1, FR-2.2: somebody meets a fault of a feature that is on
  action meet(k: int): bool = {
    val s = switchOf(k)
    val isNew = fault.get(k) != "listed"
    val stop = (isNew and damages.get(k) and G_STOP) or (not(isNew) and damages.get(k) and not(G_KNOWN))
    all {
      on.get(s), present.get(k),
      on' = if (stop) on.set(s, false) else on,
      stopped' = if (stop) stopped.set(s, true) else stopped,
      unanswered' = if (isNew and damages.get(k)) unanswered.union(Set(k)) else unanswered,
      seen' = seen.union(Set(k)),
      fault' = if (G_LIST) fault.set(k, "listed") else fault,
      proof' = proof.set(k, NO_PROOF),
      answer' = if (G_FRESH and isNew) answer.set(s, NO_ANSWER) else answer,
      last' = step_("meet", s, k),
      saw' = { ...saw, stop: saw.stop or stop, back: saw.back or fault.get(k) == "gone" },
      safe' = safe, present' = present, damages' = damages, code' = code, goneWith' = goneWith, main' = main,
    }
  }

  // A repair, or any other change of the code of one switch. It may cure a fault, leave it or bring it back
  action change(s: int): bool = {
    nondet p = FAULTS.setOfMaps(Set(true, false)).oneOf()
    all {
      code.get(s) < MAX_CODE,
      present' = FAULTS.mapBy(k => if (switchOf(k) == s) p.get(k) else present.get(k)),
      code' = code.set(s, code.get(s) + 1),
      proof' = if (G_VOID) FAULTS.mapBy(k => if (switchOf(k) == s) NO_PROOF else proof.get(k)) else proof,
      answer' = if (G_FRESH) answer.set(s, NO_ANSWER) else answer,
      saw' = { ...saw, void: saw.void or FAULTS.exists(k => switchOf(k) == s and proof.get(k) != NO_PROOF) },
      on' = on, stopped' = stopped, safe' = safe, fault' = fault, damages' = damages, unanswered' = unanswered,
      seen' = seen, goneWith' = goneWith, main' = main, last' = step_("change", s, 1),
    }
  }

  // FR-3.1: the tests of a fault pass. They can also pass while the fault is still there
  action testsPass(k: int): bool = all {
    fault.get(k) == "listed",
    proof' = proof.set(k, { ...proof.get(k), tests: true, at: code.get(switchOf(k)) }),
    on' = on, stopped' = stopped, safe' = safe, fault' = fault, present' = present, damages' = damages,
    unanswered' = unanswered, seen' = seen, code' = code, goneWith' = goneWith, answer' = answer, main' = main,
    last' = step_("tests", switchOf(k), k), saw' = saw,
  }

  // FR-3.1, FR-3.2: one try in real Penpot. It may miss a fault that is still there; a try that meets it starts the
  // count again. The time of the evidence is that of its oldest try
  action tryInPenpot(k: int, met: bool): bool = all {
    fault.get(k) == "listed", proof.get(k).tries < TRIES, met implies present.get(k),
    proof' = proof.set(k, if (met and G_RESET) NO_PROOF else if (met) proof.get(k) else { ...proof.get(k), tries: proof.get(k).tries + 1,
      at: if (proof.get(k).tries == 0) code.get(switchOf(k)) else proof.get(k).at }),
    on' = on, stopped' = stopped, safe' = safe, fault' = fault, present' = present, damages' = damages,
    unanswered' = unanswered, seen' = seen, code' = code, goneWith' = goneWith, answer' = answer, main' = main,
    last' = step_(if (met) "failed" else "passed", switchOf(k), k), saw' = saw,
  }

  // FR-3.1
  action takeOffList(k: int): bool = {
    val s = switchOf(k)
    all {
      fault.get(k) == "listed", not(unanswered.contains(k)),
      if (G_TESTS) proof.get(k).tests else true,
      if (G_TRIES) proof.get(k).tries >= TRIES else true,
      fault' = fault.set(k, "gone"), seen' = seen.exclude(Set(k)),
      goneWith' = goneWith.set(k, withCode(proof.get(k), code.get(s))),
      answer' = if (G_FRESH) answer.set(s, NO_ANSWER) else answer,
      saw' = { ...saw, gone: true },
      on' = on, stopped' = stopped, safe' = safe, present' = present, damages' = damages, unanswered' = unanswered,
      code' = code, proof' = proof, main' = main, last' = step_("gone", s, k),
    }
  }

  // FR-4.1: the user decides about one feature, with its list on screen
  action decide(s: int, said: str): bool = all {
    said == "yes" implies on.get(s),
    answer' = answer.set(s, { said: said, code: code.get(s), known: listedOf(s) }),
    on' = on, stopped' = stopped, safe' = safe, fault' = fault, present' = present, damages' = damages,
    unanswered' = unanswered, seen' = seen, code' = code, proof' = proof, goneWith' = goneWith, main' = main,
    last' = step_("decide", s, 1), saw' = saw,
  }

  // FR-4.1, FR-4.3: a release needs an answer for every feature. What has no yes is off in main
  action release = all {
    if (G_ALL) SWITCHES.forall(s => answer.get(s).said != "none") else true,
    main' = SWITCHES.mapBy(s => {
      on: on.get(s) and (answer.get(s).said == "yes" or not(G_GATE)), said: answer.get(s).said,
      sawCode: answer.get(s).code, code: code.get(s), sawKnown: answer.get(s).known, known: listedOf(s),
    }),
    saw' = { ...saw, mixed: saw.mixed or (SWITCHES.exists(s => on.get(s) and answer.get(s).said == "yes")
      and SWITCHES.exists(s => on.get(s) and answer.get(s).said == "no")) },
    on' = if (G_APART) on else SWITCHES.mapBy(s => on.get(s) and answer.get(s).said == "yes"), stopped' = stopped, safe' = safe, fault' = fault, present' = present, damages' = damages,
    unanswered' = unanswered, seen' = seen, code' = code, proof' = proof, goneWith' = goneWith, answer' = answer,
    last' = step_("release", 1, 1),
  }

  action step = {
    nondet s = SWITCHES.oneOf()
    nondet k = FAULTS.oneOf()
    nondet said = Set("yes", "no").oneOf()
    nondet met = Set(true, false).oneOf()
    any {
      switchOn(s), userStartsAgain(s), switchOff(s), change(s), decide(s, said), release,
      meet(k), testsPass(k), takeOffList(k), tryInPenpot(k, met),
    }
  }

  // FR-1.3
  val off_alone = last.act == "off" implies SWITCHES.forall(x => on.get(x) == (x != last.s and last.on.get(x)))
  // FR-1.4
  val protections_stay = safe == PROTECTIONS
  // FR-2.1: while the user has not answered, a feature with a new damaging fault is off
  val new_damage_stops = unanswered.forall(k => not(on.get(switchOf(k))))
  // FR-2.2
  val known_does_not_stop = (last.act == "meet" and last.listed) implies on == last.on
  // FR-2.3: nothing but the user's own step starts a feature that waits for an answer about new damage
  val only_user_restarts = (last.act != "again") implies
    last.open.forall(k => not(on.get(switchOf(k))) or last.on.get(switchOf(k)))
  // FR-1.2
  val seen_is_listed = seen.forall(k => fault.get(k) == "listed")
  // FR-3.1 to FR-3.4: whatever is off the list went with tests and all tries, on the code it had then
  val gone_with_evidence = FAULTS.forall(k => fault.get(k) == "gone" implies and {
    goneWith.get(k).tests, goneWith.get(k).tries >= TRIES, goneWith.get(k).at == goneWith.get(k).code })
  // FR-3.2
  val failed_try_resets = last.act.in(Set("failed", "meet")) implies proof.get(last.k).tries == 0
  // FR-4.1: a release has an answer for every switch
  val release_needs_all = last.act == "release" implies SWITCHES.forall(s => main.get(s).said != "none")
  // FR-4.3
  val develop_apart = last.act == "release" implies on == last.on
  // FR-4.1: nothing is on in main without a yes
  val main_needs_yes = SWITCHES.forall(s => main.get(s).on implies main.get(s).said == "yes")
  // FR-4.2: the yes was given for this code and this list
  val yes_is_fresh = SWITCHES.forall(s => (main.get(s).on and main.get(s).said == "yes") implies and {
    main.get(s).sawCode == main.get(s).code, main.get(s).sawKnown == main.get(s).known })

  val all_inv = and { off_alone, protections_stay, new_damage_stops, known_does_not_stop, only_user_restarts,
    seen_is_listed, gone_with_evidence, failed_try_resets, release_needs_all, develop_apart, main_needs_yes, yes_is_fresh }

  // witnesses: each must be violated, which shows that the state is reached
  val w_stopped = not(saw.stop)          // a new damaging fault stopped a switch
  val w_user_again = not(saw.again)      // the user started it again
  val w_known_on = not(saw.knownOn)      // a feature was switched on with a known damaging fault
  val w_gone = not(saw.gone)             // a fault left the list
  val w_came_back = not(saw.back)        // a fault that had left the list was met again
  val w_mixed_release = not(saw.mixed)   // a release with one yes and one no
  val w_void = not(saw.void)             // a change of the code voided evidence
}

module srs37_known_faults {
  import srs37_faults_base(G_ALONE = true, G_SAFE = true, G_STOP = true, G_KNOWN = true, G_LIST = true, G_USER = true, G_TESTS = true, G_TRIES = true, G_VOID = true, G_OFFKEEPS = true, G_GATE = true, G_RESET = true, G_ALL = true, G_APART = true, G_FRESH = true).*
}
module mut_off_together { // off_alone
  import srs37_faults_base(G_ALONE = false, G_SAFE = true, G_STOP = true, G_KNOWN = true, G_LIST = true, G_USER = true, G_TESTS = true, G_TRIES = true, G_VOID = true, G_OFFKEEPS = true, G_GATE = true, G_RESET = true, G_ALL = true, G_APART = true, G_FRESH = true).*
}
module mut_lose_protection { // protections_stay
  import srs37_faults_base(G_ALONE = true, G_SAFE = false, G_STOP = true, G_KNOWN = true, G_LIST = true, G_USER = true, G_TESTS = true, G_TRIES = true, G_VOID = true, G_OFFKEEPS = true, G_GATE = true, G_RESET = true, G_ALL = true, G_APART = true, G_FRESH = true).*
}
module mut_no_stop { // new_damage_stops
  import srs37_faults_base(G_ALONE = true, G_SAFE = true, G_STOP = false, G_KNOWN = true, G_LIST = true, G_USER = true, G_TESTS = true, G_TRIES = true, G_VOID = true, G_OFFKEEPS = true, G_GATE = true, G_RESET = true, G_ALL = true, G_APART = true, G_FRESH = true).*
}
module mut_known_stops { // known_does_not_stop
  import srs37_faults_base(G_ALONE = true, G_SAFE = true, G_STOP = true, G_KNOWN = false, G_LIST = true, G_USER = true, G_TESTS = true, G_TRIES = true, G_VOID = true, G_OFFKEEPS = true, G_GATE = true, G_RESET = true, G_ALL = true, G_APART = true, G_FRESH = true).*
}
module mut_not_listed { // seen_is_listed
  import srs37_faults_base(G_ALONE = true, G_SAFE = true, G_STOP = true, G_KNOWN = true, G_LIST = false, G_USER = true, G_TESTS = true, G_TRIES = true, G_VOID = true, G_OFFKEEPS = true, G_GATE = true, G_RESET = true, G_ALL = true, G_APART = true, G_FRESH = true).*
}
module mut_anyone_restarts { // only_user_restarts
  import srs37_faults_base(G_ALONE = true, G_SAFE = true, G_STOP = true, G_KNOWN = true, G_LIST = true, G_USER = false, G_TESTS = true, G_TRIES = true, G_VOID = true, G_OFFKEEPS = true, G_GATE = true, G_RESET = true, G_ALL = true, G_APART = true, G_FRESH = true).*
}
module mut_no_tests { // gone_with_evidence
  import srs37_faults_base(G_ALONE = true, G_SAFE = true, G_STOP = true, G_KNOWN = true, G_LIST = true, G_USER = true, G_TESTS = false, G_TRIES = true, G_VOID = true, G_OFFKEEPS = true, G_GATE = true, G_RESET = true, G_ALL = true, G_APART = true, G_FRESH = true).*
}
module mut_few_tries { // gone_with_evidence
  import srs37_faults_base(G_ALONE = true, G_SAFE = true, G_STOP = true, G_KNOWN = true, G_LIST = true, G_USER = true, G_TESTS = true, G_TRIES = false, G_VOID = true, G_OFFKEEPS = true, G_GATE = true, G_RESET = true, G_ALL = true, G_APART = true, G_FRESH = true).*
}
module mut_old_evidence { // gone_with_evidence
  import srs37_faults_base(G_ALONE = true, G_SAFE = true, G_STOP = true, G_KNOWN = true, G_LIST = true, G_USER = true, G_TESTS = true, G_TRIES = true, G_VOID = false, G_OFFKEEPS = true, G_GATE = true, G_RESET = true, G_ALL = true, G_APART = true, G_FRESH = true).*
}
module mut_off_clears_list { // gone_with_evidence
  import srs37_faults_base(G_ALONE = true, G_SAFE = true, G_STOP = true, G_KNOWN = true, G_LIST = true, G_USER = true, G_TESTS = true, G_TRIES = true, G_VOID = true, G_OFFKEEPS = false, G_GATE = true, G_RESET = true, G_ALL = true, G_APART = true, G_FRESH = true).*
}
module mut_no_gate { // main_needs_yes
  import srs37_faults_base(G_ALONE = true, G_SAFE = true, G_STOP = true, G_KNOWN = true, G_LIST = true, G_USER = true, G_TESTS = true, G_TRIES = true, G_VOID = true, G_OFFKEEPS = true, G_GATE = false, G_RESET = true, G_ALL = true, G_APART = true, G_FRESH = true).*
}
module mut_keep_count { // failed_try_resets
  import srs37_faults_base(G_ALONE = true, G_SAFE = true, G_STOP = true, G_KNOWN = true, G_LIST = true, G_USER = true, G_TESTS = true, G_TRIES = true, G_VOID = true, G_OFFKEEPS = true, G_GATE = true, G_RESET = false, G_ALL = true, G_APART = true, G_FRESH = true).*
}
module mut_no_answer { // release_needs_all
  import srs37_faults_base(G_ALONE = true, G_SAFE = true, G_STOP = true, G_KNOWN = true, G_LIST = true, G_USER = true, G_TESTS = true, G_TRIES = true, G_VOID = true, G_OFFKEEPS = true, G_GATE = true, G_RESET = true, G_ALL = false, G_APART = true, G_FRESH = true).*
}
module mut_release_changes_develop { // develop_apart
  import srs37_faults_base(G_ALONE = true, G_SAFE = true, G_STOP = true, G_KNOWN = true, G_LIST = true, G_USER = true, G_TESTS = true, G_TRIES = true, G_VOID = true, G_OFFKEEPS = true, G_GATE = true, G_RESET = true, G_ALL = true, G_APART = false, G_FRESH = true).*
}
module mut_old_yes { // yes_is_fresh
  import srs37_faults_base(G_ALONE = true, G_SAFE = true, G_STOP = true, G_KNOWN = true, G_LIST = true, G_USER = true, G_TESTS = true, G_TRIES = true, G_VOID = true, G_OFFKEEPS = true, G_GATE = true, G_RESET = true, G_ALL = true, G_APART = true, G_FRESH = false).*
}
