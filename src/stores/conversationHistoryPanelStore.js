import { atom } from 'nanostores';
import { closeOtherHeaderPanels, registerHeaderPanel } from './headerPanels';

export const $isConversationHistoryPanelOpen = atom(false);
export const $isConversationHistoryPanelClosing = atom(false);

export function openConversationHistoryPanel() {
  closeOtherHeaderPanels('history');
  focusAfterClose = false;
  $isConversationHistoryPanelClosing.set(false);
  $isConversationHistoryPanelOpen.set(true);
}

export function closeConversationHistoryPanel() {
  $isConversationHistoryPanelOpen.set(false);
  $isConversationHistoryPanelClosing.set(false);
}

// SRS-29 FR-3.3: a conversation was opened from the panel, so the focus goes to the message box
let focusAfterClose = false;

export function requestCloseConversationHistoryPanel({ focusMessageBox = false } = {}) {
  focusAfterClose = focusMessageBox === true;
  $isConversationHistoryPanelClosing.set(true);
}

/** Asked once, when the panel is gone. */
export function takeMessageBoxFocus() {
  const wanted = focusAfterClose;
  focusAfterClose = false;
  return wanted;
}

export function toggleConversationHistoryPanel() {
  if ($isConversationHistoryPanelOpen.get()) {
    requestCloseConversationHistoryPanel();
  } else {
    openConversationHistoryPanel();
  }
}

registerHeaderPanel('history', closeConversationHistoryPanel);
