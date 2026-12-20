import { atom } from 'nanostores';
import { closeOtherHeaderPanels, registerHeaderPanel } from './headerPanels';

export const $isSettingsPanelOpen = atom(false);
export const $isSettingsPanelClosing = atom(false);

export function openSettingsPanel() {
  closeOtherHeaderPanels('settings');
  $isSettingsPanelClosing.set(false);
  $isSettingsPanelOpen.set(true);
}

export function closeSettingsPanel() {
  $isSettingsPanelOpen.set(false);
  $isSettingsPanelClosing.set(false);
}

export function requestCloseSettingsPanel() {
  $isSettingsPanelClosing.set(true);
}

export function toggleSettingsPanel() {
  if ($isSettingsPanelOpen.get()) {
    requestCloseSettingsPanel();
  } else {
    openSettingsPanel();
  }
}

registerHeaderPanel('settings', closeSettingsPanel);
