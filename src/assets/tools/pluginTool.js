// Builds a registry tool that forwards its input to one plugin query (SRS-10 FR-1.1).
// Bundled into the plugin realm too (scriptable tools): keep it free of UI imports.
import { sendMessageToPlugin } from '@/utils/pluginUtils';

const LONG_TIMEOUT_MS = 60000;

/** A description without the indentation of its source. The plugin build has no descriptions. */
export const tidy = (t) => ({ ...t, description: t.description?.replace(/\s+/g, ' ').trim() });

/**
 * @param {{ id: string, name: string, description: string, inputSchema: object, type: string,
 *           timeoutMs?: number, long?: boolean, toPayload?: (input) => object }} def
 *   long: true uses the 60 s timeout of FR-1.5; timeoutMs overrides it.
 */
export function pluginTool({ id, name, description, inputSchema, type, timeoutMs, long = false, toPayload }) {
  const ms = timeoutMs ?? (long ? LONG_TIMEOUT_MS : undefined);
  return tidy({
    id,
    name,
    description,
    inputSchema,
    function: async (input) => {
      try {
        return await sendMessageToPlugin(type, toPayload ? toPayload(input) : input, ms ? { timeoutMs: ms } : undefined);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { success: false, message: `${id} failed: ${message}`, payload: { error: message } };
      }
    },
  });
}
