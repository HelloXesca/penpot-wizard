/**
 * SRS-23 FR-4.1 and D-9: the length limit of a component note. No imports: the plugin, the tools and
 * the project search all use this file. Model: specs/lean/srs23/Srs23/Notes.lean.
 */
export const MAX_NOTE = 300;

/** Counted as JavaScript does (UTF-16 units), so a note is never longer than what Penpot takes. */
export const noteLength = (note) => String(note ?? '').length;

/** { shown, rest, length }: `rest` is '' exactly when the note is within the limit. */
export function splitNote(note) {
  const text = String(note ?? '');
  let cut = Math.min(text.length, MAX_NOTE);
  // Do not cut a surrogate pair in two.
  if (cut < text.length && /[\uD800-\uDBFF]/.test(text[cut - 1]) && /[\uDC00-\uDFFF]/.test(text[cut])) cut -= 1;
  return { shown: text.slice(0, cut), rest: text.slice(cut), length: text.length };
}

// Draft user-facing texts, for the owner's review (SRS-23 §5.6).
export const tooLongMessage = (length) =>
  `The note has ${length} characters; Penpot accepts at most ${MAX_NOTE}. Nothing was changed. Shorten it, or tell the user that it does not fit.`;

const CANNOT_SAVE = `An agent cannot save this note until it is ${MAX_NOTE} characters or fewer: tell the user.`;

/** The line under a note that `read` cuts. */
export const longNoteLine = (length) =>
  `note length: ${length} characters. Only the first ${MAX_NOTE} are shown. ${CANNOT_SAVE}`;

/** Added to the answer of a change that leaves a long note as it is. */
export const longNoteKept = (length) => `The note has ${length} characters. ${CANNOT_SAVE}`;
