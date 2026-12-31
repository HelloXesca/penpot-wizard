// SRS-25 FR-4.7: Plan the move, from a finding or from the view. The button is kept: the focus goes back to it.
import { openFileTreePanel } from '@/stores/fileTreePanelStore';
import { setFileTreeView } from '@/stores/fileTreeStore';
import { makePlan } from '@/stores/dsMoveStore';

let opener = null;
export const planOpener = () => opener;

export function planTheMove(from) {
  opener = from;
  openFileTreePanel();
  setFileTreeView('system');
  makePlan();
}
