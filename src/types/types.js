import { API10_QUERY_TYPES } from '../plugin/api10/queryTypes';

/**
 * Message types for communication between Penpot plugin and app
 */
export const MessageSourceName = {
  Plugin: 'penpotWizardPlugin',
  Client: 'penpotWizardClient',
};

export const PluginMessageType = {
  THEME_CHANGE: 'THEME_CHANGE',
  // SRS-8 FR-5.2: the open file changed, or the backend rolled back changes (re-read file skills)
  FILE_CHANGE: 'FILE_CHANGE',
  // SRS-23 FR-2.4: an agent's write or a script is changing the open file
  PROJECT_WRITE: 'PROJECT_WRITE',
  // SRS-10 FR-12.1
  PAGE_CHANGE: 'PAGE_CHANGE',
  // SRS-12 FR-1.1: { seq, pageId, pageName, total, shapes: [{ id, name, type }] }
  SELECTION_CHANGE: 'SELECTION_CHANGE',
  // SRS-3 FR-5.6: { held } an undo block of ours is open, or the last one is gone
  UNDO_HELD: 'UNDO_HELD',
};

// Enum for messages sent from the Penpot app to the plugin
export const ClientQueryType = {
  // SRS-10: one query type per new tool (FR-1.1)
  ...API10_QUERY_TYPES,
  CHECK_FIX: 'CHECK_FIX', // SRS-26 FR-3: the fix buttons of the panel, never a tool
  APPLY_FIX: 'APPLY_FIX',
  PLAN_WRITE: 'PLAN_WRITE', // SRS-34 FR-9.5: the write of a plan and its end
  PLAN_SETTLE: 'PLAN_SETTLE',
  GET_USER_DATA: 'GET_USER_DATA',
  GET_CURRENT_PAGE: 'GET_CURRENT_PAGE',
  GET_SELECTED_SHAPES: 'GET_SELECTED_SHAPES',
  // SRS-12 FR-1.2: the selection with names, types and seq (answered by plugin.js)
  GET_SELECTION: 'GET_SELECTION',
  // SRS-34 FR-3: the open page in short, for the block on the newest message (answered by plugin.js)
  PAGE_SUMMARY: 'PAGE_SUMMARY',
  SCREEN_BOARDS: 'SCREEN_BOARDS', // SRS-34 FR-8.2
  GET_SHAPE: 'GET_SHAPE',
  GET_FONTS: 'GET_FONTS',
  CHECK_LAYOUT: 'CHECK_LAYOUT',
  RENDER_PREVIEW: 'RENDER_PREVIEW',
  // SRS-15 FR-1.2: beauty lint (read only)
  LINT_DESIGN: 'LINT_DESIGN',
  // SRS-26 FR-1.10: the layers of the mains of a library, one step per message (read only)
  READ_MAINS: 'READ_MAINS',
  READ_POINTED: 'READ_POINTED', // which parts an interaction or a flow elsewhere points at
  // SRS-15 FR-21.2: the shapes the agent changed in this turn (read only, from the panel)
  GET_TURN_CHANGES: 'GET_TURN_CHANGES',
  // SRS-15 FR-24: look-at (read only; steps inspect, tree, export)
  LOOK_AT: 'LOOK_AT',
  // SRS-19 FR-3.1: pages and layer tree (read only, from the panel)
  GET_FILE_TREE: 'GET_FILE_TREE',
  SCRIPT_CAPS: 'SCRIPT_CAPS',
  SCRIPT_RUN: 'SCRIPT_RUN',
  SCRIPT_ABORT: 'SCRIPT_ABORT',
  SCRIPT_BEGIN: 'SCRIPT_BEGIN',
  SCRIPT_END: 'SCRIPT_END',
  SCRIPT_MADE: 'SCRIPT_MADE',
  DRAW_SHAPE: 'DRAW_SHAPE',
  ADD_IMAGE: 'ADD_IMAGE',
  CREATE_GROUP: 'CREATE_GROUP',
  MODIFY_BOARD: 'MODIFY_BOARD',
  MODIFY_SHAPE: 'MODIFY_SHAPE',
  ROTATE_SHAPE: 'ROTATE_SHAPE',
  CLONE_SHAPE: 'CLONE_SHAPE',
  DELETE_SHAPE: 'DELETE_SHAPE',
  MODIFY_TEXT_RANGE: 'MODIFY_TEXT_RANGE',
  BRING_TO_FRONT_SHAPE: 'BRING_TO_FRONT_SHAPE',
  BRING_FORWARD_SHAPE: 'BRING_FORWARD_SHAPE',
  SEND_TO_BACK_SHAPE: 'SEND_TO_BACK_SHAPE',
  SEND_BACKWARD_SHAPE: 'SEND_BACKWARD_SHAPE',
  CREATE_SHAPE_FROM_SVG: 'CREATE_SHAPE_FROM_SVG',
  CONVERT_SHAPES_TO_BOARD: 'CONVERT_SHAPES_TO_BOARD',
  CONVERT_SHAPES_TO_COMPONENT: 'CONVERT_SHAPES_TO_COMPONENT',
  CREATE_BOOLEAN: 'CREATE_BOOLEAN',
  UNGROUP_SHAPE: 'UNGROUP_SHAPE',
  ALIGN_SHAPES: 'ALIGN_SHAPES',
  DISTRIBUTE_SHAPES: 'DISTRIBUTE_SHAPES',
  ADD_INTERACTION: 'ADD_INTERACTION',
  CREATE_FLOW: 'CREATE_FLOW',
  REMOVE_FLOW: 'REMOVE_FLOW',
  CREATE_TOKENS_SET: 'CREATE_TOKENS_SET',
  ACTIVATE_TOKENS_SET: 'ACTIVATE_TOKENS_SET',
  APPLY_TOKENS: 'APPLY_TOKENS',
  GET_TOKENS_SETS: 'GET_TOKENS_SETS',
  REMOVE_TOKENS_SET: 'REMOVE_TOKENS_SET',
  MODIFY_TOKENS_SET: 'MODIFY_TOKENS_SET',
  // SRS-8 FR-5.1: file skills
  GET_FILE_SKILLS: 'GET_FILE_SKILLS',
  SAVE_FILE_SKILL: 'SAVE_FILE_SKILL',
  DELETE_FILE_SKILL: 'DELETE_FILE_SKILL',
  // SRS-25 FR-1: where the components are and the chosen home.
  READ_DS: 'READ_DS',
  SAVE_DS_HOME: 'SAVE_DS_HOME',
  MOVE_BEGIN: 'MOVE_BEGIN', // SRS-25 FR-5: the panel's run of a move, never a tool
  MOVE_BOARD: 'MOVE_BOARD',
  MOVE_UNIT: 'MOVE_UNIT',
  MOVE_BACK: 'MOVE_BACK',
  MOVE_MEND: 'MOVE_MEND',
  MOVE_END: 'MOVE_END',
  // SRS-23 FR-1.10: the assets of the open file, for project search.
  READ_PROJECT_ASSETS: 'READ_PROJECT_ASSETS',
  // E2E build only (S-1 research): read-only probe of skill keys in connected libraries
  E2E_PROBE_LIBRARY_SKILLS: 'E2E_PROBE_LIBRARY_SKILLS',
};

export const PenpotShapeType = {
  RECTANGLE: 'rectangle',
  ELLIPSE: 'ellipse',
  PATH: 'path',
  TEXT: 'text',
  BOARD: 'board',
  GROUP: 'group',
};

export const ToolResponse = {
  message: '',
  success: true,
  payload: {},
};

// Theme type definition
export const Theme = {
  LIGHT: 'light',
  DARK: 'dark',
};

