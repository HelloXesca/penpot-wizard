// SRS-37 FR-13: a page that is read in parts. Five entries (layers, layers of components, colours) of sizes 1 to 8;
// one result holds at most LIMIT. An entry that is larger than one result is given short (size 1).
// Each G_ constant is one rule of the SRS. Switched off, it gives a mutant that must break the invariant beside it.
module srs37_page_base {
  const G_CAP: bool     // FR-13.1 a result is never larger than the limit
  const G_FLAG: bool    // FR-13.2 a cut result says so
  const G_NEXT: bool    // FR-13.2 the next part starts where the last one ended
  const G_SHORT: bool   // FR-13.3 an entry larger than one result is given short, not left out

  pure val LIMIT = 6
  pure val MAX_SIZE = 8   // larger than LIMIT
  pure val N = 5

  var sizes: int -> int
  var from: int                 // the first entry of the next part, counted from 1
  var given: int -> int         // how many times each entry was given
  var result: { used: int, truncated: bool, left: bool }
  var done: bool
  var saw: { cut: bool, whole: bool, short: bool }

  def sizeOf(i: int): int = if (sizes.get(i) > LIMIT) 1 else sizes.get(i)
  def sumTo(a: int, b: int): int = a.to(b).fold(0, (s, i) => s + sizeOf(i))
  // last entry that still fits; one entry always fits, because of sizeOf
  def lastFit: int = from.to(N).filter(b => not(G_CAP) or sumTo(from, b) <= LIMIT).fold(from, (m, b) => if (b > m) b else m)

  action init = {
    nondet s = 1.to(N).setOfMaps(1.to(MAX_SIZE)).oneOf()
    all {
      sizes' = s, from' = 1, given' = 1.to(N).mapBy(_ => 0), done' = false,
      result' = { used: 0, truncated: false, left: false }, saw' = { cut: false, whole: false, short: false },
    }
  }

  action readPart = {
    val b = lastFit
    val out = from.to(b).filter(i => G_SHORT or sizes.get(i) <= LIMIT)
    val now = given.keys().mapBy(i => if (out.contains(i)) given.get(i) + 1 else given.get(i))
    all {
      not(done),
      given' = now,
      result' = { used: out.fold(0, (s, i) => s + sizeOf(i)), truncated: G_FLAG and b < N, left: now.keys().exists(i => now.get(i) == 0) },
      from' = if (G_NEXT) b + 1 else b, done' = (b == N), sizes' = sizes,
      saw' = { cut: saw.cut or b < N, whole: saw.whole or (from == 1 and b == N), short: saw.short or out.exists(i => sizes.get(i) > LIMIT) },
    }
  }

  action stay = all { done, sizes' = sizes, from' = from, given' = given, result' = result, done' = done, saw' = saw }
  action step = any { readPart, stay }

  // FR-13.1
  val within_limit = result.used <= LIMIT
  // FR-13.2: "cut" is said exactly when some entry was not given yet
  val cut_is_said = result.truncated == result.left
  // FR-13.2: on a page that does not change, no entry is given twice
  val never_twice = 1.to(N).forall(i => given.get(i) <= 1)
  // FR-13.2, FR-13.3: after the last part every entry was given
  val nothing_lost = done implies 1.to(N).forall(i => given.get(i) >= 1)

  val all_inv = and { within_limit, cut_is_said, never_twice, nothing_lost }

  // witnesses: each must be violated, which shows that the state is reached
  val w_cut_to_end = not(saw.cut and done)   // a page read in several parts to its end
  val w_whole = not(saw.whole)               // a page that fits in one result
  val w_short = not(saw.short)               // an entry that was given short
}

module srs37_page_read {
  import srs37_page_base(G_CAP = true, G_FLAG = true, G_NEXT = true, G_SHORT = true).*
}
module mut_no_cap { // within_limit
  import srs37_page_base(G_CAP = false, G_FLAG = true, G_NEXT = true, G_SHORT = true).*
}
module mut_silent_cut { // cut_is_said
  import srs37_page_base(G_CAP = true, G_FLAG = false, G_NEXT = true, G_SHORT = true).*
}
module mut_overlap { // never_twice
  import srs37_page_base(G_CAP = true, G_FLAG = true, G_NEXT = false, G_SHORT = true).*
}
module mut_left_out { // nothing_lost
  import srs37_page_base(G_CAP = true, G_FLAG = true, G_NEXT = true, G_SHORT = false).*
}
