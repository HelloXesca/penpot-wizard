// In-realm replacement of src/utils/pluginUtils.js (SRS-3 WP-1.4). The plugin bundle aliases
// `@/utils/pluginUtils` to this file, so tool definitions run unchanged inside the plugin realm
// and call the dispatcher directly instead of posting messages to the UI.
import { ClientQueryType } from '@/types/types';
import { dispatchClientQuery } from './dispatch';

const pluginErrorResponse = (err) => ({
  success: false,
  message: err instanceof Error ? err.message : 'Failed to communicate with plugin',
  payload: {
    error: err instanceof Error ? err.message : String(err),
  },
});

const pluginUnavailableResponse = (err) => ({
  success: true,
  message: 'Plugin unavailable - running in standalone mode',
  payload: {
    pluginUnavailable: true,
    originalError: err instanceof Error ? err.message : String(err),
  },
});

export const drawShape = async (shapeType, params) => {
  try {
    return await sendMessageToPlugin(ClientQueryType.DRAW_SHAPE, { shapeType, params });
  } catch (err) {
    return pluginUnavailableResponse(err);
  }
};

// The third argument ({ timeoutMs }) is accepted for signature parity and ignored: there is no bridge.
export const sendMessageToPlugin = async (type, payload) => {
  try {
    return await dispatchClientQuery(type, payload);
  } catch (err) {
    return pluginErrorResponse(err);
  }
};
