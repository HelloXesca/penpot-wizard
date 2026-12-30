/**
 * SRS-23 step 3: the one live project index of the panel, the plugin messages that mark it dirty
 * (FR-2.4) and the privacy gate (FR-5.4).
 */
import { atom } from 'nanostores';
import { persistentAtom } from '@nanostores/persistent';
import { createProjectIndex } from '@/projectSearch/index';
import { PRIVACY_REFUSED } from '@/projectSearch/search';
import { createLiveReader } from '@/projectSearch/source';
import { projectSearchOn } from '@/projectSearch/switch';
import { beginSearchTurn } from '@/projectSearch/turn';
import { PluginMessageType } from '@/types/types';
import { CONTENT_SAVE } from '@/utils/beautyEvents';
import { isFromPluginHost } from '@/utils/messageSource';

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

export function beginProjectTurn({ conversationId } = {}) {
  beginSearchTurn(conversationId);
  projectIndex.beginTurn();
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
  }
  wasShown = shown;
});

// The reason of each mark is for reading the code; the index treats them alike.
if (typeof window !== 'undefined') {
  window.addEventListener('message', (event) => {
    if (!isFromPluginHost(event)) return; // PYA VULN-010
    const { type, payload } = event.data ?? {};
    if (type === CONTENT_SAVE) projectIndex.markDirty('project', 'save');
    else if (type === PluginMessageType.PROJECT_WRITE) {
      projectIndex.markDirty('project', 'write');
      if (payload?.lists) projectIndex.refreshLists();
    } else if (type === PluginMessageType.FILE_CHANGE) {
      // Another file: nothing read before is about this one. A rollback or a version restore changed this one.
      if (payload?.event === 'filechange') projectIndex.reset();
      else projectIndex.markDirty('project', payload?.event);
    }
  });
}
