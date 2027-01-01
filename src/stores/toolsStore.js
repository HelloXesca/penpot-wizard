import { atom, computed } from 'nanostores';
import { tool } from 'ai';
import { tools } from '@/assets/tools/index.js';
import { AGENT_TOOL_IDS } from '@/assets/tools/agentsTools';
import { SKILL_TOOL_IDS, currentToolId } from '@/skills/toolIds';
import { withApproval } from './approvalStore';
import { withCreateCheck } from '@/projectSearch/createGuard';
import { withHomeNote, withPageReturn } from './dsToolHooks';
import { pageTool } from '@/utils/pageParts';
import { BUILD_SCREENS_ID } from '@/utils/screenBuild';
import { onRelocationSwitch, relocationBuilt } from '@/utils/relocationSwitch';
import { withoutMade } from '@/codeMode/facadeCore';

let toolsInitialized = false;

// Base atom for tools data
export const $toolsData = atom(tools);

// SRS-25 §9.4: while relocation is switched off, no agent, list or lookup gets its tool
const $relocation = atom(relocationBuilt());
onRelocationSwitch(() => $relocation.set(relocationBuilt()));
const offered = (t) => t.id !== 'plan-relocation' || relocationBuilt();

/** Tools available for user selection (excludes system agent tools and the skill tools, SRS-8 FR-6.5) */
export const $userSelectableTools = computed([$toolsData, $relocation], (toolsData) =>
  toolsData.filter((t) => offered(t) && !AGENT_TOOL_IDS.includes(t.id) && !SKILL_TOOL_IDS.includes(t.id) && t.id !== BUILD_SCREENS_ID)
);

/** SRS-8 FR-7.3: what the chat stores for a tool's output (the model still gets the full output). */
export const storedToolOutput = (toolName, output) => {
  // SRS-23 FR-1.1: an old tool name stores what the new tool allows.
  const id = currentToolId(toolName);
  const def = $toolsData.get().find((t) => t.id === id);
  if (!def?.toStoredOutput) return output;
  try {
    return def.toStoredOutput(output);
  } catch {
    return output;
  }
};

// Derived functions for getters
export const getToolById = (toolId) => {
  const toolsData = $toolsData.get();
  return toolsData.find(t => t.id === toolId && offered(t)) || null;
};

export const getToolsByIds = (toolIds) => {
  const toolsData = $toolsData.get();
  return toolsData.filter(tool => toolIds.includes(tool.id) && offered(tool))
};

// SRS-38 FR-1.4: a tool used from the chat while a script runs gets those ids too; the agent does not.
const quiet = (fn) => (...args) => {
  const out = fn(...args);
  const clean = (r) => (r?.payload ? { ...r, payload: withoutMade(r.payload) } : r);
  return typeof out?.then === 'function' ? out.then(clean) : out;
};

// Initialize tools uniformly - all tools have a function property
const initializeTool = async (toolDef) => {
  const def = pageTool(toolDef); // SRS-37 FR-13: a long page read comes in parts
  const toolInstance = tool({
    id: toolDef.id,
    name: toolDef.name,
    description: def.description,
    inputSchema: def.inputSchema,
    // PYA VULN-004: destructive tools wait for the user's approval in the chat.
    // SRS-23 FR-2.12: creating tools ask first after a search that was partial for indexing.
    // SRS-25 FR-1.6: the note about a component outside the home, and the page of the user.
    execute: withApproval(toolDef.id, withCreateCheck(toolDef.id,
      withPageReturn(toolDef.id, withHomeNote(toolDef.id, quiet(def.function))))),
    // Optional: what the model sees (e.g. render-preview sends an image, the chat keeps the JSON).
    ...(toolDef.toModelOutput ? { toModelOutput: toolDef.toModelOutput } : {}),
    // OpenAI Responses API: an unset `strict` means strict-mode schemas, which return empty/500 responses with large tool sets.
    strict: false,
  });

  return {
    ...toolDef,
    instance: toolInstance,
    type: 'function',
  };
};

// Action function for initializing tools
export const initializeTools = async () => {
  if (toolsInitialized) {
    return true;
  }

  try {
    const allTools = await Promise.all(
      tools.map(async (toolDef) => {
        try {
          return await initializeTool(toolDef);
        } catch (error) {
          console.error(`Failed to initialize tool ${toolDef.id}:`, error);
          return toolDef;
        }
      })
    );

    $toolsData.set(allTools);
    toolsInitialized = true;
    return true;
  } catch (error) {
    console.error('Failed to initialize tools:', error);
    return false;
  }
};
