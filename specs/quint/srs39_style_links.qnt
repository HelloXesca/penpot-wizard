// SRS-39: texts whose text style of a connected library was saved under the open file. Three texts, a read of Penpot's
// file data that can be cut off, a repair by a click, and a user who goes on working. Each G_ constant is one rule of
// the SRS. Switched off, it gives a mutant that must break the invariant beside it.
module srs39_base {
  const G_NEW: bool       // FR-1.1, FR-1.2 no way of the plugin makes a new wrong link
  const G_ONLY: bool      // FR-2.1 only a wrong link is reported, never a text that only looks like the style
  const G_COMPLETE: bool  // FR-2.2 "none found" only after everything was read
  const G_CLICK: bool     // FR-3.1 nothing is repaired without a click
  const G_FRESH: bool     // FR-3.2 a text that changed after the read is left alone
  const G_LOOK: bool      // FR-3.3 a text that would look different is repaired only when the user chose it
  const G_READBACK: bool  // FR-3.4 "repaired" is said only for what the data show as right

  pure val TEXTS = 1.to(3)
  pure val MAX_VER = 3

  // link: "none" (a text without a style), "wrong", "right". same: it has the values that the style has now
  type Text = { link: str, same: bool, ver: int }

  var texts: int -> Text
  var read: int -> Text
  var got: Set[int]            // the texts that the last read reached
  var words: str               // "", "some", "none found", "not complete"
  var report: Set[int]
  var chosen: Set[int]         // texts that change their look and that the user ticked
  var clicked: bool
  var repaired: Set[int]       // what the plugin says it repaired
  var faults: Set[str]
  var ticked: bool             // a text whose look changes was repaired because the user ticked it

  def found(r: int -> Text, g: Set[int]): Set[int] =
    g.filter(i => r.get(i).link == "wrong" or (not(G_ONLY) and r.get(i).link == "none" and r.get(i).same))

  action init = {
    nondet l = TEXTS.setOfMaps(Set("none", "wrong", "right")).oneOf()
    nondet s = TEXTS.setOfMaps(Set(true, false)).oneOf()
    val t = TEXTS.mapBy(i => { link: l.get(i), same: s.get(i), ver: 0 })
    all {
      texts' = t, read' = t, got' = Set(), words' = "", report' = Set(), chosen' = Set(), clicked' = false,
      repaired' = Set(), faults' = Set(), ticked' = false,
    }
  }

  action check = {
    nondet g = TEXTS.powerset().oneOf()
    val f = found(texts, g)
    all {
      read' = texts, got' = g, report' = f,
      words' = if (f != Set()) "some" else if (g == TEXTS or not(G_COMPLETE)) "none found" else "not complete",
      faults' = faults, ticked' = ticked,
      texts' = texts, chosen' = Set(), clicked' = false, repaired' = Set(),
    }
  }

  action choose(i: int): bool = all {
    report.contains(i), not(read.get(i).same), chosen' = chosen.union(Set(i)),
    texts' = texts, read' = read, got' = got, words' = words, report' = report, clicked' = clicked, repaired' = repaired, faults' = faults, ticked' = ticked,
  }

  action click = all {
    report != Set(), not(clicked), clicked' = true,
    texts' = texts, read' = read, got' = got, words' = words, report' = report, chosen' = chosen, repaired' = repaired, faults' = faults, ticked' = ticked,
  }

  // Penpot can ignore a write; `took` are the texts where it did not
  action repair = {
    val todo = report.filter(i => and {
      not(G_FRESH) or texts.get(i).ver == read.get(i).ver,
      not(G_LOOK) or read.get(i).same or chosen.contains(i),
    })
    nondet took = TEXTS.powerset().oneOf()
    val done = todo.intersect(took)
    all {
      clicked or not(G_CLICK), todo != Set(),
      texts' = texts.keys().mapBy(i => if (done.contains(i)) { link: "right", same: true, ver: texts.get(i).ver } else texts.get(i)),
      repaired' = if (G_READBACK) done else todo,
      faults' = faults
        .union(if (clicked) Set() else Set("not asked"))
        .union(if (done.exists(i => texts.get(i).ver != read.get(i).ver)) Set("edit lost") else Set())
        .union(if (done.exists(i => not(read.get(i).same) and not(chosen.contains(i)))) Set("look changed") else Set()),
      ticked' = (ticked or done.exists(i => chosen.contains(i) and not(read.get(i).same))),
      report' = Set(), clicked' = false, chosen' = Set(), read' = read, got' = got, words' = "",
    }
  }

