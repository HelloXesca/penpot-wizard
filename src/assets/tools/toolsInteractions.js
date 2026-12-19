import { ClientQueryType } from '@/types/types';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import {
  addNavigateToInteractionSchema,
  addCloseOverlayInteractionSchema,
  addPreviousScreenInteractionSchema,
  addOpenUrlInteractionSchema,
  addOverlayInteractionSchema,
  removeInteractionSchema,
  modifyInteractionSchema,
} from '@/types/shapeTypes';
import { pluginTool } from './pluginTool';

/** SRS-10 FR-7.4: open-overlay and toggle-overlay work on Penpot 2.20.1 (Spike S-1). */
function overlayTool(id, name, type, what) {
  return {
    id,
    name,
    description: `
      Add a ${type} interaction to a shape: ${what}
      Triggers: click, mouse-enter, mouse-leave, after-delay (requires delay in ms).
      Position: center (default), manual (with manualPositionLocation), top-left, top-right, top-center,
      bottom-left, bottom-right, bottom-center. relativeToShapeId places it relative to a shape.
      Use get-current-page to get board ids.
    `,
    inputSchema: addOverlayInteractionSchema,
    function: async (input) => {
      try {
        const { shapeId, trigger, delay, destinationBoardId, relativeToShapeId, position, manualPositionLocation, closeWhenClickOutside, addBackgroundOverlay, animation, pageId } = input;
        const payload = {
          shapeId,
          trigger,
          delay,
          ...(pageId ? { pageId } : {}),
          action: { type, destinationBoardId, relativeToShapeId, position, manualPositionLocation, closeWhenClickOutside, addBackgroundOverlay, animation },
        };
        return await sendMessageToPlugin(ClientQueryType.ADD_INTERACTION, payload);
      } catch (error) {
        return { success: false, message: `Failed to add interaction: ${error.message}`, payload: { error: error.message } };
      }
    },
  };
}

export const toolsInteractions = [
  {
    id: 'add-navigate-to-interaction',
    name: 'AddNavigateToInteractionTool',
    description: `
      Add a navigate-to interaction to a shape (e.g. button). When triggered, goes to another board.
      Triggers: click, mouse-enter, mouse-leave, after-delay (requires delay in ms).
      Use get-current-page to get board IDs.
    `,
    inputSchema: addNavigateToInteractionSchema,
    function: async (input) => {
      try {
        const { shapeId, trigger, delay, destinationBoardId, preserveScrollPosition, animation } =
          input;
        const payload = {
          shapeId,
          trigger,
          delay,
          action: { type: 'navigate-to', destinationBoardId, preserveScrollPosition, animation },
        };
        return await sendMessageToPlugin(ClientQueryType.ADD_INTERACTION, payload);
      } catch (error) {
        return {
          success: false,
          message: `Failed to add interaction: ${error.message}`,
          payload: error,
        };
      }
    },
  },
  {
    id: 'add-close-overlay-interaction',
    name: 'AddCloseOverlayInteractionTool',
    description: `
      Add a close-overlay interaction to a shape. Closes the current or specified overlay.
      Triggers: click, mouse-enter, mouse-leave, after-delay (requires delay in ms).
    `,
    inputSchema: addCloseOverlayInteractionSchema,
    function: async (input) => {
      try {
        const { shapeId, trigger, delay, destinationBoardId, animation } = input;
        const payload = {
          shapeId,
          trigger,
          delay,
          action: { type: 'close-overlay', destinationBoardId, animation },
        };
        return await sendMessageToPlugin(ClientQueryType.ADD_INTERACTION, payload);
      } catch (error) {
        return {
          success: false,
          message: `Failed to add interaction: ${error.message}`,
          payload: error,
        };
      }
    },
  },
  {
    id: 'add-previous-screen-interaction',
    name: 'AddPreviousScreenInteractionTool',
    description: `
      Add a previous-screen interaction to a shape. Goes back to the previous screen in the flow.
      Triggers: click, mouse-enter, mouse-leave, after-delay (requires delay in ms).
    `,
    inputSchema: addPreviousScreenInteractionSchema,
    function: async (input) => {
      try {
        const { shapeId, trigger, delay } = input;
        const payload = { shapeId, trigger, delay, action: { type: 'previous-screen' } };
        return await sendMessageToPlugin(ClientQueryType.ADD_INTERACTION, payload);
      } catch (error) {
        return {
          success: false,
          message: `Failed to add interaction: ${error.message}`,
          payload: error,
        };
      }
    },
  },
  {
    id: 'add-open-url-interaction',
    name: 'AddOpenUrlInteractionTool',
    description: `
      Add an open-url interaction to a shape. Opens a URL in a new browser tab.
      Triggers: click, mouse-enter, mouse-leave, after-delay (requires delay in ms).
    `,
    inputSchema: addOpenUrlInteractionSchema,
    function: async (input) => {
      try {
        const { shapeId, trigger, delay, url } = input;
        const payload = { shapeId, trigger, delay, action: { type: 'open-url', url } };
        return await sendMessageToPlugin(ClientQueryType.ADD_INTERACTION, payload);
      } catch (error) {
        return {
          success: false,
          message: `Failed to add interaction: ${error.message}`,
          payload: error,
        };
      }
    },
  },
  overlayTool('add-open-overlay-interaction', 'AddOpenOverlayInteractionTool', 'open-overlay', 'shows a board as an overlay on top of the current screen.'),
  overlayTool('add-toggle-overlay-interaction', 'AddToggleOverlayInteractionTool', 'toggle-overlay', 'opens the overlay board if it is closed, closes it if it is open.'),
  // SRS-10 FR-7.2
  pluginTool({
    id: 'remove-interaction',
    name: 'RemoveInteractionTool',
    type: ClientQueryType.REMOVE_INTERACTION,
    description: `Removes one prototype interaction from a shape. index comes from get-shape interactions[].index.
      The remaining interactions are renumbered, so read the shape again before removing another.`,
    inputSchema: removeInteractionSchema,
  }),
  pluginTool({
    id: 'modify-interaction',
    name: 'ModifyInteractionTool',
    type: ClientQueryType.MODIFY_INTERACTION,
    description: `Changes one prototype interaction of a shape: its trigger, delay or action. index comes from
      get-shape interactions[].index. action replaces the whole action (navigate-to, open-overlay,
      toggle-overlay, close-overlay, previous-screen, open-url).`,
    inputSchema: modifyInteractionSchema,
  }),
];
