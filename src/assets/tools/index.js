import { functionTools } from './functionTools';
import { scriptableTools } from './scriptableTools';
import { imageTools } from './imageTools';
import { previewTools } from './previewTools';
import { ragTools } from './ragTools';
import { iconsTool } from './iconsTool';
import { agentsTools } from './agentsTools';
import { codeModeTools } from './codeModeTools';
import { skillFsTools } from './skillFsTools';
import { api10NotScriptableTools } from './api10Tools';

// Same ids and order as before. Scriptable tools come from scriptableTools (tagged with `group`);
// tools it excludes (e.g. get-user-data) and the non-scriptable modules are added unchanged.
const scriptableById = new Map(scriptableTools.map((t) => [t.id, t]));
const asScriptable = (t) => scriptableById.get(t.id) ?? t;

export const tools = [
  ...functionTools.map(asScriptable),
  ...imageTools,
  ...previewTools,
  ...scriptableTools.filter((t) => t.group !== 'query'),
  // SRS-10 tools scripts do not get (FR-13.1); the scriptable ones come in through scriptableTools.
  ...api10NotScriptableTools,
  ...ragTools,
  ...iconsTool,
  ...agentsTools,
  // Default code-mode tools (FR-1.1). Agents in hybrid/code mode get per-agent instances (agentsStore).
  ...codeModeTools,
  // SRS-8 FR-6.5: added to every agent in initializeAgents, never user-selectable.
  ...skillFsTools,
];
