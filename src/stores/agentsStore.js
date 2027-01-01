import { atom, computed } from 'nanostores';
import { persistentAtom } from '@nanostores/persistent';
import { ToolLoopAgent, tool, stepCountIs } from 'ai';
import { agents } from '@/assets/agents/agents';
import { AGENT_TOOL_IDS, COMMON_AGENT_INSTRUCTIONS } from '@/assets/tools/agentsTools';
import { withPageInstructions } from '@/utils/pageSummary';
import { BUILD_SCREENS_ID, BUILD_SCREENS_INSTRUCTIONS, getsBuildScreens } from '@/utils/screenBuild';
import { projectSearchInstructions } from '@/projectSearch/instructions';
import { reuseInstructions } from '@/assets/agents/reuseInstructions';
import { projectSearchOn } from '@/projectSearch/switch';
import { $isConnected } from '@/stores/settingsStore';
import { createModelInstance } from '@/utils/modelUtils';
import { getTurnModelId, getTurnSkills } from '@/stores/streamingMessageStore';
import { skillCallSettings, repairLegacySkillToolCall } from '@/skills/agentSkills';
import { SKILL_TOOL_IDS } from '@/skills/toolIds';
import { SEARCH_COMMENTS_HINT } from '@/assets/tools/toolsComments';
import { getToolsByIds } from '@/stores/toolsStore';
import { createCodeModeTools } from '@/assets/tools/codeModeTools';
import {
  resolveAgentToolset, selectApiTools, getsCodeMode, codeModeOf, RUN_SCRIPT_ID, DESCRIBE_API_ID,
} from '@/codeMode/agentMode';
import { buildCodeModePrompt } from '@/codeMode/prompt';
import { getsUi } from '@/codeMode/uiHelpers';
import { resolveCodeModeConfig } from '@/codeMode/config';
import { $codeModeStatus } from '@/codeMode/status';
import { createProbeRetry } from '@/codeMode/probeRetry';
import { $userAgents } from '@/stores/userAgentsStore';
import { onRelocationSwitch, relocationBuilt } from '@/utils/relocationSwitch';

// Agents no longer depend on the model (SRS-7 NFR-1): they are built once, and rebuilt only when
// the agent list or the code-mode engine changes.
let agentsInitialized = false;

$userAgents.listen(() => {
  if (!agentsInitialized) {
    return;
  }
  agentsInitialized = false;
  initializeAgents();
});

// Re-initialise when the code-mode engine becomes (un)available (FR-7.3).
let lastEngineAvailable = $codeModeStatus.get().available;
$codeModeStatus.listen((status) => {
  if (status.available === lastEngineAvailable) return;
  lastEngineAvailable = status.available;
  if (!agentsInitialized) return;
  agentsInitialized = false;
  initializeAgents();
});

// SRS-25 §9.4: the agents list, and use, `plan-relocation` only while relocation is switched on
const $relocation = atom(relocationBuilt());
onRelocationSwitch(() => {
  $relocation.set(relocationBuilt());
  if (!agentsInitialized) return;
  agentsInitialized = false;
  initializeAgents();
});
const offeredTools = (agent) => (relocationBuilt() || !agent.toolIds?.includes('plan-relocation')
  ? agent
  : { ...agent, toolIds: agent.toolIds.filter((id) => id !== 'plan-relocation') });

// Non-blocking engine probe so $codeModeStatus.available gets populated. Never throws; in
// standalone/test mode the probe simply reports unavailable. A failed probe is retried
// (createProbeRetry) until it succeeds; the success flips $codeModeStatus.available, which
// re-initialises the agents with the code tools and clears the fallback notice.
const engineProbe = createProbeRetry({
  probe: async () => {
    await import('@/codeMode/runScript'); // registers the plugin engine
    const { defaultRegistry } = await import('@/codeMode/engines/selectEngine');
    defaultRegistry.invalidate('plugin'); // never reuse a cached failure
    return defaultRegistry.probe('plugin');
  },
});
const triggerEngineProbe = () => {
  if ($codeModeStatus.get().available) return;
  engineProbe.start();
};

