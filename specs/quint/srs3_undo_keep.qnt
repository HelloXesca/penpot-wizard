// SRS-3 FR-5.5: the beat that keeps an undo block of ours open (src/plugin/undoKeep.js), against Penpot's clock as
// read from workspace/undo.cljs of 2.20.2. One step is one second.
// Not modelled: late timers (a hidden tab), several blocks, a history that throws.
module srs3_undo_keep {
  /** false = no beat: the mutant. */
  pure val G_BEAT = true
  pure val BEAT = 5
  pure val FORCE = 20
  pure val HOLD_MAX = 120

  var open: bool       // our block is open
  var forced: bool     // Penpot closed it
  var alive: bool      // the plugin runs, so its timers do
  var age: int         // seconds since the block was begun
  var penpot: int      // seconds since the last begin of any block

  action init = all { open' = true, forced' = false, alive' = true, age' = 0, penpot' = 0 }

  val beats = G_BEAT and alive and open and age + 1 < HOLD_MAX and (age + 1) % BEAT == 0

  action second = {
    val late = penpot + 1
    all {
      age' = age + 1,
      penpot' = if (beats) 0 else late,
      forced' = (forced or (open and not(beats) and late >= FORCE)),
      open' = (open and (beats or late < FORCE)),
      alive' = alive,
    }
  }
  action finish = all { open, open' = false, forced' = forced, alive' = alive, age' = age, penpot' = penpot }
  action close = all { alive, alive' = false, open' = open, forced' = forced, age' = age, penpot' = penpot }

  action step = any { second, second, second, second, second, second, second, second, second, second, second, second, second, second, second, second, second, second, second, second, finish, close }

  // never closed by Penpot while we still keep it
  val inv_oneStep = (alive and age < HOLD_MAX) implies not(forced)
  // and never open for ever
  val inv_closes = age >= HOLD_MAX + FORCE implies not(open)
  val all_inv = inv_oneStep and inv_closes
}
