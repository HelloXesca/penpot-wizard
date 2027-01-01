// SRS-40: one text whose box grows with its words, or is fixed. An agent changes its look by a tool or by a script, and
// may resize it; the user works by hand between turns. Each G_ constant is one rule of the SRS. Switched off, it gives a
// mutant that must break the invariant beside it.
module srs40_base {
  const G_TOOL: bool    // FR-1.1, FR-1.2 after modify-text a growing box still grows with the words
  const G_KIND: bool    // FR-1.1 and it grows in the same way as before, if no width was given
  const G_WIDTH: bool   // FR-1.2 a width that was given is kept
  const G_SAID: bool    // FR-1.2 a height that was not used is said
  const G_FIXED: bool   // FR-1.3 the plugin never resizes a fixed box by itself
  const G_NOTE: bool    // FR-2.1 the result names a text that does not fit
  const G_LOST: bool    // FR-2.2 and a box that stopped growing, also when the words still fit
  const G_LINE: bool    // FR-3.2 a text that does not fit at the end of the turn is said to the user

  pure val LEN = 3        // width of the words at size 1
  pure val SIZES = 1.to(3)
  pure val SIDES = 1.to(9)

  // grow: "width" (one line), "height" (the width is kept, the words wrap), "fixed"
  type Text = { grow: str, font: int, w: int, h: int }

  pure def need(font: int, w: int): int = ((font * LEN + w - 1) / w) * font
  pure def fits(t: Text): bool = need(t.font, t.w) <= t.h
  // what Penpot does after a change of the look
  pure def laid(t: Text): Text =
    if (t.grow == "width") { ...t, w: t.font * LEN, h: t.font }
    else if (t.grow == "height") { ...t, h: need(t.font, t.w) }
    else t

  var text: Text
  var inTurn: bool
  var start: str          // how the box grew when the turn began
  var note: bool          // the last result names this text
  var line: bool          // the chat says it to the user
  var called: bool        // a call of this turn changed the text
  var byTool: bool        // the last call was modify-text
  var last: { grow: str, giveW: bool, w: int, giveH: bool, said: bool }   // the last call: the box before it, what it gave; said: the height was not used
  var moved: bool         // the plugin resized a fixed box by itself
  var saw: { repaired: bool, left: bool }

  def trouble(t: Text): bool = or { not(fits(t)), G_LOST and start != "fixed" and t.grow == "fixed" }

  action init = {
    nondet g = Set("width", "height", "fixed").oneOf()
    nondet s = SIZES.oneOf()
    nondet w = SIDES.oneOf()
    nondet h = SIDES.oneOf()
    all {
      text' = laid({ grow: g, font: s, w: w, h: h }), inTurn' = false, start' = g, note' = false, line' = false, called' = false,
      byTool' = false, last' = { grow: g, giveW: false, w: 1, giveH: false, said: false }, moved' = false, saw' = { repaired: false, left: false },
    }
  }

  action begin = all {
    not(inTurn), inTurn' = true, start' = text.grow, note' = false, line' = false, called' = false, byTool' = false,
    text' = text, last' = { grow: text.grow, giveW: false, w: 1, giveH: false, said: false }, moved' = moved, saw' = saw,
  }

  action after(t: Text, tool: bool, giveW: bool, w: int, giveH: bool): bool = all {
    inTurn, text' = t, called' = true, note' = (G_NOTE and trouble(t)), byTool' = tool, last' = { grow: text.grow, giveW: giveW, w: w, giveH: giveH, said: G_SAID and giveH and text.grow != "fixed" },
    saw' = { ...saw, repaired: saw.repaired or (note and not(trouble(t))) },
    inTurn' = inTurn, start' = start, line' = line,
  }

