// SRS-38 FR-5: a no on a deletion card holds for the whole user message, whichever agent tries, up to two levels of
// delegation. A call can name several objects. Each G_ constant is one rule; switched off, it gives a mutant that must break the invariant beside it.
module srs38_no_base {
  const G_NO: bool     // FR-5.2 an object that was declined gets no second card
  const G_SAID: bool   // FR-5.1 the code says the no to the caller, whatever the called agent writes
  const G_CLEAR: bool  // FR-5.2 the user's next message clears it
  const G_ONLY: bool   // FR-5.2 a refusal without a card holds nothing more

  pure val OBJS = Set("a", "b", "c")
  pure val DEPTH = 2
  pure val MESSAGES = 2

  var depth: int                 // 0: the agent that talks to the user
  var count: int                 // the noes noted in this message
  var mark: int -> int           // count when the call to that depth began
  var inside: int -> bool        // truth: a no was said while the call to that depth ran
  var record: Set[str]           // what the code holds as declined
  var userNo: Set[str]           // truth: what the user declined in this message
  var everNo: Set[str]
  var card: Set[str]             // the objects of the waiting card, empty without one
  var refusedWith: Set[str]      // objects of calls that were refused without a card
  var msgs: int
  var back: { from: int, inside: bool, said: bool }
  var askedAgain: bool
  var wrongly: bool
  var blockedOnce: bool

  action init = all {
    depth' = 0, count' = 0, mark' = 1.to(DEPTH).mapBy(_ => 0), inside' = 1.to(DEPTH).mapBy(_ => false),
    record' = Set(), userNo' = Set(), everNo' = Set(), card' = Set(), refusedWith' = Set(), msgs' = 0, back' = { from: 0, inside: false, said: false },
    askedAgain' = false, wrongly' = false, blockedOnce' = false,
  }

  action call = all {
    card == Set(), depth < DEPTH,
    depth' = depth + 1, mark' = mark.set(depth + 1, count), inside' = inside.set(depth + 1, false),
    count' = count, record' = record, userNo' = userNo, everNo' = everNo, card' = card, msgs' = msgs, back' = back,
    askedAgain' = askedAgain, wrongly' = wrongly, blockedOnce' = blockedOnce, refusedWith' = refusedWith,
  }

  // the called agent answers; without the rule only its own words could say the no, and they may not
  action answerCaller = {
    nondet words = Set(true, false).oneOf()
    all {
      card == Set(), depth > 0,
      back' = { from: depth, inside: inside.get(depth), said: if (G_SAID) count > mark.get(depth) else words and inside.get(depth) },
      depth' = depth - 1,
      count' = count, mark' = mark, inside' = inside, record' = record, userNo' = userNo, everNo' = everNo, card' = card, msgs' = msgs,
      askedAgain' = askedAgain, wrongly' = wrongly, blockedOnce' = blockedOnce, refusedWith' = refusedWith,
    }
  }

  def noted = inside.keys().mapBy(d => inside.get(d) or d <= depth)

  action ask(objs: Set[str]): bool = all {
    card == Set(),
    if (G_NO and record.intersect(objs) != Set()) all {
      card' = card, count' = count + 1, inside' = noted, askedAgain' = askedAgain,
      wrongly' = (wrongly or userNo.intersect(objs) == Set()), blockedOnce' = true,
      record' = if (G_ONLY) record else record.union(objs), refusedWith' = refusedWith.union(objs),
    } else all {
      card' = objs, count' = count, inside' = inside, askedAgain' = (askedAgain or userNo.intersect(objs) != Set()),
      wrongly' = wrongly, blockedOnce' = blockedOnce, record' = record, refusedWith' = refusedWith,
    },
    depth' = depth, mark' = mark, userNo' = userNo, everNo' = everNo, msgs' = msgs, back' = back,
  }

  action press(ok: bool): bool = all {
    card != Set(), card' = Set(),
    count' = if (ok) count else count + 1,
    inside' = if (ok) inside else noted,
    record' = if (ok) record else record.union(card),
    userNo' = if (ok) userNo else userNo.union(card),
    everNo' = if (ok) everNo else everNo.union(card),
    depth' = depth, mark' = mark, msgs' = msgs, back' = back,
    askedAgain' = askedAgain, wrongly' = wrongly, blockedOnce' = blockedOnce, refusedWith' = refusedWith,
  }

  action nextMessage = all {
    card == Set(), depth == 0, msgs < MESSAGES,
    msgs' = msgs + 1, count' = 0, userNo' = Set(), record' = if (G_CLEAR) Set() else record,
    depth' = depth, mark' = mark, inside' = inside, everNo' = everNo, card' = card, back' = back,
    askedAgain' = askedAgain, wrongly' = wrongly, blockedOnce' = blockedOnce, refusedWith' = refusedWith,
  }

  action step = {
    nondet objs = OBJS.powerset().exclude(Set(Set())).oneOf()
    nondet ok = Set(true, false).oneOf()
    any { call, answerCaller, ask(objs), press(ok), nextMessage }
  }

  // FR-5.2
  val no_second_card = not(askedAgain)
  // FR-5.1: the answer of a call says a no exactly when one was said while it ran
  val caller_is_told = back.said == back.inside
  // FR-5.2
  val only_the_declined_block = not(wrongly)

  val all_inv = and { no_second_card, caller_is_told, only_the_declined_block }

  // witnesses: each must be violated, which shows that the state is reached
  val w_two_levels = not(back.from == 1 and back.inside and mark.get(2) < count)
  val w_blocked = not(blockedOnce)
  val w_asked_in_new_message = not(msgs > 0 and card.intersect(everNo) != Set())
  // a part of a refused call is asked for alone
  val w_others_alone = not(card != Set() and card.subseteq(refusedWith))
}

module srs38_no_holds {
  import srs38_no_base(G_NO = true, G_SAID = true, G_CLEAR = true, G_ONLY = true).*
}
module mut_no { // no_second_card
  import srs38_no_base(G_NO = false, G_SAID = true, G_CLEAR = true, G_ONLY = true).*
}
module mut_said { // caller_is_told
  import srs38_no_base(G_NO = true, G_SAID = false, G_CLEAR = true, G_ONLY = true).*
}
module mut_clear { // only_the_declined_block
  import srs38_no_base(G_NO = true, G_SAID = true, G_CLEAR = false, G_ONLY = true).*
}
module mut_only { // only_the_declined_block
  import srs38_no_base(G_NO = true, G_SAID = true, G_CLEAR = true, G_ONLY = false).*
}
