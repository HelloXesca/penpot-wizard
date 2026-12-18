// AC-2 benchmark harness (SRS-3 WP-3.3): the same drawing tasks through a REAL AI SDK ToolLoopAgent in
// two modes, against the in-memory fake Penpot host (real dispatch and scriptRunner over the fake).
//
//   classic  agent has the classic scriptable tools as individual tool calls
//   code     hybrid agent: the same classic tools plus run-script and describe-api, production prompt block
//
// runBenchmark({ tasks?, modes?, runs?, modelId?, makeModel, maxSteps?, budgetUsd?, log? }) -> report
//   makeModel({ task, mode, run }) -> LanguageModel (real provider, or the scripted model in dry-run)
//
// Nothing in here reads or prints credentials. Error text is passed through redact().
//
// Fidelity caveats: the fake host is not Penpot (no layout engine, no rendering, fills/ids only; see
// benchHost.js; ids are UUID-shaped aliases because the tool schemas require z.uuid()), and the agent tool list is the drawer's scriptable tools, not the whole production list.

import { ToolLoopAgent, tool, stepCountIs } from 'ai';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { drawerAgent } from '@/assets/agents/drawerAgent';
import { scriptableTools } from '@/assets/tools/scriptableTools';
import { createCodeModeTools } from '@/assets/tools/codeModeTools';
import { selectApiTools, RUN_SCRIPT_ID, DESCRIBE_API_ID } from '@/codeMode/agentMode';
import { buildCodeModePrompt } from '@/codeMode/prompt';
import { resolveCodeModeConfig } from '@/codeMode/config';
import { scriptableFnNames } from '@/codeMode/apiDocs';
import { runScript, createMutex } from '@/codeMode/runScript';
import { createBenchHost } from './benchHost.js';
import { TASKS, getTask } from './tasks.js';

// COMMON_AGENT_INSTRUCTIONS lives in assets/tools/agentsTools.js, which imports the agents store (a
// browser-only import cycle). Read the constant's text from the source instead of importing it.
function loadCommonInstructions() {
  try {
    const src = readFileSync(fileURLToPath(new URL('../../assets/tools/agentsTools.js', import.meta.url)), 'utf8');
    const m = src.match(/COMMON_AGENT_INSTRUCTIONS = `([\s\S]*?)`;/);
    if (m) return m[1];
  } catch {
    // fall through
  }
  return '\n<context>\n- You work in Penpot, a professional vector design and user interface software.\n</context>\n';
}
const COMMON_AGENT_INSTRUCTIONS = loadCommonInstructions();

export const MODES = ['classic', 'code'];
export const DEFAULTS = { runs: 1, modelId: 'gpt-4o-mini', maxSteps: 25, budgetUsd: 1.5 };

/** USD per 1M tokens { in, out }. Estimates for the spend guard, check the provider price list. */
export const PRICES = {
  'gpt-4o-mini': { in: 0.15, out: 0.6 },
  'gpt-4.1-mini': { in: 0.4, out: 1.6 },
};
const FALLBACK_PRICE = { in: 2.5, out: 10 }; // unknown models are priced high so the guard errs on the safe side

export function estimateCostUsd(modelId, inputTokens = 0, outputTokens = 0) {
  const p = PRICES[modelId] || FALLBACK_PRICE;
  return (inputTokens * p.in + outputTokens * p.out) / 1e6;
}

