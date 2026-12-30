/** SRS-23 step 3: the one live project index of the panel, and the privacy gate (FR-5.4). */
import { atom } from 'nanostores';
import { persistentAtom } from '@nanostores/persistent';
import { beginSearchTurn } from '@/projectSearch/turn';

export const $projectIndex = atom({ sources: [], lists: { phase: 'never', connected: [], notConnected: [] } });
/** '' (not shown), 'shown-1' (displayed) or 'closed-1' ("Got it"). */
export const $projectPrivacy = persistentAtom('projectSearch.privacy', '');

export const privacyShown = () => ['shown-1', 'closed-1'].includes($projectPrivacy.get());
export function markPrivacyShown() {
  if (!privacyShown()) $projectPrivacy.set('shown-1');
}
export function closePrivacyNotice() {
  $projectPrivacy.set('closed-1');
}

const notBuilt = () => {
  throw new Error('not built');
};

/** createProjectIndex(...) with the live reader; reads only when privacyShown() and the switch is on. */
export const projectIndex = Object.fromEntries(
  ['start', 'markDirty', 'updateStart', 'checkRevn', 'beginTurn', 'refreshLists', 'waitForFresh', 'retry', 'reset', 'view', 'load'].map((k) => [k, notBuilt])
);

export function beginProjectTurn({ conversationId } = {}) {
  beginSearchTurn(conversationId);
  projectIndex.beginTurn();
}

export function retryIndex(key) {
  projectIndex.retry(key);
}
