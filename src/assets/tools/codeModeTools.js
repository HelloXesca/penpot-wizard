// Code-mode tools: `run-script` and `describe-api` (SRS-3 FR-1.1, FR-3.1, FR-3.2, FR-4.5, AC-8).
//
// createCodeModeTools(agentCtx?) -> [runScriptDef, describeApiDef]   (registry-shaped definitions)
//   agentCtx = { codeMode?: agent.codeMode config,
//                singleTools?: false for an agent that has no single tools (SRS-34 FR-6.1) }
//   execute (`function`) takes (args, options) like every tool here; `options.abortSignal` (AI SDK)
//   is forwarded to runScript, which never throws.
//
// IMPORT CYCLE: this module is imported by assets/tools/index.js, which stores/toolsStore.js imports.
// So it must not import index.js or toolsStore.js. It needs neither: scriptableTools, apiDocs and
// runScript are leaf modules. runScript is still loaded lazily to keep the registry import cheap.

import { z } from 'zod';
import { scriptableTools } from './scriptableTools.js';
import { buildApiIndex, describeApi, scriptableFnNames } from '@/codeMode/apiDocs.js';
import { resolveCodeModeConfig } from '@/codeMode/config.js';
import { selectApiTools, RUN_SCRIPT_ID, DESCRIBE_API_ID } from '@/codeMode/agentMode.js';
import { takeTurnBudget } from '@/stores/turnBudget.js';
import { PAGE_CHANGED } from '@/utils/screenBuild';

const RUN_SCRIPT_DESCRIPTION = `
Run a JavaScript function body (top-level await allowed) that does many Penpot operations in one call, as ONE undo step.
Use it for bulk or repetitive work (many shapes, loops, grids, lists); use the single-operation tools for one-off edits.
The script can call api.<function>(args) (see the API index in your instructions; describe-api gives signatures) and, if allowed, the raw penpot object.
Return only the data you need (for example created ids). Result: { success, result, logs, error, createdShapeIds, stats }.
`;

const runScriptSchema = z.object({
  code: z.string().min(1).describe('JavaScript function body. Use `return` to give back a small JSON value.'),
  description: z.string().optional().describe(
    'Always set it. One line (under 80 characters, starting with a verb) saying what the script does in the design, '
    + 'for example "Build the featured stays section with 3 hotel cards". Shown to the user in the chat.'
  ),
  onError: z.enum(['keep', 'rollback']).optional().describe(
    "On failure: 'keep' (default) leaves the partial result and reports createdShapeIds; 'rollback' deletes the shapes the script created."
  ),
});

const describeApiSchema = z.object({
  names: z.array(z.string()).optional().describe('Function names, for example ["createRectangle", "createText"]'),
  group: z.string().optional().describe('A whole group, for example "shapes", "layout", "tokens"'),
});

/** The config the engine sees: apiGroups are resolved to tool ids because engines filter by ids only. */
function engineConfig(codeMode) {
  const cfg = resolveCodeModeConfig(codeMode);
  if (cfg.apiGroups || cfg.apiToolIds) {
    return { ...cfg, apiToolIds: selectApiTools(cfg).map((t) => t.id) };
  }
  return cfg;
}

const SINGLE_TOOLS_USE = 'use the single-operation tools for one-off edits.';

export function createCodeModeTools(agentCtx = {}) {
  const codeMode = agentCtx?.codeMode;

  const runScriptTool = {
    id: RUN_SCRIPT_ID,
    name: 'RunScriptTool',
    description: agentCtx?.singleTools === false
      ? RUN_SCRIPT_DESCRIPTION.replace(SINGLE_TOOLS_USE, 'a one-off edit is a script of a few lines.')
      : RUN_SCRIPT_DESCRIPTION,
    inputSchema: runScriptSchema,
    function: async (input, options) => {
      // PYA VULN-008: a turn may run at most TURN_LIMITS.scripts scripts in total.
      const overBudget = takeTurnBudget('scripts');
      if (overBudget) return { success: false, result: null, logs: [], error: { name: 'TurnBudgetError', message: overBudget } };
      const { runScript } = await import('@/codeMode/runScript.js');
      const config = engineConfig(codeMode);
      const apiFnNames = [...scriptableFnNames(selectApiTools(config)).values()];
      // SRS-34 FR-8: a Drawer of build-screens draws only while the page of its board is open
      const screen = options?.experimental_context?.screenPage;
      // SRS-37 FR-7.1: a page that the script opened is noted, for the way back
      const { noteScriptComponents, scriptPages } = await import('@/stores/dsToolHooks');
      let result = await scriptPages(options, () => runScript({
        pageId: screen?.id,
        code: input?.code,
        // SRS-34 FR-8.13: a failed script of a screen would leave loose shapes beside its board
        onError: screen ? 'rollback' : input?.onError,
        agentCodeMode: config,
        dropEmpty: agentCtx?.singleTools === false, // SRS-34 FR-6.1
        signal: options?.abortSignal,
        toolCallId: options?.toolCallId,
        deps: { apiFnNames },
      }));
      if (screen && result.error?.message.includes(PAGE_CHANGED)) {
        result.error = { type: 'Aborted', message: screen.refused() };
      }
      // SRS-25 FR-1.6: components made outside the home are told in the result
      if (result.createdComponentIds) {
        result = await noteScriptComponents(result);
      }
      return result;
    },
  };

  const describeApiTool = {
    id: DESCRIBE_API_ID,
    name: 'DescribeApiTool',
    description: `
      Progressive API discovery for run-script. With no arguments returns the grouped index of api.* functions
      (name and one line). With { names } or { group } returns the full TypeScript-like signatures.
    `,
    inputSchema: describeApiSchema,
    function: async (input) => {
      const tools = selectApiTools(resolveCodeModeConfig(codeMode));
      const allIds = scriptableTools.map((t) => t.id);
      const { names, group } = input || {};
      if (!(Array.isArray(names) && names.length) && !group) {
        return { success: true, message: 'API index', payload: { index: buildApiIndex(tools, { allIds }) } };
      }
      const { text, unknown } = describeApi(tools, { names, group, allIds });
      return {
        success: unknown.length === 0 || text.length > 0,
        message: unknown.length ? `Unknown or out-of-scope: ${unknown.join(', ')}` : 'API signatures',
        payload: { signatures: text, ...(unknown.length ? { unknown } : {}) },
      };
    },
  };

  return [runScriptTool, describeApiTool];
}

/** Default instances (no agent config) for the registry. */
export const codeModeTools = createCodeModeTools({});
