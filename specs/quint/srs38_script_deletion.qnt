// SRS-38: what a script may delete, and what waits for the user. One object of each kind; scripts that run one after
// another, a chat tool with its card, and an answer. Each G_ constant is one rule of the SRS. Switched off, it gives a
// mutant that must break the invariant beside it.
module srs38_base {
  const G_DIRECT: bool   // FR-1.1 a script cannot remove a component, token set, theme, token or page
  const G_HOLDER: bool   // FR-1.2 nor a layer that is an original or holds one
  const G_API: bool      // FR-1.2 nor through a function of api.*
  const G_UNKNOWN: bool  // FR-1.3 nor a kind of object that the plugin does not know
  const G_RUN: bool      // FR-1.4 only what this same script made is its own
  const G_PAGE: bool     // FR-1.4 a page is never its own
  const G_CONTENT: bool  // FR-1.4 nor a layer with an original in it that the script did not make
  const G_OWNCOMP: bool  // FR-1.4 nor its own component when a foreign original lies in it
  const G_PLAIN: bool    // FR-1.5 ordinary layers are deleted as before
  const G_SAY: bool      // FR-2.2 the result names each refused deletion, also when the script hid the error
  const G_TOOL: bool     // FR-3.1 the chat tools ask for a token and for a layer that holds an original
  const G_ONCE: bool     // FR-3.2 one answer counts for one call

  pure val DIRECT = Set("component", "set", "theme", "token", "page")
  pure val OBJS = DIRECT.union(Set("holder", "unknown", "plain"))
  pure val BY_API = Set("token", "holder", "plain")   // modify-tokens-set and delete-shape are offered to scripts
  pure val RUNS = 3

  var there: str -> bool
  var made: str -> int         // the script that made it; 0: it was there before
  var nr: int
  var running: bool
  var refused: Set[str]        // in the last script
  var result: Set[str]         // what its result names
  var card: str                // the object of the waiting card, "" without one
  var yes: Set[str]            // answers that still count
  var gone: Set[{ obj: str, asked: bool, own: bool }]
  var declined: Set[str]
  var foreign: bool            // the holder has an original in it that its maker did not make
  var inComp: bool            // the component's original has such an original in it

  def own(o: str): bool = and { running, made.get(o) == nr, o != "page", o == "holder" implies not(foreign), o == "component" implies not(inComp) }
  def ownByRule(o: str): bool = and {
    if (G_RUN) made.get(o) == nr else made.get(o) > 0,
    G_PAGE implies o != "page",
    (G_CONTENT and o == "holder") implies not(foreign),
    (G_OWNCOMP and o == "component") implies not(inComp),
  }
  def blocked(o: str, api: bool): bool = {
    if (o == "plain") not(G_PLAIN)
    else if (ownByRule(o)) false
    else if (api) G_API
    else if (o == "holder") G_HOLDER
    else if (o == "unknown") G_UNKNOWN
    else G_DIRECT
  }

  action init = {
    nondet t = OBJS.setOfMaps(Set(true, false)).oneOf()
    all {
      there' = t, made' = OBJS.mapBy(_ => 0), nr' = 0, running' = false, refused' = Set(), result' = Set(),
      card' = "", yes' = Set(), gone' = Set(), declined' = Set(), foreign' = true, inComp' = false,
    }
  }

  action begin = all {
    not(running), card == "", nr < RUNS,
    nr' = nr + 1, running' = true, refused' = Set(), result' = Set(),
    there' = there, made' = made, card' = card, yes' = yes, gone' = gone, declined' = declined, foreign' = foreign, inComp' = inComp,
  }

  action make(o: str): bool = all {
    running, not(there.get(o)),
    there' = there.set(o, true), made' = made.set(o, nr),
    nr' = nr, running' = running, refused' = refused, result' = result, card' = card, yes' = yes, gone' = gone, declined' = declined, foreign' = if (o == "holder") false else foreign, inComp' = if (o == "component") false else inComp,
  }

  // the script puts an original that it did not make into the layer
  action moveIn = all {
    running, there.get("holder"), foreign' = true, inComp' = inComp,
    there' = there, made' = made, nr' = nr, running' = running, refused' = refused, result' = result, card' = card, yes' = yes, gone' = gone, declined' = declined,
  }