/**
 * Tools and instructions for one agent. Agents without `executionMode` get exactly the classic
 * tool list and prompt (AC-10); hybrid/code agents get per-agent run-script/describe-api and the
 * code-mode prompt block (unless no engine is available: classic fallback).
 */
/** SRS-6 FR-4: who the agent is, for the delegation tools. */
export const identityInstructions = (agentId) => `<identity>
- Your agent id is "${agentId}". Never use send-query-to-agent or pass-conversation-to-agent with "${agentId}".
- If another agent called you (the message has "calledBy" and "delegationChain"), never send work to any agent in that chain. Do the work with your own tools, or split it among specialists that are not in the chain.
</identity>`;

/** AI SDK default for ToolLoopAgent; agents with long builds raise it with `maxSteps`. */
export const DEFAULT_MAX_STEPS = 20;

/**
 * SRS-7 FR-4: the model of one call. The call's context names it (the turn's model, passed down
 * to sub-agents); without one, the running turn's model; else the level in the picker.
 */
export const modelIdForCall = (context) =>
  (context && typeof context.modelId === 'string' && context.modelId) || getTurnModelId() || undefined;

/**
 * A ToolLoopAgent whose model is chosen per call (SRS-7 NFR-1): `prepareCall` swaps in the model
 * named by `experimental_context.modelId`, so one instance serves every intelligence level.
 */
export const createAgentInstance = ({ instructions, tools, maxSteps, agentId }) => new ToolLoopAgent({
  model: createModelInstance(),
  instructions,
  tools,
  stopWhen: stepCountIs(maxSteps ?? DEFAULT_MAX_STEPS),
  // SRS-23 FR-1.1: old skill tool names (saved skills, user skills) run the new tools.
  experimental_repairToolCall: repairLegacySkillToolCall,
  // SRS-8 FR-6.1, FR-6.5: skills listed and loaded for this agent come from the turn snapshot, so
  // agents are never rebuilt when skills change.
  prepareCall: (args) => ({
    ...args,
    model: createModelInstance(modelIdForCall(args.experimental_context)),
    ...(agentId ? skillCallSettings(agentId, args, getTurnSkills()) : {}),
  }),
});

/** SRS-8 FR-6.5: the file tools (glob, read, grep), in every agent's toolset. */
export const withSkillTools = (tools) => {
  const out = { ...tools };
  for (const t of getToolsByIds(SKILL_TOOL_IDS)) if (t.instance) out[t.id] = t.instance;
  // SRS-23: with grep and project search on, list-comments says where all comments are searched.
  const list = out['list-comments'];
  if (projectSearchOn() && out.grep && list) out['list-comments'] = { ...list, description: `${list.description}${SEARCH_COMMENTS_HINT}` };
  return out;
};

export const buildAgentRuntime = (definition, { engineAvailable } = {}) => {
  const agent = offeredTools(definition);
  // Leaf agents (delegates: false) do not get the delegation tools; they only build.
  const classicIds = [
    ...(agent.delegates === false ? [] : AGENT_TOOL_IDS),
    ...(getsBuildScreens(agent) ? [BUILD_SCREENS_ID] : []), // SRS-34 FR-8.1
    ...(agent.toolIds || []),
  ];
  const toolset = resolveAgentToolset(agent, { engineAvailable, baseToolIds: classicIds });
  const classic = getToolsByIds(toolset.toolIds.filter((id) => id !== RUN_SCRIPT_ID && id !== DESCRIBE_API_ID));
  const tools = classic.reduce((acc, t) => {
    acc[t.id] = t.instance;
    return acc;
  }, {});
  // Common instructions prepended to all agents (not in agent config)
  let instructions = withPageInstructions(COMMON_AGENT_INSTRUCTIONS, agent) + (agent.system || '');
  // SRS-6 FR-4: agents that can delegate learn their own id, so they never pick themselves.
  if (agent.delegates !== false) instructions += '\n' + identityInstructions(agent.id);
  // SRS-26 FR-6.1, FR-6.5: the agents that build look for a component before they draw.
  if (agent.reuseFirst) instructions += '\n' + reuseInstructions({ searchOn: projectSearchOn() });

  if (toolset.codeToolsEnabled) {
    for (const def of createCodeModeTools({ codeMode: codeModeOf(agent), ui: getsUi(agent), singleTools: !getsCodeMode(agent) })) {
      if (!toolset.toolIds.includes(def.id)) continue;
      tools[def.id] = tool({
        description: def.description,
        inputSchema: def.inputSchema,
        execute: def.function,
        strict: false,
      });
    }
    const config = resolveCodeModeConfig(codeModeOf(agent));
    instructions += '\n' + buildCodeModePrompt({
      surface: config.surface,
      engine: config.engine,
      tools: selectApiTools(config),
      ui: getsUi(agent),
      singleTools: !getsCodeMode(agent),
      hint: getsCodeMode(agent) ? agent.scriptHint : undefined,
    });
  }
  // SRS-23 FR-2.7: only while project search is on.
  if (projectSearchOn()) instructions += '\n' + projectSearchInstructions(agent, toolset);
  // SRS-34 FR-8.1: last, so it stands after what the code mode block says about run-script.
  if (getsBuildScreens(agent)) instructions += '\n' + BUILD_SCREENS_INSTRUCTIONS;
  // one script is one step (SRS-34 FR-6.1): an agent that only writes scripts may need more of them
  // without an engine a listed agent works with its tools, and so with their steps
  const maxSteps = (getsCodeMode(agent) && toolset.effectiveMode === 'code' && agent.codeMaxSteps) || agent.maxSteps;
  return { tools, instructions, toolset, maxSteps };
};