  // modify-text: a size, and a width or a height that the agent may give too
  action tool(s: int, w: int, h: int, giveW: bool, giveH: bool): bool = {
    val asked = { ...text, font: s, w: if (giveW) w else text.w, h: if (giveH) h else text.h }
    val t =
      if (text.grow == "fixed") (if (G_FIXED) asked else { ...asked, h: need(s, asked.w) })
      else if (not(G_TOOL) and (giveW or giveH)) { ...asked, grow: "fixed" }
      else laid({ ...text, font: s, w: if (giveW and G_WIDTH) w else text.w, grow: if (giveW or not(G_KIND)) "height" else text.grow })
    all { after(t, true, giveW, w, giveH), moved' = (moved or (text.grow == "fixed" and t.h != asked.h)) }
  }

  // a script: resize() makes the box fixed, and the agent may set how it grows again
  action script(s: int, w: int, h: int, resize: bool, g: str): bool = {
    val sized = laid({ ...text, font: s })
    val t = if (resize) { grow: "fixed", font: s, w: w, h: h } else if (text.grow == "fixed") laid({ ...sized, grow: g }) else sized
    all { after(t, false, false, 1, false), moved' = moved }
  }

  action end = all {
    inTurn, inTurn' = false, line' = (G_LINE and called and not(fits(text))), saw' = { ...saw, left: saw.left or (called and not(fits(text))) },
    text' = text, start' = start, note' = note, called' = called, byTool' = byTool, last' = last, moved' = moved,
  }

  action step = {
    nondet s = SIZES.oneOf()
    nondet w = SIDES.oneOf()
    nondet h = SIDES.oneOf()
    nondet a = Set(true, false).oneOf()
    nondet b = Set(true, false).oneOf()
    nondet g = Set("width", "height", "fixed").oneOf()
    any { begin, tool(s, w, h, a, b), script(s, w, h, a, g), end }
  }

  // FR-1.1, FR-1.2
  val tool_keeps_growing = (byTool and last.grow != "fixed") implies (text.grow != "fixed" and fits(text))
  // FR-1.1, FR-1.2: one line stays one line; only a given width makes it a box that grows in height
  val same_way = (byTool and last.grow != "fixed") implies text.grow == (if (last.giveW) "height" else last.grow)
  // FR-1.2
  val width_is_kept = (byTool and last.grow != "fixed" and last.giveW) implies text.w == last.w
  // FR-1.2
  val height_is_said = (byTool and last.grow != "fixed") implies last.said == last.giveH
  // FR-1.3
  val fixed_is_left = not(moved)
  // FR-2.1, FR-2.2: between two calls of a turn, a text that does not fit or stopped growing is named
  val is_named = (inTurn and called) implies
    ((not(fits(text)) or (start != "fixed" and text.grow == "fixed")) implies note)
  // FR-3.2
  val user_knows = (not(inTurn) and called and not(fits(text))) implies line

  val all_inv = and { tool_keeps_growing, same_way, width_is_kept, height_is_said, fixed_is_left, is_named, user_knows }

  // witnesses: each must be violated, which shows that the state is reached
  val w_repaired = not(saw.repaired)   // named, and then put right in the same turn
  val w_left = not(saw.left)           // still there at the end
  val w_case = not(inTurn and start == "width" and text.grow == "fixed" and not(fits(text)) and not(byTool))
}

module srs40_text_box {
  import srs40_base(G_TOOL = true, G_KIND = true, G_WIDTH = true, G_SAID = true, G_FIXED = true, G_NOTE = true, G_LOST = true, G_LINE = true).*
}
module mut_tool { // tool_keeps_growing
  import srs40_base(G_TOOL = false, G_KIND = true, G_WIDTH = true, G_SAID = true, G_FIXED = true, G_NOTE = true, G_LOST = true, G_LINE = true).*
}
module mut_kind { // same_way
  import srs40_base(G_TOOL = true, G_KIND = false, G_WIDTH = true, G_SAID = true, G_FIXED = true, G_NOTE = true, G_LOST = true, G_LINE = true).*
}
module mut_width { // width_is_kept
  import srs40_base(G_TOOL = true, G_KIND = true, G_WIDTH = false, G_SAID = true, G_FIXED = true, G_NOTE = true, G_LOST = true, G_LINE = true).*
}
module mut_said { // height_is_said
  import srs40_base(G_TOOL = true, G_KIND = true, G_WIDTH = true, G_SAID = false, G_FIXED = true, G_NOTE = true, G_LOST = true, G_LINE = true).*
}
module mut_fixed { // fixed_is_left
  import srs40_base(G_TOOL = true, G_KIND = true, G_WIDTH = true, G_SAID = true, G_FIXED = false, G_NOTE = true, G_LOST = true, G_LINE = true).*
}
module mut_note { // is_named
  import srs40_base(G_TOOL = true, G_KIND = true, G_WIDTH = true, G_SAID = true, G_FIXED = true, G_NOTE = false, G_LOST = true, G_LINE = true).*
}
module mut_lost { // is_named
  import srs40_base(G_TOOL = true, G_KIND = true, G_WIDTH = true, G_SAID = true, G_FIXED = true, G_NOTE = true, G_LOST = false, G_LINE = true).*
}
module mut_line { // user_knows
  import srs40_base(G_TOOL = true, G_KIND = true, G_WIDTH = true, G_SAID = true, G_FIXED = true, G_NOTE = true, G_LOST = true, G_LINE = false).*
}
