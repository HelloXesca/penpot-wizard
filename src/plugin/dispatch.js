import { ClientQueryType } from '../types/types';

import {
  handleDrawShape,
  handleCreateGroup,
  handleModifyShape,
  handleModifyBoard,
  handleModifyTextRange,
  handleRotateShape,
  handleCloneShape,
  handleDeleteShape,
  handleBringToFrontShape,
  handleBringForwardShape,
  handleSendToBackShape,
  handleSendBackwardShape,
  handleConvertShapesToBoard,
  handleConvertShapesToComponent,
  handleCreateBoolean,
  handleUngroupShape,
  handleAlignShapes,
  handleDistributeShapes,
  handleAddInteraction,
  handleCreateFlow,
  handleRemoveFlow,
  handleCreateTokensSet,
  handleActivateTokensSet,
  handleApplyTokens,
  handleGetTokensSets,
  handleRemoveTokensSet,
  handleModifyTokensSet,
} from './drawHandlers';

import {
  handleGetUserData,
  handleGetFonts,
  handleAddImage,
  handleCreateShapeFromSvg,
  getCurrentPage,
  getSelectedShapes,
  handleGetShape,
} from './mainHandlers';

import { handleCheckLayout, handleRenderPreview } from './reviewHandlers';
import { handleLintDesign } from './lintHandlers';
import { handleLookAt } from './lookAtHandlers';
import { handleGetFileTree } from './fileTreeHandlers';
import { handleReadProjectAssets } from './projectAssets';
import { handleLibraryCheck } from './projectLibraries';
import { handleScreensRead } from './projectScreens';
import { handleCommentsRead } from './projectComments';
import { handleScreenBoards } from './screenBoards';
import { handleGetFileSkills, handleWriteFileSkill, handleDeleteFileSkill, handleSaveDsHome } from './skillHandlers';
import { handleProbeLibrarySkills } from './e2eLibraryProbe';
import { API10_HANDLERS } from './api10';
import { LEGACY_GATE } from './api10/legacyGate';
import { runGated } from './api10/gate';
import { handleTurnChanges } from './api10/touched';
import { handleReadMains } from './reuseMains';
import { handleReadPointed } from './replaceKind';
import { handleReadDs } from './dsReads';

// NOTE: must not import anything under ./script/ or src/codeMode/ (import cycle guard, WP-1.1).

/** SRS-23: the reads of project search beyond the open file's assets, by `payload.part`. */
const PROJECT_PARTS = {
  check: handleLibraryCheck,
  pages: handleScreensRead,
  screens: handleScreensRead,
  threads: handleCommentsRead,
  comments: handleCommentsRead,
};

/**
 * Every query passes the SRS-10 gate (api10/gate.js): wrong-page guard, one undo block per write,
 * checkpoint before destructive operations, rollback notice. SRS-10 handlers come from the
 * registry; older ones from the switch below, with LEGACY_GATE metadata.
 */

export async function dispatchClientQuery(type, payload) {
  const entry = API10_HANDLERS[type];
  if (entry) return runGated(type, payload, entry.run, entry.gate);
  return runGated(type, payload, (input) => dispatchLegacy(type, input), LEGACY_GATE[type] ?? {});
}

