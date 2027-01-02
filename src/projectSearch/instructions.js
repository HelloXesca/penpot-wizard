/**
 * SRS-23 FR-2.7: what the agents are told about project search, added to their instructions while
 * the switch is on. The first block also answers the baseline of §7.5: the page tool showed no notes
 * and no library colours, and agents said they had used a brand colour that they had not. Drafts for
 * the owner's review.
 */
import { CREATE_ASSET_TOOL_IDS } from './createGuard.js';

export const PROJECT_SEARCH_RULES = `- glob, grep, read: /project is this file (assets, notes, screen texts, comments), /libraries the connected ones. get-current-page shows no notes, and library colours only as ids on layers.
- Before you build or add one, grep both, also by other words. Reuse: id (and libraryId) in place-component, colour id in libraryColorId.
- Say you used a colour or component only if you applied its id.`;

export const CREATE_AFTER_PARTIAL_RULE = `- After a partial answer, never create a component, library colour, typography or token silently. Search once more with waitForFresh: true. If it is still partial, tell the user what was not fully searched before you create it. If another agent called you, put that in your report; pass on such a statement from an agent you called.`;

/** Agents that can create a reusable asset: by a tool, by a script, or through an agent they call. */
export const canCreateAssets = (agent, toolset) =>
  agent.delegates !== false ||
  !!toolset.codeToolsEnabled ||
  toolset.toolIds.some((id) => CREATE_ASSET_TOOL_IDS.has(id) || id === 'convert-to-component');

export const projectSearchInstructions = (agent, toolset) =>
  `<project_search>\n${PROJECT_SEARCH_RULES}\n${canCreateAssets(agent, toolset) ? `${CREATE_AFTER_PARTIAL_RULE}\n` : ''}</project_search>`;
