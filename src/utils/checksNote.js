// SRS-24 FR-12.4: when the note "Two kinds of checks" is shown. Pure: no store. The model is
// specs/quint/srs24_first_note.qnt (`shown`).

/**
 * @param closed     "Got it" was pressed
 * @param standalone the plugin runs outside Penpot, where there is no Page check
 * @param row        the Page check row exists (a lint rule has Show me on)
 * @param cards      AI review cards of the open chat
 * @param findings   places Page check lists
 */
export const checksNoteVisible = ({ closed, standalone, row, cards, findings }) =>
  !closed && !standalone && row && (cards > 0 || findings > 0);
