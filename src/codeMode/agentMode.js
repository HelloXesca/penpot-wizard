// Per-agent execution mode resolution (SRS-3 FR-7.1, FR-7.2, FR-7.3, AC-10; plan v2 WP-1.8).
//
// PUBLIC API
//   RUN_SCRIPT_ID, DESCRIBE_API_ID
//   resolveAgentToolset(agent, { engineAvailable, baseToolIds? })
//     -> { mode, effectiveMode, toolIds, codeToolsEnabled, fallback, notice }
//       mode           what the agent asked for ('tools' when unset or invalid)
//       effectiveMode  what it gets ('tools' when code mode is requested but no engine is available)
//       toolIds        tool ids to give the agent (deduplicated, order kept)
//       fallback       true when a hybrid/code agent was downgraded because no engine is available
//       notice         user-facing text when fallback is true, else undefined (FR-7.3)
//   selectApiTools(config, tools?)  scriptable tools in scope of a resolved code-mode config
//   CODE_MODE_AGENTS  built-in hybrid agents that work in code mode (SRS-34 FR-6.1), by their lines in
//                     utils/switches.js. getsCodeMode(agent), codeModeOf(agent) -> codeMode config
//
// Agents without `executionMode` (or 'tools') get `baseToolIds` / `agent.toolIds` unchanged (AC-10).

import { SWITCHES } from '../utils/switches.js';
import { scriptableTools } from '@/assets/tools/scriptableTools.js';
import { CREATE_ASSET_TOOL_IDS } from '@/projectSearch/createAssetIds.js';

export const RUN_SCRIPT_ID = 'run-script';
export const DESCRIBE_API_ID = 'describe-api';
export const EXECUTION_MODES = Object.freeze(['tools', 'hybrid', 'code']);
// Scriptable tools a code-mode agent keeps as direct tools too (SRS-20 FR-7.1): only the tool call
// gives check-layout's beauty suggestions and picture (SRS-15 FR-21.1). And only a tool call can ask
// the user before something protected is deleted: a script is refused and told to use it (SRS-38 FR-2.1).
export const CODE_MODE_DIRECT_IDS = Object.freeze(['check-layout', 'delete-shape', 'modify-tokens-set']);

export const CODE_MODE_AGENTS = [
  ...(SWITCHES.scriptsModifier ? ['modifier'] : []),
  ...(SWITCHES.scriptsComponentBuilder ? ['component-builder'] : []),
];
export const getsCodeMode = (agent) => !agent?.isUserCreated && agent?.executionMode === 'hybrid'
  && CODE_MODE_AGENTS.includes(agent?.id);

// The tools that ask on a card before they create (SRS-23 FR-2.12) stay direct: a script has no card.
// So does the ComponentBuilder's create-page: it gets the user back to their page only after a page it
// opened by a tool call (SRS-25 FR-1.6, dsToolHooks.js).
const staysDirect = (agent, id) => getsCodeMode(agent)
  && (CREATE_ASSET_TOOL_IDS.has(id) || (id === 'create-page' && agent.id === 'component-builder'));

/**
 * The code-mode config of an agent. An agent of CODE_MODE_AGENTS has its own scriptable tools on
 * `api`, except those that stay direct. It has get-shape there too, also when it is not a tool of its
 * own: the rules of scripts tell it to read a shape with api.getShape.
 */
export function codeModeOf(agent) {
  if (!getsCodeMode(agent)) return agent?.codeMode;
  const scriptable = new Set(scriptableTools.map((t) => t.id));
  return { ...agent.codeMode, apiToolIds: unique([...(agent.toolIds || []), 'get-shape']).filter((id) => scriptable.has(id) && !staysDirect(agent, id)) };
}

export const FALLBACK_NOTICE =
  'Code mode is unavailable (no script engine is reachable), so this agent is using the classic tools.';

const unique = (list) => [...new Set(list)];

/** Scriptable tools in scope of a config (`apiToolIds` and/or `apiGroups`; both absent = all). */
export function selectApiTools(config, tools = scriptableTools) {
  const ids = Array.isArray(config?.apiToolIds) ? new Set(config.apiToolIds) : null;
  const groups = Array.isArray(config?.apiGroups) ? new Set(config.apiGroups) : null;
  return tools.filter((t) => (!ids || ids.has(t.id)) && (!groups || groups.has(t.group)));
}

export function resolveAgentToolset(agent, { engineAvailable = true, baseToolIds } = {}) {
  const base = Array.isArray(baseToolIds) ? baseToolIds : Array.isArray(agent?.toolIds) ? agent.toolIds : [];
  let mode = EXECUTION_MODES.includes(agent?.executionMode) ? agent.executionMode : 'tools';
  if (getsCodeMode(agent)) mode = 'code';
  if (mode === 'tools') {
    return { mode, effectiveMode: 'tools', toolIds: base, codeToolsEnabled: false, fallback: false, notice: undefined };
  }
  if (!engineAvailable) {
    return { mode, effectiveMode: 'tools', toolIds: base, codeToolsEnabled: false, fallback: true, notice: FALLBACK_NOTICE };
  }
  const scriptable = new Set(scriptableTools.map((t) => t.id));
  const kept = mode === 'code'
    ? base.filter((id) => !scriptable.has(id) || CODE_MODE_DIRECT_IDS.includes(id) || staysDirect(agent, id))
    : base;
  const toolIds = unique([...kept, RUN_SCRIPT_ID, DESCRIBE_API_ID]);
  return { mode, effectiveMode: mode, toolIds, codeToolsEnabled: true, fallback: false, notice: undefined };
}
