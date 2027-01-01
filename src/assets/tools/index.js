import { functionTools } from './functionTools';
import { scriptableTools } from './scriptableTools';
import { imageTools } from './imageTools';
import { previewTools } from './previewTools';
import { lookAtTools } from './lookAtTool';
import { beautyTools } from './beautyTools';
import { designSystemTools } from './designSystemTools';
import { judgeTools } from './judgeTools';
import { ragTools } from './ragTools';
import { iconsTool } from './iconsTool';
import { agentsTools } from './agentsTools';
import { buildScreensTools } from './buildScreensTool';
import { codeModeTools } from './codeModeTools';
import { skillFsTools } from './skillFsTools';
import { api10NotScriptableTools, API10_TOOL_GROUPS, NOT_SCRIPTABLE_IDS } from './api10Tools';
import { toolsTokens } from './toolsTokens';
import { needsApproval } from './approvalTools';
// UI-side tools (they keep files in a UI store); not bundled into the plugin realm. export-file
// (blockedExportTools) stays out until Penpot fixes currentFile.export (SRS-10 FR-8.2, S-7).
import { toolsExport } from './toolsExport';

// Same ids and order as before. Scriptable tools come from scriptableTools (tagged with `group`);
// tools it excludes (e.g. get-user-data) and the non-scriptable modules are added unchanged.
const scriptableById = new Map(scriptableTools.map((t) => [t.id, t]));
const asScriptable = (t) => scriptableById.get(t.id) ?? t;

export const tools = [
  ...functionTools.map(asScriptable),
  ...imageTools,
  ...previewTools,
  ...lookAtTools,
  ...beautyTools,
  ...designSystemTools, // SRS-25 FR-3.5: not scriptable
  ...judgeTools, // SRS-16 FR-5.1: not in scriptableTools, so scripts do not get it
  ...scriptableTools.filter((t) => t.group !== 'query'),
  // SRS-10 tools scripts do not get (FR-13.1); the scriptable ones come in through scriptableTools.
  ...api10NotScriptableTools,
  // PYA VULN-004: the other tools the user approves. In the chat only, never api.*
  ...[...toolsTokens, ...API10_TOOL_GROUPS.flatMap(([, list]) => list)]
    .filter((t) => needsApproval(t.id) && !NOT_SCRIPTABLE_IDS.has(t.id)),
  ...toolsExport,
  ...ragTools,
  ...iconsTool,
  ...agentsTools,
  ...buildScreensTools, // SRS-34 FR-8.1: added to the directors in buildAgentRuntime
  // Default code-mode tools (FR-1.1). Agents in hybrid/code mode get per-agent instances (agentsStore).
  ...codeModeTools,
  // SRS-8 FR-6.5: added to every agent in initializeAgents, never user-selectable.
  ...skillFsTools,
];
