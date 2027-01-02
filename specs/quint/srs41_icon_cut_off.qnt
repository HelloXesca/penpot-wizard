// SRS-41: one small mark (an icon, or a button with a label) on a screen, along one axis. It may lie in a card, in a row of
// equal marks, and in a board inside the screen that may clip. `check` is the new part of check-layout. Each G_ constant is
// one rule of the SRS. Switched off, it gives a mutant that must break the invariant beside it.
module srs41_base {
  const G_INNER: bool   // FR-1.2 every clipping board around the mark counts, not only the screen
  const G_SOME: bool    // FR-1.3 a mark that is wholly outside is not "cut off"
  const G_PART: bool    // FR-1.3 a loss of less than 10% is quiet
  const G_CLIP: bool    // FR-2.1 a board that does not clip cuts nothing off
  const G_PAINT: bool   // FR-2.2 only what is painted counts: no shadow, no empty margin
  const G_SIZE: bool    // FR-2.3 large groups are quiet
  const G_PLAIN: bool   // FR-2.4 one plain shape is quiet
  const G_FAINT: bool   // FR-2.4 faint marks are quiet
  const G_TEXT: bool    // FR-2.5 a board without a text beside the mark is a drawing: quiet
  const G_ROW: bool     // FR-2.6 the end of a row of equal marks is quiet
  const G_CARD: bool    // FR-2.6 a mark in a card that is cut itself is quiet
  const G_ONCE: bool    // FR-3.2 no second finding when SRS-5 already names the label
  const G_WARN: bool    // FR-3.1 a warning, never an error

  pure val SCREEN = { a: 0, b: 40 }
  pure val SMALL = 20        // the largest size of a mark

  type Span = { a: int, b: int }
  // empty: what the box has on each side beside what is painted (a margin or a shadow)
  type Mark = { at: Span, empty: int, plain: bool, faint: bool, labelOut: bool, before: int, after: int }
  type Scene = { mark: Mark, inner: Span, clips: bool, text: bool, inCard: bool, card: Span }

  pure def max(x: int, y: int): int = if (x > y) x else y
  pure def min(x: int, y: int): int = if (x < y) x else y
  pure def meet(p: Span, q: Span): Span = { a: max(p.a, q.a), b: min(p.b, q.b) }
  pure def len(p: Span): int = max(0, p.b - p.a)
  pure def within(p: Span, q: Span): bool = q.a <= p.a and p.b <= q.b

  // what can be seen of the board's inside
  pure def area(s: Scene): Span = if (s.clips) meet(SCREEN, s.inner) else SCREEN

  // --- the check, with its guards
  pure def checked(s: Scene): { found: bool, error: bool } = {
    val m = s.mark
    val zone = if (not(G_INNER)) SCREEN else if (s.clips or not(G_CLIP)) meet(SCREEN, s.inner) else SCREEN
    val box = if (G_PAINT) m.at else { a: m.at.a - m.empty, b: m.at.b + m.empty }
    val seen = len(meet(box, zone))
    val cut = (if (G_PART) 10 * seen < 9 * len(box) else seen < len(box)) and (not(G_SOME) or seen > 0)
    val rowEnd = or { m.at.b > zone.b and m.before >= 3, m.at.a < zone.a and m.after >= 3 }
    val cardCut = s.inCard and not(within(s.card, zone))
    {
      found: and {
        cut,
        not(G_SIZE) or len(m.at) <= SMALL,
        not(G_PLAIN and m.plain),
        not(G_FAINT and m.faint),
        not(G_TEXT) or s.text,
        not(G_ROW and rowEnd),
        not(G_CARD and cardCut),
        not(G_ONCE and m.labelOut),
      },
      error: not(G_WARN) and 2 * seen < len(box),
    }
  }

  var scene: Scene
  var result: { found: bool, error: bool }

  action look(s: Scene): bool = all { scene' = s, result' = checked(s) }

