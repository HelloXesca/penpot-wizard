// SRS-25 FR-4.7: Plan the move, from a finding or from the view. The button is kept: the focus goes back to it.
import { openFileTreePanel } from '@/stores/fileTreePanelStore';
import { setFileTreeView } from '@/stores/fileTreeStore';
import { continueMove, makePlan } from '@/stores/dsMoveStore';

let opener = null;
export const planOpener = () => opener;

function showSystemView() {
  openFileTreePanel();
  setFileTreeView('system');
}

export function planTheMove(from) {
  opener = from;
  showSystemView();
  makePlan();
}

/** SRS-36 FR-3.2: Continue above the message box shows where the run stands, and takes the focus there. */
export function continueInView() {
  showSystemView();
  continueMove();
  requestAnimationFrame(() => document.querySelector('[data-ds-title]')?.focus());
}