  // the script moves such an original into the component
  action moveInComp = all {
    running, there.get("component"), inComp' = true, foreign' = foreign,
    there' = there, made' = made, nr' = nr, running' = running, refused' = refused, result' = result, card' = card, yes' = yes, gone' = gone, declined' = declined,
  }

  action scriptDelete(o: str, api: bool): bool = all {
    running, there.get(o), api implies BY_API.contains(o),
    if (blocked(o, api)) all { refused' = refused.union(Set(o)), there' = there, gone' = gone }
    else all { refused' = refused, there' = there.set(o, false), gone' = gone.union(Set({ obj: o, asked: false, own: own(o) })) },
    made' = made, nr' = nr, running' = running, result' = result, card' = card, yes' = yes, declined' = declined, foreign' = foreign, inComp' = inComp,
  }

  action end = all {
    running, running' = false, result' = if (G_SAY) refused else Set(),
    there' = there, made' = made, nr' = nr, refused' = refused, card' = card, yes' = yes, gone' = gone, declined' = declined, foreign' = foreign, inComp' = inComp,
  }

  // a chat tool: without a card only for an ordinary layer
  action toolDelete(o: str): bool = {
    val asks = and { o != "plain", G_TOOL or not(BY_API.contains(o)), not(yes.contains(o)) }
    all {
      not(running), card == "", there.get(o), o != "unknown",
      card' = if (asks) o else "",
      there' = if (asks) there else there.set(o, false),
      gone' = if (asks) gone else gone.union(Set({ obj: o, asked: false, own: false })),
      made' = made, nr' = nr, running' = running, refused' = refused, result' = result, yes' = yes, declined' = declined, foreign' = foreign, inComp' = inComp,
    }
  }

  action answer(ok: bool): bool = all {
    card != "", card' = "",
    there' = if (ok) there.set(card, false) else there,
    gone' = if (ok) gone.union(Set({ obj: card, asked: true, own: false })) else gone,
    yes' = if (ok and not(G_ONCE)) yes.union(Set(card)) else yes,
    declined' = if (ok) declined else declined.union(Set(card)), foreign' = foreign, inComp' = inComp,
    made' = made, nr' = nr, running' = running, refused' = refused, result' = result,
  }

  // undo, or the user makes it again: it is the user's object
  action back(o: str): bool = all {
    not(running), card == "", not(there.get(o)), gone.exists(g => g.obj == o),
    there' = there.set(o, true), made' = made.set(o, 0),
    nr' = nr, running' = running, refused' = refused, result' = result, card' = card, yes' = yes, gone' = gone, declined' = declined, foreign' = foreign, inComp' = inComp,
  }

  action step = {
    nondet o = OBJS.oneOf()
    nondet b = Set(true, false).oneOf()
    any { begin, make(o), moveIn, moveInComp, scriptDelete(o, b), end, toolDelete(o), answer(b), back(o) }
  }

  // FR-1.1 to FR-1.4, FR-3.1, FR-3.2
  val no_silent_delete = gone.forall(g => g.obj == "plain" or g.asked or g.own)
  // FR-2.2
  val refusal_is_said = (not(running) and nr > 0) implies result == refused
  // FR-1.5
  val drawing_goes_on = not(refused.contains("plain"))

  val all_inv = and { no_silent_delete, refusal_is_said, drawing_goes_on }

  // witnesses: each must be violated, which shows that the state is reached
  val w_refused_then_allowed = not(result.exists(o => gone.exists(g => g.obj == o and g.asked)))
  val w_own = not(gone.exists(g => g.obj == "component" and g.own))
  val w_own_holder = not(gone.exists(g => g.obj == "holder" and g.own))
  val w_declined = not(declined.exists(o => there.get(o) and refused.contains(o)))
}

module srs38_script_deletion {
  import srs38_base(G_DIRECT = true, G_HOLDER = true, G_API = true, G_UNKNOWN = true, G_RUN = true, G_PAGE = true, G_CONTENT = true, G_OWNCOMP = true, G_PLAIN = true, G_SAY = true, G_TOOL = true, G_ONCE = true).*
}
module mut_direct { // no_silent_delete
  import srs38_base(G_DIRECT = false, G_HOLDER = true, G_API = true, G_UNKNOWN = true, G_RUN = true, G_PAGE = true, G_CONTENT = true, G_OWNCOMP = true, G_PLAIN = true, G_SAY = true, G_TOOL = true, G_ONCE = true).*
}
module mut_holder { // no_silent_delete
  import srs38_base(G_DIRECT = true, G_HOLDER = false, G_API = true, G_UNKNOWN = true, G_RUN = true, G_PAGE = true, G_CONTENT = true, G_OWNCOMP = true, G_PLAIN = true, G_SAY = true, G_TOOL = true, G_ONCE = true).*
}
module mut_api { // no_silent_delete
  import srs38_base(G_DIRECT = true, G_HOLDER = true, G_API = false, G_UNKNOWN = true, G_RUN = true, G_PAGE = true, G_CONTENT = true, G_OWNCOMP = true, G_PLAIN = true, G_SAY = true, G_TOOL = true, G_ONCE = true).*
}
module mut_unknown { // no_silent_delete
  import srs38_base(G_DIRECT = true, G_HOLDER = true, G_API = true, G_UNKNOWN = false, G_RUN = true, G_PAGE = true, G_CONTENT = true, G_OWNCOMP = true, G_PLAIN = true, G_SAY = true, G_TOOL = true, G_ONCE = true).*
}
module mut_run { // no_silent_delete
  import srs38_base(G_DIRECT = true, G_HOLDER = true, G_API = true, G_UNKNOWN = true, G_RUN = false, G_PAGE = true, G_CONTENT = true, G_OWNCOMP = true, G_PLAIN = true, G_SAY = true, G_TOOL = true, G_ONCE = true).*
}
module mut_plain { // drawing_goes_on
  import srs38_base(G_DIRECT = true, G_HOLDER = true, G_API = true, G_UNKNOWN = true, G_RUN = true, G_PAGE = true, G_CONTENT = true, G_OWNCOMP = true, G_PLAIN = false, G_SAY = true, G_TOOL = true, G_ONCE = true).*
}
module mut_say { // refusal_is_said
  import srs38_base(G_DIRECT = true, G_HOLDER = true, G_API = true, G_UNKNOWN = true, G_RUN = true, G_PAGE = true, G_CONTENT = true, G_OWNCOMP = true, G_PLAIN = true, G_SAY = false, G_TOOL = true, G_ONCE = true).*
}
module mut_tool { // no_silent_delete
  import srs38_base(G_DIRECT = true, G_HOLDER = true, G_API = true, G_UNKNOWN = true, G_RUN = true, G_PAGE = true, G_CONTENT = true, G_OWNCOMP = true, G_PLAIN = true, G_SAY = true, G_TOOL = false, G_ONCE = true).*
}
module mut_once { // no_silent_delete
  import srs38_base(G_DIRECT = true, G_HOLDER = true, G_API = true, G_UNKNOWN = true, G_RUN = true, G_PAGE = true, G_CONTENT = true, G_OWNCOMP = true, G_PLAIN = true, G_SAY = true, G_TOOL = true, G_ONCE = false).*
}
module mut_page { // no_silent_delete
  import srs38_base(G_DIRECT = true, G_HOLDER = true, G_API = true, G_UNKNOWN = true, G_RUN = true, G_PAGE = false, G_CONTENT = true, G_OWNCOMP = true, G_PLAIN = true, G_SAY = true, G_TOOL = true, G_ONCE = true).*
}
module mut_owncomp { // no_silent_delete
  import srs38_base(G_DIRECT = true, G_HOLDER = true, G_API = true, G_UNKNOWN = true, G_RUN = true, G_PAGE = true, G_CONTENT = true, G_OWNCOMP = false, G_PLAIN = true, G_SAY = true, G_TOOL = true, G_ONCE = true).*
}
module mut_content { // no_silent_delete
  import srs38_base(G_DIRECT = true, G_HOLDER = true, G_API = true, G_UNKNOWN = true, G_RUN = true, G_PAGE = true, G_CONTENT = false, G_OWNCOMP = true, G_PLAIN = true, G_SAY = true, G_TOOL = true, G_ONCE = true).*
}