/** Remove anything key-like (and an explicit secret) from text that may be logged or written. */
export function redact(text, secret) {
  let s = String(text ?? '');
  if (secret) s = s.split(secret).join('[redacted]');
  return s
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, '[redacted]')
    .replace(/Bearer\s+[A-Za-z0-9._-]{8,}/gi, 'Bearer [redacted]')
    .replace(/(api[-_]?key|authorization)(["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1$2[redacted]');
}

export class BudgetExceededError extends Error {
  constructor(spent, budget) {
    super(`budget exceeded: estimated ${spent.toFixed(4)} USD > ${budget} USD`);
    this.name = 'BudgetExceededError';
  }
}

// ---------------------------------------------------------------------------
// agent assembly

function buildArm(mode, host, counters) {
  const scriptableIds = new Set(scriptableTools.map((t) => t.id));
  const classicIds = drawerAgent.toolIds.filter((id) => scriptableIds.has(id));
  const defs = classicIds.map((id) => scriptableTools.find((t) => t.id === id));
  const tools = {};

  const count = (id, result) => {
    counters.toolCalls += 1;
    counters.byTool[id] = (counters.byTool[id] || 0) + 1;
    if (result && result.success === false) counters.toolErrors += 1;
  };

  // 'code' arm = executionMode 'code': the classic scriptable tools are replaced by run-script + describe-api.
  for (const def of mode === 'code' ? [] : defs) {
    tools[def.id] = tool({
      description: def.description,
      inputSchema: def.inputSchema,
      execute: async (input, options) => {
        let result;
        try {
          result = await def.function(input, options);
        } catch (e) {
          result = { success: false, message: redact(e?.message) };
        }
        count(def.id, result);
        return result;
      },
    });
  }

  let instructions = COMMON_AGENT_INSTRUCTIONS + (drawerAgent.system || '');

  if (mode === 'code') {
    const config = resolveCodeModeConfig(drawerAgent.codeMode);
    const apiTools = selectApiTools(config);
    const apiFnNames = [...scriptableFnNames(apiTools).values()];
    const mutex = createMutex();
    for (const def of createCodeModeTools({ codeMode: drawerAgent.codeMode })) {
      if (def.id === RUN_SCRIPT_ID) {
        tools[def.id] = tool({
          description: def.description,
          inputSchema: def.inputSchema,
          execute: async (input, options) => {
            // Same call as the production run-script tool, with the fake host as the plugin bridge.
            const result = await runScript({
              code: input?.code,
              onError: input?.onError,
              agentCodeMode: { ...config, apiToolIds: apiTools.map((t) => t.id) },
              signal: options?.abortSignal,
              toolCallId: options?.toolCallId,
              deps: { sendMessageToPlugin: host.sendMessageToPlugin, mutex, debug() {}, apiFnNames },
            });
            if (process.env.BENCH_TRACE) console.log('TRACE_CODE\n' + input?.code + '\nTRACE_RESULT ' + JSON.stringify(result).slice(0, 700));
            count(def.id, result);
            counters.scriptRuns += 1;
            if (result && result.success === false) counters.scriptErrors += 1;
            return result;
          },
        });
      } else if (def.id === DESCRIBE_API_ID) {
        tools[def.id] = tool({
          description: def.description,
          inputSchema: def.inputSchema,
          execute: async (input, options) => {
            const result = await def.function(input, options);
            count(def.id, result);
            return result;
          },
        });
      }
    }
    instructions += '\n' + buildCodeModePrompt({ surface: config.surface, engine: config.engine, tools: apiTools });
  }
  return { tools, instructions, toolIds: Object.keys(tools) };
}

const median = (list) => {
  const v = list.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

export async function runOne({ task, mode, model, modelId, maxSteps, secret }) {
  const host = createBenchHost({ tools: scriptableTools });
  host.install();
  const counters = { toolCalls: 0, toolErrors: 0, byTool: {}, scriptRuns: 0, scriptErrors: 0 };
  const started = Date.now();
  let steps = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let error = null;
  let hitStepCap = false;
  let finishReason = null;
  let textSnippet = '';
  try {
    const { tools, instructions } = buildArm(mode, host, counters);
    // OpenAI treats an absent `strict` as strict-mode schemas; with ~23 large tools the response comes back empty/incomplete.
    for (const t of Object.values(tools)) t.strict = false;
    const agent = new ToolLoopAgent({
      model,
      instructions,
      tools,
      stopWhen: stepCountIs(maxSteps),
      // strict JSON schema inflates and (with all 23 classic tools) breaks the OpenAI request: empty "incomplete" response
      providerOptions: { openai: { strictJsonSchema: false } },
    });
    const result = await agent.generate({ prompt: task.prompt });
    steps = result.steps.length;
    inputTokens = result.totalUsage?.inputTokens ?? 0;
    outputTokens = result.totalUsage?.outputTokens ?? 0;
    hitStepCap = steps >= maxSteps && result.finishReason === 'tool-calls';
    finishReason = result.finishReason;
    textSnippet = redact(String(result.text || ''), secret).slice(0, 300);
  } catch (e) {
    // never keep request bodies, headers or the error object itself: message text only, redacted
    error = redact(e?.message || String(e), secret).slice(0, 500);
  } finally {
    host.uninstall();
  }
  const wallMs = Date.now() - started;
  const snapshot = host.snapshot();
  const check = task.check(snapshot);
  return {
    task: task.id,
    mode,
    steps,
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    wallMs,
    toolCalls: counters.toolCalls,
    toolErrors: counters.toolErrors,
    scriptRuns: counters.scriptRuns,
    scriptErrors: counters.scriptErrors,
    toolCallsByTool: counters.byTool,
    shapesCreated: snapshot.length,
    finishReason,
    textSnippet,
    passed: check.passed && !error,
    failedChecks: check.failed,
    checksTotal: check.total,
    hitStepCap,
    error,
    costUsd: estimateCostUsd(modelId, inputTokens, outputTokens),
  };
}

export function aggregate(runs) {
  const groups = new Map();
  for (const r of runs) {
    const key = `${r.task}|${r.mode}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  return [...groups.values()].map((g) => ({
    task: g[0].task,
    mode: g[0].mode,
    runs: g.length,
    passRate: g.filter((r) => r.passed).length / g.length,
    medianSteps: median(g.map((r) => r.steps)),
    medianInputTokens: median(g.map((r) => r.inputTokens)),
    medianOutputTokens: median(g.map((r) => r.outputTokens)),
    medianTotalTokens: median(g.map((r) => r.totalTokens)),
    medianWallMs: median(g.map((r) => r.wallMs)),
    medianToolCalls: median(g.map((r) => r.toolCalls)),
    medianShapes: median(g.map((r) => r.shapesCreated)),
    errors: g.filter((r) => r.error).length,
  }));
}

/** classic/code ratios per task (AC-2: round trips target >= 3). */
export function compare(aggregates) {
  const out = [];
  for (const id of new Set(aggregates.map((a) => a.task))) {
    const c = aggregates.find((a) => a.task === id && a.mode === 'classic');
    const k = aggregates.find((a) => a.task === id && a.mode === 'code');
    if (!c || !k) continue;
    const ratio = (a, b) => (a && b ? a / b : null);
    out.push({
      task: id,
      stepsRatio: ratio(c.medianSteps, k.medianSteps),
      inputTokensRatio: ratio(c.medianInputTokens, k.medianInputTokens),
      totalTokensRatio: ratio(c.medianTotalTokens, k.medianTotalTokens),
      wallTimeRatio: ratio(c.medianWallMs, k.medianWallMs),
      classicPassRate: c.passRate,
      codePassRate: k.passRate,
    });
  }
  return out;
}

export async function runBenchmark({
  tasks = TASKS.map((t) => t.id),
  modes = MODES,
  runs = DEFAULTS.runs,
  modelId = DEFAULTS.modelId,
  makeModel,
  maxSteps = DEFAULTS.maxSteps,
  budgetUsd = DEFAULTS.budgetUsd,
  secret,
  log = () => {},
} = {}) {
  if (typeof makeModel !== 'function') throw new Error('makeModel is required');
  const results = [];
  let spent = 0;
  let aborted = null;
  outer: for (let run = 1; run <= runs; run++) {
    for (const taskId of tasks) {
      const task = getTask(taskId);
      if (!task) throw new Error(`unknown task: ${taskId}`);
      for (const mode of modes) {
        if (spent >= budgetUsd) {
          aborted = new BudgetExceededError(spent, budgetUsd).message;
          break outer;
        }
        const r = await runOne({ task, mode, model: makeModel({ task, mode, run }), modelId, maxSteps, secret });
        r.run = run;
        results.push(r);
        spent += r.costUsd;
        log(`run ${run} ${task.id} ${mode}: steps=${r.steps} tokens=${r.totalTokens} pass=${r.passed}`);
        if (spent > budgetUsd) {
          aborted = new BudgetExceededError(spent, budgetUsd).message;
          break outer;
        }
      }
    }
  }
  const aggregates = aggregate(results);
  return {
    meta: { modelId, runs, maxSteps, budgetUsd, tasks, modes, estimatedSpendUsd: Number(spent.toFixed(6)), aborted },
    runs: results,
    aggregates,
    comparison: compare(aggregates),
  };
}
