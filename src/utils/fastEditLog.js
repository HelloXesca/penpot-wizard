// SRS-34 FR-11.11, NFR-7: what became of the last fast edits. No message, no names, no texts and no colours: only words
// of fixed lists and numbers, in this browser.
import { persistentAtom } from '@nanostores/persistent';
import { EDIT_QUESTIONS } from '../assets/editQuestions';

export const LOG_SIZE = 50;
const WORDS = {
  why: ['taken', 'stopped', 'no-route', 'message', 'selection', 'board', 'late', 'alike', 'operation', 'shape', 'several', 'words',
    'deletes', 'goal', 'amount', 'colour', 'edge', 'in-layout', 'protected', 'nothing-fits', 'nothing-helps', 'time', 'gone',
    'group', 'in-group', 'not-by-code', 'changed', 'user-changed', 'page', 'layout-stale', 'layout-unavailable', 'too-large',
    'not-better', 'harm', 'busy', 'failed', 'config', 'http', 'parse', 'timeout', 'aborted', 'network', 'error'],
  stage: ['before-request', 'answer', 'plan', 'check'],
  judge: ['luna', 'jev'],
  route: ['openai', 'openrouter'],
};
// the kinds of fixGuard.js, and 'score' for a new layout error or warning
const KINDS = ['edge', 'outside', 'centre', 'anchor', 'flip', 'bleed', 'apart', 'uneven', 'unlike', 'overlap', 'cut', 'behind', 'score'];

export const $fastEditLog = persistentAtom('fastEditLog', [], {
  encode: JSON.stringify,
  decode: (stored) => {
    try {
      const list = JSON.parse(stored);
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  },
});
export const fastEditLog = () => $fastEditLog.get();

const numbers = (from, keys) => {
  const kept = keys.filter((k) => Number.isFinite(from?.[k])).map((k) => [k, Math.round(from[k] * 1000) / 1000]);
  return kept.length ? Object.fromEntries(kept) : undefined;
};

export function noteFastEdit(entry) {
  const word = (k) => (WORDS[k].includes(entry[k]) ? entry[k] : undefined);
  const out = {
    why: word('why') ?? 'other',
    stage: word('stage'),
    ...Object.fromEntries(['ms', 'readMs', 'askMs', 'shapes'].filter((k) => Number.isFinite(entry[k])).map((k) => [k, Math.round(entry[k])])),
    judge: word('judge'),
    route: word('route'),
    confidences: numbers(entry.confidences, Object.keys(EDIT_QUESTIONS)),
    refused: numbers(entry.refused, KINDS),
  };
  try {
    $fastEditLog.set([...fastEditLog(), JSON.parse(JSON.stringify(out))].slice(-LOG_SIZE));
  } catch { /* no room: the message matters more than its log */ }
}