  // any scene; the mark lies in the card, if there is one
  action draw = {
    nondet a = (-20).to(45).oneOf()
    nondet w = 4.to(30).oneOf()
    nondet empty = 0.to(6).oneOf()
    nondet kind = 0.to(9).oneOf()          // 0 plain, 1 faint, 2 label named by SRS-5, else an ordinary mark
    nondet before = 0.to(4).oneOf()
    nondet after = 0.to(4).oneOf()
    nondet ia = 0.to(10).oneOf()
    nondet ib = 25.to(40).oneOf()
    nondet flags = 0.to(9).oneOf()         // 0 the inner board does not clip, 1 no text beside the mark
    nondet card = 0.to(12).oneOf()         // 0 to 6: no card; else its margin around the mark
    look({
      mark: { at: { a: a, b: a + w }, empty: empty, plain: kind == 0, faint: kind == 1, labelOut: kind == 2, before: before, after: after },
      inner: { a: ia, b: ib }, clips: flags != 0, text: flags != 1,
      inCard: card > 6, card: { a: a - card, b: a + w + card },
    })
  }

  // the agent follows the advice: it moves the mark inside (with what lies behind it, which the scene does not hold)
  action repair = all {
    result.found, len(scene.mark.at) <= len(area(scene)),
    look({ ...scene, inCard: false, mark: { ...scene.mark, at: { a: area(scene).a, b: area(scene).a + len(scene.mark.at) } } }),
  }

  action init = draw
  action step = any { draw, repair }

  // --- what must hold, said about the scene and not about the steps of the check
  val m = scene.mark
  val seen = len(meet(m.at, area(scene)))
  val lost = seen > 0 and 10 * seen < 9 * len(m.at)
  val endOfRow = or { m.at.b > area(scene).b and m.before >= 3, m.at.a < area(scene).a and m.after >= 3 }
  val cardIsCut = scene.inCard and not(within(scene.card, area(scene)))
  val ordinary = and { len(m.at) <= SMALL, not(m.plain), not(m.faint), not(m.labelOut), scene.text, not(endOfRow), not(cardIsCut) }

  // FR-1.1 to FR-1.3: the case of §1, also when a board inside the screen cuts
  val cut_is_found = (ordinary and lost) implies result.found
  // FR-1.3, FR-2.1, FR-2.2
  val whole_is_quiet = within(m.at, area(scene)) implies not(result.found)
  // FR-1.3
  val little_is_quiet = (10 * seen >= 9 * len(m.at)) implies not(result.found)
  val gone_is_quiet = (seen == 0) implies not(result.found)
  // FR-2.3
  val large_is_quiet = (len(m.at) > SMALL) implies not(result.found)
  // FR-2.4, FR-2.5
  val decoration_is_quiet = (m.plain or m.faint or not(scene.text)) implies not(result.found)
  // FR-2.6
  val scroll_is_quiet = (endOfRow or cardIsCut) implies not(result.found)
  // FR-3.2
  val one_finding = m.labelOut implies not(result.found)
  // FR-3.1
  val only_warnings = not(result.error)

  val all_inv = and {
    cut_is_found, whole_is_quiet, little_is_quiet, gone_is_quiet, large_is_quiet, decoration_is_quiet, scroll_is_quiet, one_finding, only_warnings,
  }

  // witnesses: each must be violated, which shows that the state is reached
  val w_case = not(result.found and within(m.at, SCREEN))               // cut by the board inside, as in the saved pages
  val w_screen = not(result.found and not(within(m.at, SCREEN)))        // cut by the screen itself
  val w_row = not(endOfRow and lost and m.at.b > area(scene).b and not(cardIsCut) and len(m.at) <= SMALL)
  val w_card = not(cardIsCut and lost and not(endOfRow) and len(m.at) <= SMALL)
}

