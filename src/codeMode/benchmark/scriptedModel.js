// Deterministic scripted language model for the benchmark dry run (SRS-3 WP-3.3).
//
// createScriptedModel(planFactory) -> MockLanguageModelV3 (ai/test)
//   planFactory() returns a generator. It yields a batch (array) of tool calls { toolName, input };
//   the next .next(results) call receives the parsed tool outputs of that batch, in order. When the
//   generator returns, the model answers with a final text.
// Token usage is SYNTHETIC (characters / 4 of the prompt incl. tool definitions, and of the output).
// It only exercises the accounting; it says nothing about a real model.

import { MockLanguageModelV3 } from 'ai/test';
import { flattenTree } from './tasks.js';

const BATCH = 6; // classic tool calls per step (the model batches independent calls)
const tokens = (v) => Math.ceil((typeof v === 'string' ? v : JSON.stringify(v ?? '')).length / 4);

function parseToolResults(prompt) {
  const last = [...prompt].reverse().find((m) => m.role === 'tool');
  const out = [];
  for (const part of last?.content || []) {
    if (part.type !== 'tool-result') continue;
    const o = part.output;
    out.push(o && o.type === 'json' ? o.value : o && 'value' in o ? o.value : o);
  }
  return out;
}

export function createScriptedModel(planFactory, { modelId = 'scripted-dry-run' } = {}) {
  const plan = planFactory();
  let n = 0;
  let finished = false;
  return new MockLanguageModelV3({
    provider: 'scripted',
    modelId,
    doGenerate: async (options) => {
      const results = n === 0 ? undefined : parseToolResults(options.prompt);
      const next = finished ? { done: true } : plan.next(results);
      const input = tokens(options.prompt) + tokens(options.tools);
      let content;
      let unified;
      if (next.done) {
        finished = true;
        content = [{ type: 'text', text: 'done' }];
        unified = 'stop';
      } else {
        content = next.value.map((c, i) => ({
          type: 'tool-call',
          toolCallId: `call-${n}-${i}`,
          toolName: c.toolName,
          input: JSON.stringify(c.input),
        }));
        unified = 'tool-calls';
      }
      n += 1;
      const output = tokens(content);
      return {
        content,
        finishReason: { unified, raw: unified },
        usage: {
          inputTokens: { total: input, noCache: input, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: output, text: output, reasoning: 0 },
        },
        warnings: [],
      };
    },
  });
}

// ---------------------------------------------------------------------------
// Scripted solutions

const CLASSIC_TOOL = { board: 'create-board', rect: 'create-rectangle', ellipse: 'create-ellipse', text: 'create-text' };

function shapeInput(n, parent) {
  const input = { name: n.name, width: n.width, height: n.height };
  if (parent) {
    input.parentId = parent.id;
    input.parentX = n.x - parent.x;
    input.parentY = n.y - parent.y;
  } else {
    input.x = n.x;
    input.y = n.y;
  }
  if (n.fill) input.fills = [{ fillColor: n.fill }];
  if (n.radius) input.borderRadius = n.radius;
  if (n.kind === 'text') {
    input.characters = n.text;
    input.growType = 'fixed';
  }
  return input;
}

/** Classic arm: one create-* call per shape, parents first, up to BATCH independent calls per step. */
export function classicPlan(task, { drop = 0 } = {}) {
  return function* () {
    const flat = flattenTree(task.solution());
    const keep = flat.slice(0, flat.length - drop);
    const made = new Map(); // flat index -> { id, x, y }
    const pending = keep.map((n, i) => ({ n, i }));
    while (pending.length) {
      const batch = [];
      for (let k = 0; k < pending.length && batch.length < BATCH; k++) {
        const p = pending[k];
        if (p.n.parent < 0 || made.has(p.n.parent)) batch.push(p);
      }
      for (const b of batch) pending.splice(pending.indexOf(b), 1);
      const calls = batch.map(({ n }) => ({
        toolName: CLASSIC_TOOL[n.kind],
        input: shapeInput(n, n.parent >= 0 ? made.get(n.parent) : null),
      }));
      const results = yield calls;
      batch.forEach(({ n, i }, k) => {
        const id = results?.[k]?.payload?.shape?.id;
        made.set(i, { id, x: n.x, y: n.y });
        if (!id) made.set(i, { id: undefined, x: n.x, y: n.y });
      });
    }
  };
}

/** Code arm: describe-api plus ONE run-script that builds everything with the api facade. */
export function codePlan(task, { drop = 0 } = {}) {
  return function* () {
    const flat = flattenTree(task.solution());
    const keep = flat.slice(0, flat.length - drop);
    const code = `
const flat = ${JSON.stringify(keep)};
const made = [];
for (const n of flat) {
  const p = n.parent >= 0 ? made[n.parent] : null;
  const args = { name: n.name, width: n.width, height: n.height };
  if (p) { args.parentId = p.id; args.parentX = n.x - p.x; args.parentY = n.y - p.y; } else { args.x = n.x; args.y = n.y; }
  if (n.fill) args.fills = [{ fillColor: n.fill }];
  if (n.radius) args.borderRadius = n.radius;
  let r;
  if (n.kind === 'board') r = await api.createBoard(args);
  else if (n.kind === 'rect') r = await api.createRectangle(args);
  else if (n.kind === 'ellipse') r = await api.createEllipse(args);
  else { args.characters = n.text; args.growType = 'fixed'; r = await api.createText(args); }
  made.push({ id: r.shape.id, x: n.x, y: n.y });
}
console.log('created ' + made.length + ' shapes');
return { created: made.length, rootId: made[0].id };
`;
    yield [
      { toolName: 'describe-api', input: { names: ['createBoard', 'createText'] } },
      { toolName: 'run-script', input: { code, description: 'Build the whole layout in one script' } },
    ];
  };
}

export const scriptedPlanFor = (task, mode, opts) => (mode === 'classic' ? classicPlan(task, opts) : codePlan(task, opts));