async function dispatchLegacy(type, payload) {
  switch (type) {
    case ClientQueryType.GET_FILE_SKILLS:
      return handleGetFileSkills(payload);

    case ClientQueryType.READ_PROJECT_ASSETS:
      return (PROJECT_PARTS[payload?.part] ?? handleReadProjectAssets)(payload);

    case ClientQueryType.SAVE_FILE_SKILL:
      return handleWriteFileSkill(payload);

    case ClientQueryType.E2E_PROBE_LIBRARY_SKILLS:
      return import.meta.env.MODE === 'e2e'
        ? handleProbeLibrarySkills(payload)
        : { success: false, message: 'Not available in this build' };

    case ClientQueryType.DELETE_FILE_SKILL:
      return handleDeleteFileSkill(payload);

    case ClientQueryType.SCREEN_BOARDS:
      return handleScreenBoards(payload);

    case ClientQueryType.DRAW_SHAPE:
      return handleDrawShape(payload);

    case ClientQueryType.ADD_IMAGE:
      return await handleAddImage(payload);

    case ClientQueryType.CREATE_SHAPE_FROM_SVG:
      return handleCreateShapeFromSvg(payload);

    case ClientQueryType.CREATE_GROUP:
      return handleCreateGroup(payload);

    case ClientQueryType.MODIFY_BOARD:
      return handleModifyBoard(payload);

    case ClientQueryType.CONVERT_SHAPES_TO_BOARD:
      return handleConvertShapesToBoard(payload);

    case ClientQueryType.CONVERT_SHAPES_TO_COMPONENT:
      return handleConvertShapesToComponent(payload);

    case ClientQueryType.CREATE_BOOLEAN:
      return handleCreateBoolean(payload);

    case ClientQueryType.UNGROUP_SHAPE:
      return handleUngroupShape(payload);

    case ClientQueryType.ALIGN_SHAPES:
      return handleAlignShapes(payload);

    case ClientQueryType.DISTRIBUTE_SHAPES:
      return handleDistributeShapes(payload);

    case ClientQueryType.ADD_INTERACTION:
      return handleAddInteraction(payload);

    case ClientQueryType.CREATE_FLOW:
      return handleCreateFlow(payload);

    case ClientQueryType.REMOVE_FLOW:
      return handleRemoveFlow(payload);

    case ClientQueryType.CREATE_TOKENS_SET:
      return handleCreateTokensSet(payload);

    case ClientQueryType.ACTIVATE_TOKENS_SET:
      return handleActivateTokensSet(payload);

    case ClientQueryType.APPLY_TOKENS:
      return handleApplyTokens(payload);

    case ClientQueryType.MODIFY_SHAPE:
      return handleModifyShape(payload);

    case ClientQueryType.MODIFY_TEXT_RANGE:
      return handleModifyTextRange(payload);

    case ClientQueryType.ROTATE_SHAPE:
      return handleRotateShape(payload);

    case ClientQueryType.CLONE_SHAPE:
      return handleCloneShape(payload);

    case ClientQueryType.DELETE_SHAPE:
      return handleDeleteShape(payload);

    case ClientQueryType.BRING_TO_FRONT_SHAPE:
      return handleBringToFrontShape(payload);

    case ClientQueryType.BRING_FORWARD_SHAPE:
      return handleBringForwardShape(payload);

    case ClientQueryType.SEND_TO_BACK_SHAPE:
      return handleSendToBackShape(payload);

    case ClientQueryType.SEND_BACKWARD_SHAPE:
      return handleSendBackwardShape(payload);

    case ClientQueryType.GET_USER_DATA:
      return handleGetUserData();

    case ClientQueryType.GET_TOKENS_SETS:
      return handleGetTokensSets();

    case ClientQueryType.REMOVE_TOKENS_SET:
      return handleRemoveTokensSet(payload);

    case ClientQueryType.MODIFY_TOKENS_SET:
      return handleModifyTokensSet(payload);

    case ClientQueryType.GET_CURRENT_PAGE:
      return getCurrentPage();

    case ClientQueryType.GET_SHAPE:
      return handleGetShape(payload);

    case ClientQueryType.GET_SELECTED_SHAPES:
      return getSelectedShapes();

    case ClientQueryType.GET_FONTS:
      return handleGetFonts(payload);

    case ClientQueryType.CHECK_LAYOUT:
      return handleCheckLayout(payload);

    case ClientQueryType.RENDER_PREVIEW:
      return await handleRenderPreview(payload);

    case ClientQueryType.LINT_DESIGN:
      return await handleLintDesign(payload);

    case ClientQueryType.SAVE_DS_HOME:
      return handleSaveDsHome(payload);

    case ClientQueryType.READ_DS:
      return handleReadDs(payload);

    case ClientQueryType.READ_MAINS:
      return handleReadMains(payload);

    case ClientQueryType.READ_POINTED:
      return handleReadPointed(payload);

    case ClientQueryType.LOOK_AT:
      return await handleLookAt(payload);

    case ClientQueryType.GET_FILE_TREE:
      return handleGetFileTree(payload);

    case ClientQueryType.GET_TURN_CHANGES:
      return handleTurnChanges();

    default:
      return {
        success: false,
        message: `unknown command: ${type}`,
        payload: {
          error: `Unknown command: ${type}`,
        },
      };
  }
}
