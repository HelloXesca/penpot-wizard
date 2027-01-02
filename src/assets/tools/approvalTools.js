// PYA VULN-004: tools that change the shared file in a way that is hard to undo, or that act on
// other people's work. The user approves each call in the chat before it runs. They are kept out
// of scripts (api.*) so a script cannot run them without that approval.
// Bundled into the plugin realm too (scriptableTools imports it): no UI imports here.
export const APPROVAL_TOOL_IDS = new Set([
  'delete-page',
  'restore-version',
  'delete-component',
  'remove-tokens-set',
  'delete-token-theme',
  'delete-comment',
]);

// SRS-38 FR-3.1: these ask only when something protected would go; scripts keep them and are refused then
export const ASKS_SOMETIMES = new Set(['delete-shape', 'modify-tokens-set']);

export const needsApproval = (toolId) => APPROVAL_TOOL_IDS.has(toolId);
