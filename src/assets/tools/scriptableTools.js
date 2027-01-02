// Tools exposed to scripts as `api.*` (SRS-3 FR-2). Tools that call the LLM, other agents,
// the network, RAG, or the UI (imageTools, ragTools, iconsTool, agentsTools) are NOT here.
// This module is bundled into the plugin realm: import only modules that are safe there.
import { functionTools } from './functionTools';
import { toolsCreateShapes } from './toolsCreateShapes';
import { toolsModifyShapes } from './toolsModifyShapes';
import { toolsCompoundShapes } from './toolsCompoundShapes';
import { toolsLayoutShapes } from './toolsLayoutShapes';
import { toolsInteractions } from './toolsInteractions';
import { toolsFlows } from './toolsFlows';
import { toolsReorderShapes } from './toolsReorderShapes';
import { toolsTokens } from './toolsTokens';
import { api10ScriptableGroups } from './api10Tools';
import { needsApproval } from './approvalTools';

// Tools whose payload carries NEWLY created shapes (ids go to the run ledger for rollback).
// Value: payload keys holding the new shape, or its id. Conversions and ungroup are left out on purpose.
export const CREATED_SHAPE_PAYLOAD_KEYS = {
  'create-rectangle': ['shape'],
  'create-ellipse': ['shape'],
  'create-text': ['shape'],
  'create-path': ['shape'],
  'create-board': ['shape'],
  'create-boolean': ['shape'],
  'clone-shape': ['shape'],
  'group-shapes': ['group'],
  'import-svg': ['shape'],
  'place-component': ['instanceId'], // the copy is the run's own: a rollback deletes it
};

// Query tools not useful in scripts.
const EXCLUDED_IDS = new Set(['get-user-data']);

// Tools the user approves in the chat (PYA VULN-004) are not for scripts either.
const tag = (group, list) => list
  .filter((t) => !EXCLUDED_IDS.has(t.id) && !needsApproval(t.id))
  .map((t) => ({
    ...t,
    group,
    ...(CREATED_SHAPE_PAYLOAD_KEYS[t.id] ? { createsShapes: CREATED_SHAPE_PAYLOAD_KEYS[t.id] } : {}),
  }));

export const scriptableTools = [
  ...tag('query', functionTools),
  ...tag('shapes', toolsCreateShapes),
  ...tag('modify', toolsModifyShapes),
  ...tag('compound', toolsCompoundShapes),
  ...tag('layout', toolsLayoutShapes),
  ...tag('interactions', toolsInteractions),
  ...tag('flows', toolsFlows),
  ...tag('reorder', toolsReorderShapes),
  ...tag('tokens', toolsTokens),
  // SRS-10 FR-13.1
  ...api10ScriptableGroups.flatMap(([group, list]) => tag(group, list)),
];
