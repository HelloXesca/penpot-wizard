// SRS-15 FR-5.6: puts text in the message box without sending it. The box's text is local state
// in Footer.jsx, so a store cannot set it; Footer reads this atom and applies the request.
import { atom } from 'nanostores';

let counter = 0;
export const $draftRequest = atom(null); // { id, text } | null

export function requestDraft(text) {
  $draftRequest.set({ id: ++counter, text: String(text ?? '') });
}

/** Returns the text of the pending request and clears it. */
export function takeDraft() {
  const r = $draftRequest.get();
  $draftRequest.set(null);
  return r ? r.text : null;
}
