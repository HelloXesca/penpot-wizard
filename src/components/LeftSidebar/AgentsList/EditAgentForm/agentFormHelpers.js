// Pure helpers for the agent edit form (SRS-3 FR-7.1, WP-2.3). No React, no stores.

import { EXECUTION_MODES } from '@/codeMode/agentMode.js';
import { ENGINE_PREFERENCES } from '@/codeMode/config.js';

export const DEFAULT_EXECUTION_MODE = 'tools';
export const DEFAULT_ENGINE = 'auto';

export const EXECUTION_MODE_OPTIONS = Object.freeze([
  { value: 'tools', label: 'Tools (classic)', help: 'One tool call per operation. The default; behaviour is unchanged.' },
  { value: 'hybrid', label: 'Hybrid', help: 'Keeps the classic tools and adds run-script for bulk work.' },
  { value: 'code', label: 'Code', help: 'The agent builds designs with short scripts (run-script) instead of individual tool calls.' },
]);

export const ENGINE_OPTIONS = Object.freeze([
  { value: 'auto', label: 'Auto', help: 'Uses the Penpot plugin engine, and falls back to the QuickJS sandbox if it is unavailable.' },
  { value: 'plugin', label: 'Plugin', help: 'Runs scripts inside the Penpot plugin. Scripts may use both api.* and penpot.*.' },
  { value: 'quickjs', label: 'QuickJS sandbox', help: 'Runs scripts in an isolated WebAssembly sandbox. Scripts can only use api.*.' },
]);

export const EXECUTION_MODE_HELP =
  'Code mode lets the agent write scripts for bulk work. If no script engine is available the agent falls back to the classic tools.';
export const ENGINE_HELP = 'Only used when the execution mode is Hybrid or Code.';

export function helpFor(options, value) {
  return options.find((o) => o.value === value)?.help || '';
}

/** Form values for code mode, with defaults for agents that never set them. */
export function readCodeModeFields(agent) {
  const executionMode = EXECUTION_MODES.includes(agent?.executionMode) ? agent.executionMode : DEFAULT_EXECUTION_MODE;
  const engine = ENGINE_PREFERENCES.includes(agent?.codeMode?.engine) ? agent.codeMode.engine : DEFAULT_ENGINE;
  return { executionMode, engine };
}

/**
 * Fields to persist on the agent for the selected execution mode and engine.
 * Defaults are not written (so agents saved before code mode existed stay identical), and the other
 * keys of an existing `codeMode` (limits, surface, ...) are kept.
 * @returns {{ executionMode?: string, codeMode?: object }}
 */
export function buildCodeModeFields({ executionMode, engine }, existingAgent) {
  const out = {};
  if (EXECUTION_MODES.includes(executionMode) && executionMode !== DEFAULT_EXECUTION_MODE) out.executionMode = executionMode;
  const prev = existingAgent?.codeMode && typeof existingAgent.codeMode === 'object' ? existingAgent.codeMode : {};
  const { engine: _drop, ...rest } = prev; // eslint-disable-line no-unused-vars
  const codeMode = { ...rest };
  if (ENGINE_PREFERENCES.includes(engine) && engine !== DEFAULT_ENGINE) codeMode.engine = engine;
  if (Object.keys(codeMode).length > 0) out.codeMode = codeMode;
  return out;
}

/** Notice for the active agent (set by agentsStore when code mode falls back), or null. */
export function getAgentNotice(agentsData, agentId) {
  if (!Array.isArray(agentsData) || !agentId) return null;
  const agent = agentsData.find((a) => a?.id === agentId);
  const notice = agent?.codeModeNotice;
  return typeof notice === 'string' && notice.trim() ? notice : null;
}