module srs41_icon_cut_off {
  import srs41_base(G_INNER = true, G_SOME = true, G_PART = true, G_CLIP = true, G_PAINT = true, G_SIZE = true, G_PLAIN = true, G_FAINT = true, G_TEXT = true, G_ROW = true, G_CARD = true, G_ONCE = true, G_WARN = true).*
}
module mut_inner { // cut_is_found
  import srs41_base(G_INNER = false, G_SOME = true, G_PART = true, G_CLIP = true, G_PAINT = true, G_SIZE = true, G_PLAIN = true, G_FAINT = true, G_TEXT = true, G_ROW = true, G_CARD = true, G_ONCE = true, G_WARN = true).*
}
module mut_some { // gone_is_quiet
  import srs41_base(G_INNER = true, G_SOME = false, G_PART = true, G_CLIP = true, G_PAINT = true, G_SIZE = true, G_PLAIN = true, G_FAINT = true, G_TEXT = true, G_ROW = true, G_CARD = true, G_ONCE = true, G_WARN = true).*
}
module mut_part { // little_is_quiet
  import srs41_base(G_INNER = true, G_SOME = true, G_PART = false, G_CLIP = true, G_PAINT = true, G_SIZE = true, G_PLAIN = true, G_FAINT = true, G_TEXT = true, G_ROW = true, G_CARD = true, G_ONCE = true, G_WARN = true).*
}
module mut_clip { // whole_is_quiet
  import srs41_base(G_INNER = true, G_SOME = true, G_PART = true, G_CLIP = false, G_PAINT = true, G_SIZE = true, G_PLAIN = true, G_FAINT = true, G_TEXT = true, G_ROW = true, G_CARD = true, G_ONCE = true, G_WARN = true).*
}
module mut_paint { // whole_is_quiet
  import srs41_base(G_INNER = true, G_SOME = true, G_PART = true, G_CLIP = true, G_PAINT = false, G_SIZE = true, G_PLAIN = true, G_FAINT = true, G_TEXT = true, G_ROW = true, G_CARD = true, G_ONCE = true, G_WARN = true).*
}
module mut_size { // large_is_quiet
  import srs41_base(G_INNER = true, G_SOME = true, G_PART = true, G_CLIP = true, G_PAINT = true, G_SIZE = false, G_PLAIN = true, G_FAINT = true, G_TEXT = true, G_ROW = true, G_CARD = true, G_ONCE = true, G_WARN = true).*
}
module mut_plain { // decoration_is_quiet
  import srs41_base(G_INNER = true, G_SOME = true, G_PART = true, G_CLIP = true, G_PAINT = true, G_SIZE = true, G_PLAIN = false, G_FAINT = true, G_TEXT = true, G_ROW = true, G_CARD = true, G_ONCE = true, G_WARN = true).*
}
module mut_faint { // decoration_is_quiet
  import srs41_base(G_INNER = true, G_SOME = true, G_PART = true, G_CLIP = true, G_PAINT = true, G_SIZE = true, G_PLAIN = true, G_FAINT = false, G_TEXT = true, G_ROW = true, G_CARD = true, G_ONCE = true, G_WARN = true).*
}
module mut_text { // decoration_is_quiet
  import srs41_base(G_INNER = true, G_SOME = true, G_PART = true, G_CLIP = true, G_PAINT = true, G_SIZE = true, G_PLAIN = true, G_FAINT = true, G_TEXT = false, G_ROW = true, G_CARD = true, G_ONCE = true, G_WARN = true).*
}
module mut_row { // scroll_is_quiet
  import srs41_base(G_INNER = true, G_SOME = true, G_PART = true, G_CLIP = true, G_PAINT = true, G_SIZE = true, G_PLAIN = true, G_FAINT = true, G_TEXT = true, G_ROW = false, G_CARD = true, G_ONCE = true, G_WARN = true).*
}
module mut_card { // scroll_is_quiet
  import srs41_base(G_INNER = true, G_SOME = true, G_PART = true, G_CLIP = true, G_PAINT = true, G_SIZE = true, G_PLAIN = true, G_FAINT = true, G_TEXT = true, G_ROW = true, G_CARD = false, G_ONCE = true, G_WARN = true).*
}
module mut_once { // one_finding
  import srs41_base(G_INNER = true, G_SOME = true, G_PART = true, G_CLIP = true, G_PAINT = true, G_SIZE = true, G_PLAIN = true, G_FAINT = true, G_TEXT = true, G_ROW = true, G_CARD = true, G_ONCE = false, G_WARN = true).*
}
module mut_warn { // only_warnings
  import srs41_base(G_INNER = true, G_SOME = true, G_PART = true, G_CLIP = true, G_PAINT = true, G_SIZE = true, G_PLAIN = true, G_FAINT = true, G_TEXT = true, G_ROW = true, G_CARD = true, G_ONCE = true, G_WARN = false).*
}