  // the user edits a text by hand, or takes its style off
  action edit(i: int, unlink: bool): bool = all {
    texts.get(i).ver < MAX_VER,
    texts' = texts.set(i, { link: if (unlink) "none" else texts.get(i).link, same: false, ver: texts.get(i).ver + 1 }),
    read' = read, got' = got, words' = words, report' = report, chosen' = chosen, clicked' = clicked,
    repaired' = Set(), faults' = faults, ticked' = ticked,
  }

  // an agent puts the library's style on a text, by a tool or by a script
  action style(i: int): bool = {
    val after = { link: if (G_NEW) "right" else "wrong", same: true, ver: texts.get(i).ver + 1 }
    all {
      texts.get(i).ver < MAX_VER,
      texts' = texts.set(i, after),
      faults' = if (after.link == "wrong") faults.union(Set("new wrong link")) else faults,
      read' = read, got' = got, words' = words, report' = report, chosen' = chosen, clicked' = clicked, repaired' = Set(), ticked' = ticked,
    }
  }

  // the library changes the style and the user takes the update: only right links follow
  action update = all {
    texts.keys().exists(i => texts.get(i).same and texts.get(i).ver < MAX_VER and texts.get(i).link != "right"),
    texts' = texts.keys().mapBy(i => if (texts.get(i).link == "right" or texts.get(i).ver == MAX_VER) texts.get(i)
      else { link: texts.get(i).link, same: false, ver: texts.get(i).ver + 1 }),
    read' = read, got' = got, words' = words, report' = report, chosen' = chosen, clicked' = clicked, repaired' = repaired, faults' = faults, ticked' = ticked,
  }

  action step = {
    nondet i = TEXTS.oneOf()
    nondet b = Set(true, false).oneOf()
    any { check, choose(i), click, repair, edit(i, b), style(i), update }
  }

  // FR-1.1, FR-1.2
  val no_new_wrong = not(faults.contains("new wrong link"))
  // FR-2.1
  val only_wrong_links = report.forall(i => read.get(i).link == "wrong")
  // FR-2.2
  val no_empty_promise = words == "none found" implies got == TEXTS
  // FR-3.1
  val user_asked = not(faults.contains("not asked"))
  // FR-3.2
  val edits_kept = not(faults.contains("edit lost"))
  // FR-3.3
  val look_kept = not(faults.contains("look changed"))
  // FR-3.4
  val repaired_is_right = repaired.forall(i => texts.get(i).link == "right")

  val all_inv = and { no_new_wrong, only_wrong_links, no_empty_promise, user_asked, edits_kept, look_kept, repaired_is_right }

  // witnesses: each must be violated, which shows that the state is reached
  val w_repaired = not(repaired.size() == 2)
  val w_chosen = not(ticked)
  val w_not_complete = words != "not complete"
  val w_none_found = words != "none found"
}

module srs39_style_links {
  import srs39_base(G_NEW = true, G_ONLY = true, G_COMPLETE = true, G_CLICK = true, G_FRESH = true, G_LOOK = true, G_READBACK = true).*
}
module mut_new { // no_new_wrong
  import srs39_base(G_NEW = false, G_ONLY = true, G_COMPLETE = true, G_CLICK = true, G_FRESH = true, G_LOOK = true, G_READBACK = true).*
}
module mut_only { // only_wrong_links
  import srs39_base(G_NEW = true, G_ONLY = false, G_COMPLETE = true, G_CLICK = true, G_FRESH = true, G_LOOK = true, G_READBACK = true).*
}
module mut_complete { // no_empty_promise
  import srs39_base(G_NEW = true, G_ONLY = true, G_COMPLETE = false, G_CLICK = true, G_FRESH = true, G_LOOK = true, G_READBACK = true).*
}
module mut_click { // user_asked
  import srs39_base(G_NEW = true, G_ONLY = true, G_COMPLETE = true, G_CLICK = false, G_FRESH = true, G_LOOK = true, G_READBACK = true).*
}
module mut_fresh { // edits_kept
  import srs39_base(G_NEW = true, G_ONLY = true, G_COMPLETE = true, G_CLICK = true, G_FRESH = false, G_LOOK = true, G_READBACK = true).*
}
module mut_look { // look_kept
  import srs39_base(G_NEW = true, G_ONLY = true, G_COMPLETE = true, G_CLICK = true, G_FRESH = true, G_LOOK = false, G_READBACK = true).*
}
module mut_readback { // repaired_is_right
  import srs39_base(G_NEW = true, G_ONLY = true, G_COMPLETE = true, G_CLICK = true, G_FRESH = true, G_LOOK = true, G_READBACK = false).*
}
