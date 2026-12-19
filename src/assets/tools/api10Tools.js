// SRS-10 tools, split by whether scripts get them as api.* (FR-13.1). Bundled into the plugin
// realm (scriptableTools imports it): no UI imports here or in the modules it imports.
import { toolsPages } from './toolsPages';
import { toolsComponents } from './toolsComponents';
import { toolsTokenThemes } from './toolsTokenThemes';
import { toolsVersions } from './toolsVersions';
import { toolsComments } from './toolsComments';
import { toolsViewport } from './toolsViewport';
import { toolsLibrary } from './toolsLibrary';
import { toolsDesignSystem } from './toolsDesignSystem';
import { toolsShapes10, toolsPrototype10 } from './toolsShapes10';

/** Not for scripts (FR-13.1): they move the user, open the viewer, or touch versions and comments. */
export const NOT_SCRIPTABLE_IDS = new Set([
  'open-page', 'open-prototype', 'focus-shapes', 'set-viewport', 'get-active-users',
  'export-shapes', 'export-file',
  'save-version', 'list-versions', 'restore-version', 'pin-version', 'validate-file',
  'list-comments', 'add-comment', 'reply-comment', 'resolve-comment', 'delete-comment', 'comment-issues',
]);

/** [describe-api group, tools] for every SRS-10 tool module (FR-13.1). */
export const API10_TOOL_GROUPS = [
  ['pages', toolsPages],
  ['library', [...toolsComponents.filter((t) => t.id === 'get-library'), ...toolsLibrary]],
  ['designSystem', toolsDesignSystem],
  ['shapes', toolsShapes10],
  ['prototype', toolsPrototype10],
  ['components', toolsComponents.filter((t) => t.id !== 'get-library')],
  ['themes', toolsTokenThemes],
  // not scriptable (NOT_SCRIPTABLE_IDS): chat only
  ['versions', toolsVersions],
  ['comments', toolsComments],
  ['viewport', toolsViewport],
];

const all = API10_TOOL_GROUPS.flatMap(([, list]) => list);

export const api10ScriptableGroups = API10_TOOL_GROUPS.map(([group, list]) => [group, list.filter((t) => !NOT_SCRIPTABLE_IDS.has(t.id))]);
export const api10NotScriptableTools = all.filter((t) => NOT_SCRIPTABLE_IDS.has(t.id));

/** Every tool id SRS-10 added, including those added to older modules (FR-7.2 to 7.4). */
export const API10_TOOL_IDS = new Set([
  ...all.map((t) => t.id),
  'export-shapes', 'generate-code', 'export-file',
  'remove-interaction', 'modify-interaction', 'modify-flow',
  'add-open-overlay-interaction', 'add-toggle-overlay-interaction',
]);
