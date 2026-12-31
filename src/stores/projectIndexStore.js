/**
 * SRS-23 step 3: the one live project index of the panel, the plugin messages that mark it dirty
 * (FR-2.4) and the privacy gate (FR-5.4).
 */
import { atom } from 'nanostores';
import { persistentAtom } from '@nanostores/persistent';
import { createProjectIndex } from '@/projectSearch/index';
import { PRIVACY_REFUSED } from '@/projectSearch/search';
import { bindPluginSignals } from '@/projectSearch/signals';
import { createLiveReader } from '@/projectSearch/source';
import { projectSearchOn } from '@/projectSearch/switch';
import { beginSearchTurn, turnConversationId } from '@/projectSearch/turn';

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

/** Why nothing may be searched yet, or null. */
export const projectSearchGate = () => (privacyShown() ? null : PRIVACY_REFUSED);

/** Reads nothing until the privacy text has been shown, and nothing while the switch is off. */
export const projectIndex = createProjectIndex({
  reader: createLiveReader(),
  canRead: () => privacyShown() && projectSearchOn(),
  onChange: (state) => $projectIndex.set(state),
});

/** @returns {Promise<void>} resolves when the library check is done, after 1 s at most (FR-2.8) */
export function beginProjectTurn({ conversationId, keepSearches = false } = {}) {
  if (!(keepSearches && turnConversationId() === (conversationId ?? null))) beginSearchTurn(conversationId);
  return projectIndex.beginTurn();
}

/**
 * When the panel opens and the privacy text has been shown before: build at once, so that the first
 * turn has a summary. canRead still decides whether anything is read.
 */
export function warmProjectIndex() {
  if (!privacyShown()) return;
  projectIndex.start();
  if (projectIndex.view().state.lists.phase === 'never') projectIndex.refreshLists();
  projectIndex.checkLibraries();
}

export function retryIndex(key) {
  projectIndex.retry(key);
}

let wasShown = privacyShown();
$projectPrivacy.listen(() => {
  const shown = privacyShown();
  if (shown && !wasShown) {
    projectIndex.start();
    projectIndex.refreshLists();
    projectIndex.checkLibraries();
  }
  wasShown = shown;
});

if (typeof window !== 'undefined') bindPluginSignals(projectIndex);
