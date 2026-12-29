// SRS-24 FR-12.4: the note "Two kinds of checks". Code: checksNoteVisible (src/utils/checksNote.js) and
// $checksNoteClosed (src/stores/checksNoteStore.js). One chat is open at a time; the texts are not modelled.
module srs24_first_note {
  pure val G_FINAL = true      // "Got it" is stored, so a reload does not bring the note back
  pure val G_SOMETHING = true  // the note needs something to show in one of the two places
  pure val G_EITHER = true     // Page check findings count as much as a card
  pure val G_ONLY = true       // only "Got it" closes it
  pure val G_ROW = true        // no note while the row of Page check does not exist

  var closed: bool        // stored in the browser
  var memClosed: bool     // used by the mutant of G_FINAL only: kept in memory
  var cards: int          // AI review cards in the open chat
  var findings: int       // places Page check lists
  var row: bool           // a lint rule has Show me on, and the plugin runs in Penpot
  var everClosed: bool    // ghost: the user pressed "Got it"
  var presses: int        // ghost

  val isClosed = if (G_FINAL) closed else memClosed
  val something = if (G_EITHER) cards > 0 or findings > 0 else cards > 0
  val shown = not(isClosed) and (not(G_SOMETHING) or something) and (not(G_ROW) or row)

  action init = all { closed' = false, memClosed' = false, cards' = 0, findings' = 0, row' = true, everClosed' = false, presses' = 0 }
  action same = all { closed' = closed, memClosed' = memClosed, everClosed' = everClosed, presses' = presses }

  action review = all { cards < 2, cards' = cards + 1, findings' = findings, row' = row, same }
  action lint = { nondet n = oneOf(0.to(2)) all { row, findings' = n, cards' = cards, row' = row, same } }
  action changeChat = { nondet n = oneOf(0.to(2)) all {
    cards' = n, findings' = findings, row' = row,
    closed' = if (G_ONLY) closed else true, memClosed' = if (G_ONLY) memClosed else true,
    everClosed' = everClosed, presses' = presses } }
  action switchRow = all { row' = not(row), findings' = 0, cards' = cards, same }
  action gotIt = all { shown, closed' = true, memClosed' = true, everClosed' = true, presses' = presses + 1,
    cards' = cards, findings' = findings, row' = row }
  action reload = all { memClosed' = false, closed' = closed, findings' = 0, cards' = cards, row' = row,
    everClosed' = everClosed, presses' = presses }

  action step = any { review, lint, changeChat, switchRow, gotIt, reload }

  // closing is final
  val inv_final = everClosed implies not(shown)
  // it shows only with something to show, in a place that exists
  val inv_something = shown implies ((cards > 0 or findings > 0) and row)
  // it shows as soon as the first of the two places has something, until it is closed
  val inv_first = (not(everClosed) and row and (cards > 0 or findings > 0)) implies shown
  // nothing but "Got it" closes it, and it is pressed at most once
  val inv_only = (isClosed implies everClosed) and presses <= 1
  val all_inv = and { inv_final, inv_something, inv_first, inv_only }

  // witnesses: each must be violated, which shows that the state is reached
  val w_shownByCard = not(shown and cards > 0 and findings == 0)
  val w_shownByList = not(shown and cards == 0 and findings > 0)
  val w_closedWithBoth = not(everClosed and cards > 0 and findings > 0)
}
