// SRS-19 FR-2.1: open/closing state of the File hierarchy panel; same shape as the other header panels.
import { atom } from 'nanostores';
import { closeOtherHeaderPanels, registerHeaderPanel } from './headerPanels';

export const $isFileTreePanelOpen = atom(false);
export const $isFileTreePanelClosing = atom(false);

export function openFileTreePanel() {
  closeOtherHeaderPanels('fileTree');
  $isFileTreePanelClosing.set(false);
  $isFileTreePanelOpen.set(true);
}

export function closeFileTreePanel() {
  $isFileTreePanelOpen.set(false);
  $isFileTreePanelClosing.set(false);
}

export function requestCloseFileTreePanel() {
  $isFileTreePanelClosing.set(true);
}

export function toggleFileTreePanel() {
  if ($isFileTreePanelOpen.get()) {
    requestCloseFileTreePanel();
  } else {
    openFileTreePanel();
  }
}

registerHeaderPanel('fileTree', closeFileTreePanel);
