// SRS-37 FR-12.1: what the chat says when an agent was cut off or ended without a word.
export const CUT_TEXT = 'I stopped before I was finished, probably at my limit of steps. Part of the work may be there. Ask me to go on.';

// SRS-40 FR-3.2
export const textFitLine = (names, more = 0) => `${names.map((n) => `"${n}"`).join(', ')}${more ? ` and ${more} more` : ''} ${names.length + more > 1 ? 'do not fit their text boxes' : 'does not fit its text box'}.`;
