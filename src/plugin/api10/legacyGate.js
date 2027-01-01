// Gate metadata for the query types that existed before SRS-10 (see gate.js). Every tool that
// writes to the page gets the wrong-page guard and one undo block (FR-1.3, FR-2.6, FR-2.7);
// get-current-page counts as a page read; remove-tokens-set takes the checkpoint (FR-9.4).
import { ClientQueryType as T } from '../../types/types';

const write = { pageWrite: true, undo: true };

export const LEGACY_GATE = Object.freeze({
  [T.DRAW_SHAPE]: write,
  [T.SCREEN_BOARDS]: write,
  [T.CREATE_SHAPE_FROM_SVG]: write,
  [T.CREATE_GROUP]: write,
  [T.MODIFY_BOARD]: write,
  [T.CONVERT_SHAPES_TO_BOARD]: write,
  [T.CONVERT_SHAPES_TO_COMPONENT]: write,
  [T.CREATE_BOOLEAN]: write,
  [T.UNGROUP_SHAPE]: write,
  [T.ALIGN_SHAPES]: write,
  [T.DISTRIBUTE_SHAPES]: write,
  [T.ADD_INTERACTION]: write,
  [T.CREATE_FLOW]: write,
  [T.REMOVE_FLOW]: write,
  [T.APPLY_TOKENS]: write,
  [T.MODIFY_SHAPE]: write,
  [T.MODIFY_TEXT_RANGE]: write,
  [T.ROTATE_SHAPE]: write,
  [T.CLONE_SHAPE]: write,
  [T.DELETE_SHAPE]: { ...write, destructive: (p) => p.approved === true },
  [T.BRING_TO_FRONT_SHAPE]: write,
  [T.BRING_FORWARD_SHAPE]: write,
  [T.SEND_TO_BACK_SHAPE]: write,
  [T.SEND_BACKWARD_SHAPE]: write,
  [T.CREATE_TOKENS_SET]: { undo: true },
  [T.MODIFY_TOKENS_SET]: { undo: true, destructive: (p) => p.approved === true },
  [T.ACTIVATE_TOKENS_SET]: { undo: true },
  [T.REMOVE_TOKENS_SET]: { undo: true, destructive: true, operation: 'remove-tokens-set' },
  // SRS-25 FR-1.5: the panel's write, one undo step, told to project search.
  [T.SAVE_DS_HOME]: { undo: true },
  [T.GET_CURRENT_PAGE]: { pageRead: true },
  // SRS-19 FR-3.8: reads every page without opening it, so no page read and no undo block.
  [T.GET_FILE_TREE]: {},
  // SRS-23 FR-1.2: read only, no page read and no undo block.
  [T.READ_PROJECT_ASSETS]: {},
});
