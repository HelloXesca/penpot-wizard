// SRS-24 FR-12.4: the note "Two kinds of checks". One stored flag, "Got it" was pressed. The note is no chat message:
// nothing of it is stored in a chat or sent to a model.
import { atom, computed } from 'nanostores';
import { $chatReviews } from '@/stores/aiReviewStore';
import { $beautyView } from '@/stores/beautyLintStore';
import { $guardrailsV2 } from '@/stores/settingsStore';
import { showListEnabled } from '@/utils/guardrailRouting';
import { isStandaloneMode } from '@/utils/standaloneUtils';
import { checksNoteVisible } from '@/utils/checksNote';

const KEY = 'checksNote:closed';

const read = () => {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
};

// not a persistentAtom: its `set` throws before the value in memory changes when storage is full
export const $checksNoteClosed = atom(read());

export function closeChecksNote() {
  $checksNoteClosed.set(true);
  try { localStorage.setItem(KEY, '1'); } catch { /* closed for this session */ }
}

export const $checksNoteShown = computed(
  [$checksNoteClosed, $chatReviews, $beautyView, $guardrailsV2],
  (closed, cards, view, v2) => checksNoteVisible({
    closed,
    standalone: isStandaloneMode,
    row: showListEnabled(v2),
    cards: cards.length,
    findings: view.counts.issues + view.counts.warnings + view.counts.hints,
  }),
);

/** For tests. */
export function __resetChecksNote() {
  try { localStorage.removeItem(KEY); } catch { /* none */ }
  $checksNoteClosed.set(false);
}
