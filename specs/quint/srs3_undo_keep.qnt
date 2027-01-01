// SRS-3 FR-5.5: the beat that keeps an undo block of ours open (src/plugin/undoKeep.js), against Penpot's clock as
// read from workspace/undo.cljs of 2.20.2. One step is one second, or the end of the call, or the plugin closing;
// when those two happen is drawn at the start.
// Each G_ constant is one rule. Switched off, it gives a mutant that must break the invariant beside it.
// Check: node scripts/checkSrs37Mutants.js srs3_undo_keep
// max-steps: 400
// Not modelled: late timers (a hidden tab), several blocks (src/plugin/__tests__/undoKeep.test.js), a history
// that throws, Penpot's own blocks.
module srs3_undo_keep_base {
  const G_BEAT: bool     // an empty block is begun and finished every BEAT seconds
  const G_LIMIT: bool    // at HOLD_MAX our block is finished by us
  const G_STOPS: bool    // the beat stops when the plugin closes

  pure val BEAT = 5
  pure val FORCE = 20
  pure val HOLD_MAX = 120

  var open: bool       // our block is open
  var forced: bool     // Penpot closed it
  var alive: bool      // the plugin runs, so its timers do
  var age: int         // seconds since the block was begun
  var penpot: int      // seconds since the last begin of any block
  var endAt: int       // when the call ends (300: it may as well never)
  var closeAt: int     // when the plugin closes
  var closedFor: int   // seconds since the plugin closed

  action init = {
    nondet e = oneOf(0.to(300))
    nondet c = oneOf(0.to(300))
    all {
      endAt' = e, closeAt' = c, closedFor' = 0, open' = true, forced' = false, alive' = true, age' = 0,
      penpot' = 0,
    }
  }

  val timer = G_BEAT and (alive or not(G_STOPS)) and open and (age + 1) % BEAT == 0
  val expires = timer and G_LIMIT and age + 1 >= HOLD_MAX
  val beats = timer and not(expires)

  action second = {
    val late = penpot + 1
    val cut = open and not(beats) and not(expires) and late >= FORCE
    all {
      age != endAt or not(open and alive),
      age != closeAt or not(alive),
      age' = age + 1,
      penpot' = if (beats) 0 else late,
      forced' = (forced or cut),
      open' = (open and not(expires) and not(cut)),
      closedFor' = (if (alive) 0 else closedFor + 1),
      alive' = alive, endAt' = endAt, closeAt' = closeAt,
    }
  }
  action finish = all {
    age == endAt, open, alive, open' = false,
    forced' = forced, alive' = alive, age' = age, penpot' = penpot, closedFor' = closedFor, endAt' = endAt,
    closeAt' = closeAt,
  }
  action close = all {
    age == closeAt, alive, alive' = false,
    open' = open, forced' = forced, age' = age, penpot' = penpot, closedFor' = closedFor, endAt' = endAt,
    closeAt' = closeAt,
  }
  action step = any { second, finish, close }

  // never closed by Penpot while we still keep it
  val inv_oneStep = (alive and age < HOLD_MAX) implies not(forced)
  // and never open past its time
  val inv_closes = (alive and age >= HOLD_MAX) implies not(open)
  // closed by Penpot 20 s after the plugin is gone
  val inv_plugin = closedFor >= FORCE implies not(open)
  val all_inv = inv_oneStep and inv_closes and inv_plugin

  val w_long = not(open and age >= 60)                       // kept past Penpot's 20 s
  val w_expired = not(alive and age > HOLD_MAX and not(open) and endAt > age)
  val w_closed = not(closedFor >= FORCE)                     // the plugin has been gone for a while
}

module srs3_undo_keep {
  import srs3_undo_keep_base(G_BEAT = true, G_LIMIT = true, G_STOPS = true).*
}
module mut_no_beat { // inv_oneStep
  import srs3_undo_keep_base(G_BEAT = false, G_LIMIT = true, G_STOPS = true).*
}
module mut_no_limit { // inv_closes
  import srs3_undo_keep_base(G_BEAT = true, G_LIMIT = false, G_STOPS = true).*
}
module mut_beats_after_close { // inv_plugin
  import srs3_undo_keep_base(G_BEAT = true, G_LIMIT = true, G_STOPS = false).*
}
