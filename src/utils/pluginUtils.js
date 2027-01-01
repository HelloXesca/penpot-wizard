import { MessageSourceName, ClientQueryType } from "@/types/types";
import { isStandaloneMode, getMockResponse } from "@/utils/standaloneUtils";
import { isFromPluginHost } from "@/utils/messageSource";
import { beginFileChange } from "@/stores/fileChangeStore";

const PLUGIN_TIMEOUT_MS = 20000;

// PYA VULN-019: no answer in time does not mean nothing happened; the plugin may still apply the
// change. Say so, so the agent reads the state before it tries again instead of repeating it.
const UNKNOWN_OUTCOME = 'The change may still have been applied: read the current state before you try again.';

// SRS-3 FR-5.6: the tools that can change the file for many seconds (scripts are counted in runScript)
const LONG_WRITES = new Set([
  'PLACE_COMPONENT', 'CREATE_VARIANT_SET', 'PROMOTE_TO_LIBRARY', 'REPLACE_COLOR', 'CREATE_DESIGN_SYSTEM',
  'CREATE_LIBRARY_COLORS', 'CREATE_LIBRARY_TYPOGRAPHIES', 'CONNECT_LIBRARY',
].map((name) => ClientQueryType[name]));

const pluginUnavailableResponse = (err) => ({
  success: true,
  message: 'Plugin unavailable - running in standalone mode',
  payload: {
    pluginUnavailable: true,
    originalError: err instanceof Error ? err.message : String(err),
  },
});

const pluginErrorResponse = (err) => ({
  success: false,
  message: err instanceof Error ? err.message : 'Failed to communicate with plugin',
  payload: {
    error: err instanceof Error ? err.message : String(err),
  },
});

export const drawShape = async (shapeType, params) => {
  try {
    const response = await sendMessageToPlugin(ClientQueryType.DRAW_SHAPE, {
      shapeType,
      params,
    });
    return response;
  } catch (err) {
    return pluginUnavailableResponse(err);
  }
}

export const sendMessageToPlugin = async (type, payload, { timeoutMs } = {}) => {
  if (isStandaloneMode) {
    return getMockResponse(type);
  }

  let changed;
  try {
    const messageId = crypto.randomUUID();
    const queryMessage = {
      source: MessageSourceName.Client,
      messageId,
      type,
      payload,
    };

    const responseMessagePromise = new Promise((resolve, reject) => {
      const handleMessage = (event) => {
        if (!isFromPluginHost(event)) return;
        const { source, messageId: responseMessageId, ...response } = event.data ?? {};
        if (
          source === MessageSourceName.Plugin
          && messageId === responseMessageId
        ) {
          clearTimeout(timeout);
          window.removeEventListener('message', handleMessage);
          resolve(response);
        }
      };
      const timeout = setTimeout(() => {
        window.removeEventListener('message', handleMessage);
        if (timeoutMs !== undefined) {
          reject(new Error(`Plugin did not respond to ${type} within ${timeoutMs} ms. ${UNKNOWN_OUTCOME}`));
          return;
        }
        resolve({
          success: false,
          message: `The plugin did not answer in time. ${UNKNOWN_OUTCOME}`,
          payload: { error: 'timeout', outcomeUnknown: true },
        });
      }, timeoutMs ?? PLUGIN_TIMEOUT_MS);
      window.addEventListener('message', handleMessage);
    });

    if (LONG_WRITES.has(type) && !payload?.fromPanel) changed = beginFileChange();
    window.parent.postMessage(queryMessage, '*');

    return changed ? responseMessagePromise.finally(changed) : responseMessagePromise;
  } catch (err) {
    changed?.();
    return pluginErrorResponse(err);
  }
}

