import { functionTools } from './functionTools';
import { scriptableTools } from './scriptableTools';
import { imageTools } from './imageTools';
import { ragTools } from './ragTools';
import { iconsTool } from './iconsTool';
import { agentsTools } from './agentsTools';

// Same ids and order as before. Scriptable tools come from scriptableTools (tagged with `group`);
// tools it excludes (e.g. get-user-data) and the non-scriptable modules are added unchanged.
const scriptableById = new Map(scriptableTools.map((t) => [t.id, t]));
const asScriptable = (t) => scriptableById.get(t.id) ?? t;

export const tools = [
  ...functionTools.map(asScriptable),
  ...imageTools,
  ...scriptableTools.filter((t) => t.group !== 'query'),
  ...ragTools,
  ...iconsTool,
  ...agentsTools,
];