// Base atoms for predefined agents data
const $predefinedAgents = atom(
  agents.map((agent) => ({
    ...agent,
    isUserCreated: false,
  }))
);

// Computed atom that combines predefined and user-created agents (always available, no API needed)
export const $combinedAgents = computed(
  [$predefinedAgents, $userAgents, $relocation],
  (predefinedAgents, userAgents) => {
    const markedUserAgents = userAgents.map(agent => ({
      ...agent,
      isUserCreated: true,
      icon: agent.icon || 'UserCircleIcon',
    }));
    return [...predefinedAgents, ...markedUserAgents].map(offeredTools);
  }
);

// Atom for initialized agents (with AI instances)
export const $agentsData = atom([]);

// Persistent atom for active agent - saved to localStorage
export const $activeAgent = persistentAtom(
  'activeAgent',
  agents.length > 0 ? agents[0].id : null,
  {
    encode: JSON.stringify,
    decode: JSON.parse,
  }
);

export const getAgentById = (agentId) => {
  const agentsData = $agentsData.get();
  return agentsData.find(d => d.id === agentId) || null;
};

export const setActiveAgent = (agentId) => {
  $activeAgent.set(agentId);
};

export const initializeAgents = () => {
  const agentsData = $combinedAgents.get();
  const isConnected = $isConnected.get();

  if (!isConnected || agentsInitialized) {
    return;
  }

  try {
    const engineAvailable = $codeModeStatus.get().available;
    if (agentsData.some((a) => a.executionMode && a.executionMode !== 'tools')) triggerEngineProbe();

    const updatedAgents = agentsData.map(agent => {
      try {
        const { tools, instructions, toolset, maxSteps } = buildAgentRuntime(agent, { engineAvailable });

        const agentInstance = createAgentInstance({
          instructions,
          tools: withSkillTools(tools),
          maxSteps,
          agentId: agent.id,
        });

        return {
          ...agent,
          ...(toolset.mode !== 'tools'
            ? { codeModeEffectiveMode: toolset.effectiveMode, codeModeNotice: toolset.notice }
            : {}),
          instance: agentInstance
        };
      } catch (error) {
        console.error(`Failed to initialize agent ${agent.id}:`, error);
        return {
          ...agent,
          instance: undefined,
        };
      }
    });

    $agentsData.set(updatedAgents);
    agentsInitialized = true;

    const activeAgentId = $activeAgent.get();
    const activeAgentExists = updatedAgents.some(a => a.id === activeAgentId);

    if (!activeAgentExists && updatedAgents.length > 0) {
      $activeAgent.set(updatedAgents[0].id);
    }
  } catch (error) {
    console.error('Failed to initialize agents:', error);
  }
};
