// E2E-only. SRS-23 read timings (T-4, T-5, 2a, 2b, 2c): what an index would have to read, how long
// it takes and how much travels to the panel. Results hold counts, times and hashes, never names or text.
import { SRS23_PROBE, MARKER_PREFIX } from '@/plugin/e2eSrs23Probe.js';
import { errorText } from './researchChecks.js';
import {
  TIMES, errText, hasSignal, observe, probe, quiet, readSignals, redact, signalText, startWatch, stats, tool, withMade, notQuiet,
} from './srs23Engine.js';

const PARTS = Object.freeze(['components', 'colors', 'typographies', 'tokens']);
const RUNS = 5;
const READ_TIMEOUT_MS = 120000;
const TURN_LIMIT_MS = 1000; // FR-2.8
const CATCHUP_LIMIT_MS = 10000; // FR-2.5
const INDEX_BUDGET_MS = 30000; // D-2 placeholder

/** One probe read; the entries are measured and dropped. */
async function timedRead(ctx, payload, timeoutMs = READ_TIMEOUT_MS) {
  const t0 = ctx.now();
  const reply = await probe(ctx, SRS23_PROBE.READ, payload, timeoutMs);
  const roundTripMs = Math.round(ctx.now() - t0);
  const { entries: _dropped, ...rest } = reply;
  return { payload: rest, roundTripMs, scriptMs: reply.ms, chars: JSON.stringify(reply).length };
}

/** Ids of the connected libraries, in Penpot's order. */
async function connectedIds(ctx) {
  const reply = await probe(ctx, SRS23_PROBE.READ, { lists: true, entries: true }, READ_TIMEOUT_MS);
  const row = reply.rows.find((r) => r.part === 'lists');
  if (!reply.entries?.file?.lists) throw new Error(`library lists not read: ${redact(row?.error)}`);
  return reply.entries.file.lists.connected.map((l) => l.id);
}

const countOf = (rows, part) => rows.filter((r) => !part || r.part === part).reduce((n, r) => n + r.count, 0);

const rowError = (error) => (/permission/i.test(error) ? 'no permission' : redact(error));

const spread = (list) => {
  const s = stats(list);
  return `median ${s.median} ms, slowest ${s.max} ms`;
};

async function runScript(ctx, code) {
  const r = await ctx.run(code, { surface: 'penpot', limits: { timeoutMs: READ_TIMEOUT_MS } });
  if (!r.success) throw new Error(redact(errorText(r)));
  return r.result;
}

// the two scripts time the reads inside the script, as the SRS-23 7.1 numbers were taken
const countScript = (ids) => `const ids = ${JSON.stringify(ids)};
const t = Date.now();
let count = 0;
for (const lib of penpot.library.connected) if (ids.includes(lib.id)) count += lib.components.length;
return { count, ms: Date.now() - t };`;

const indexScript = (ids, withMain) => `const ids = ${JSON.stringify(ids)};
const libs = ids.length ? penpot.library.connected.filter((l) => ids.includes(l.id)) : [penpot.library.local];
let t = Date.now();
let ms = 0;
let seen = 0;
const out = [];
const read = (c) => {
  const variant = !!(c.isVariant && c.isVariant());
  const e = [c.id, c.name, c.path, c.annotation, variant ? { ...c.variantProps } : null];
  ${withMain ? 'const main = c.mainInstance();\n  e.push(main ? main.id : null);' : ''}
  return e;
};
for (const lib of libs) {
  const done = new Set();
  for (const c of lib.components) {
    const all = c.isVariant && c.isVariant() && c.variants ? [c, ...c.variants.variantComponents()] : [c];
    for (const x of all) {
      if (done.has(x.id)) continue;
      done.add(x.id);
      out.push(read(x));
      if (++seen % 200 === 0) { ms += Date.now() - t; await utils.yield(); t = Date.now(); }
    }
  }
}
return { count: out.length, ms: ms + Date.now() - t };`;

// ---------------------------------------------------------------------------
// T-5

function subsets(n) {
  const all = [...Array(n).keys()];
  if (n > 3) return [...all.map((i) => [i]), all];
  const out = [];
  for (let mask = 1; mask < 2 ** n; mask += 1) out.push(all.filter((i) => mask & (1 << i)));
  return out.sort((a, b) => a.length - b.length);
}

async function libraryList(ctx) {
  const ids = await connectedIds(ctx);
  if (!ids.length) return { manual: true, detail: 'connect the test libraries (SRS23-lib-S, M, L) to this file and rerun' };
  const lines = [];
  let bad = false;
  for (const subset of subsets(ids.length)) {
    const sources = subset.map((i) => ids[i]);
    const handler = [];
    const trips = [];
    const scripts = [];
    let count = 0;
    let error = '';
    for (let i = 0; i < RUNS; i += 1) {
      const r = await timedRead(ctx, { sources, parts: ['components'], fields: 'count' });
      handler.push(r.scriptMs);
      trips.push(r.roundTripMs);
      count = countOf(r.payload.rows);
      error = r.payload.rows.find((x) => x.error)?.error ?? error;
    }
    for (let i = 0; i < RUNS; i += 1) scripts.push((await runScript(ctx, countScript(sources))).ms);
    if (error) bad = true;
    lines.push(`libs ${subset.map((i) => i + 1).join('+')}: ${count} components; handler ${spread(handler)}; script ${spread(scripts)}; round trip ${spread(trips)}${error ? `; NOT READ: ${redact(error)}` : ''}`);
  }
  const detail = `${RUNS} runs each; ${lines.join(' || ')}`;
  return bad ? { warn: true, detail } : { ok: true, detail };
}

// ---------------------------------------------------------------------------
// T-4

async function indexRead(ctx) {
  const ids = await connectedIds(ctx);
  const sources = ids.length ? ids : ['local'];
  const lines = [];
  let bad = false;
  for (const withMain of [false, true]) {
    const handler = [];
    const scripts = [];
    let count = 0;
    for (let i = 0; i < RUNS; i += 1) {
      const r = await timedRead(ctx, { sources, parts: ['components'], fields: withMain ? 'index+main' : 'index' });
      handler.push(r.scriptMs);
      count = countOf(r.payload.rows);
      if (r.payload.rows.some((x) => x.error)) bad = true;
    }
    if (!count) return { manual: true, detail: 'no components to read: connect the test libraries, or add components to this file, and rerun' };
    for (let i = 0; i < RUNS; i += 1) scripts.push((await runScript(ctx, indexScript(ids, withMain))).ms);
    const per = (list) => ((stats(list).median * 1000) / count).toFixed(1);
    lines.push(`${withMain ? 'plus main shape' : 'id, name, path, variant data, note'}: ${count} components; handler ${spread(handler)}, ${per(handler)} ms per 1000; script ${spread(scripts)}, ${per(scripts)} ms per 1000`);
  }
  const detail = `${ids.length ? '' : 'local library (no library connected): '}${RUNS} runs each; ${lines.join(' || ')}`;
  return bad ? { warn: true, detail } : { ok: true, detail };
}

// ---------------------------------------------------------------------------
// 2a: everything a first index would read, once

async function fullRead(ctx) {
  const pages = (await tool(ctx, 'GET_PAGES'))?.payload?.pages;
  if (!pages) throw new Error('get-pages failed');
  const ids = await connectedIds(ctx);
  const calls = [
    { label: 'local', payload: { sources: ['local'], parts: PARTS } },
    ...ids.map((id, i) => ({ label: `lib ${i + 1}`, payload: { sources: [id], parts: PARTS } })),
    ...pages.map((p, i) => ({ label: `screens of page ${i + 1}`, payload: { screens: { pageId: p.id } } })),
    { label: 'comments', payload: { comments: true } },
    { label: 'lists', payload: { lists: true } },
  ];
  const lines = [];
  const problems = [];
  const total = { items: 0, script: 0, trip: 0, chars: 0 };
  for (const call of calls) {
    const r = await timedRead(ctx, { ...call.payload, entries: true });
    const items = countOf(r.payload.rows);
    total.items += items;
    total.script += r.scriptMs;
    total.trip += r.roundTripMs;
    total.chars += r.chars;
    lines.push(`${call.label}: ${items} items; script ${r.scriptMs} ms; round trip ${r.roundTripMs} ms; payload ${r.chars} chars`);
    for (const row of r.payload.rows) {
      if (row.truncated) problems.push(`${call.label} stopped at ${row.truncated === 'time' ? 'the time budget' : row.truncated}: the time is a lower bound`);
      if (row.error) problems.push(`${call.label}: ${row.part} not read: ${rowError(row.error)}`);
    }
  }
  const detail = [
    '1 run',
    ...problems,
    ...lines,
    `total: ${total.items} items; script ${total.script} ms; round trip ${total.trip} ms; payload ${total.chars} chars; transfer and messaging ${total.trip - total.script} ms; D-2 placeholder ${INDEX_BUDGET_MS} ms`,
  ].join('; ');
  return problems.length ? { warn: true, detail } : { ok: true, detail };
}

// ---------------------------------------------------------------------------
// 2c: the whole check at the start of a turn, one call

async function turnStart(ctx) {
  const ids = await connectedIds(ctx);
  const reads = [];
  for (let i = 0; i < RUNS; i += 1) {
    reads.push(await timedRead(ctx, { sources: ids, parts: PARTS, fields: 'index', comments: true, lists: true }));
  }
  const rows = reads[reads.length - 1].payload.rows;
  const lists = rows.find((r) => r.part === 'lists');
  const trips = reads.map((r) => r.roundTripMs);
  const s = stats(trips);
  const perPart = [...PARTS, 'comments', 'lists']
    .map((part) => `${part} ${stats(reads.map((r) => r.payload.rows.filter((x) => x.part === part).reduce((n, x) => n + x.ms, 0))).median}`)
    .join(', ');
  const stable = new Set(reads.map((r) => r.payload.hash)).size === 1;
  const errors = new Set();
  for (const r of reads) {
    for (const x of r.payload.rows) if (x.error) errors.add(`${x.part} not read: ${rowError(x.error)}`);
  }
  const over = s.max > TURN_LIMIT_MS;
  const detail = [
    ...(over ? ['OVER THE LIMIT'] : []),
    `libraries ${ids.length} (components ${countOf(rows, 'components')}, colours ${countOf(rows, 'colors')}, typographies ${countOf(rows, 'typographies')}, tokens ${countOf(rows, 'tokens')})`,
    `comment threads ${countOf(rows, 'comments')}`,
    `connectable libraries ${lists?.extra?.available ?? 'unknown'}`,
    `round trip first ${s.first} ms, median ${s.median} ms, slowest ${s.max} ms`,
    `in plugin median ${stats(reads.map((r) => r.scriptMs)).median} ms`,
    `per part ms: ${perPart}`,
    stable ? 'hash stable over 5 reads: yes' : 'hash stable over 5 reads: NO (a hash that changes without a change cannot be used for FR-2.8)',
    `limit ${TURN_LIMIT_MS} ms (FR-2.8)`,
    ...errors,
    ...(ids.length ? [] : ['no library connected: the library part was not measured']),
  ].join('; ');
  if (over) return { ok: false, detail };
  return !stable || errors.size || !ids.length ? { warn: true, detail } : { ok: true, detail };
}

// ---------------------------------------------------------------------------
// 2b: signal delay plus re-read after one tool write

const pageIds = async (ctx) => {
  const pages = (await tool(ctx, 'GET_PAGES'))?.payload?.pages;
  if (!pages) throw new Error('get-pages failed');
  return pages.map((p) => p.id);
};

/** The whole open file: local library and comments, then one screens call per page. */
async function readFile(ctx, pages, entries, problems) {
  const calls = [
    { label: 'library and comments', payload: { sources: ['local'], parts: PARTS, fields: 'index', comments: true } },
    ...pages.map((pageId, i) => ({ label: `screens of page ${i + 1}`, payload: { screens: { pageId } } })),
  ];
  const total = { script: 0, trip: 0, chars: 0 };
  const hashes = [];
  for (const call of calls) {
    const r = await timedRead(ctx, { ...call.payload, entries });
    total.script += r.scriptMs;
    total.trip += r.roundTripMs;
    total.chars += r.chars;
    hashes.push(r.payload.hash);
    for (const row of r.payload.rows) {
      if (row.truncated) problems.add(`${call.label} truncated (${row.truncated})`);
      if (row.error) problems.add(`${call.label}: ${row.part} not read: ${rowError(row.error)}`);
    }
  }
  return { ...total, hash: hashes.join('|') };
}

const catchUp = (ctx) => withMade(ctx, async (made, origin) => {
  const watch = await startWatch(ctx);
  if (!watch.supported) return { skip: true, detail: watch.detail };
  const pages = await pageIds(ctx);
  const incomplete = new Set();
  const h0 = (await readFile(ctx, pages, false, incomplete)).hash;
  const q = await quiet(ctx);
  if (!q.ok) return { warn: true, detail: notQuiet(q, false) };
  const at = (await readSignals(ctx)).center ?? { x: 0, y: 0 };
  const o = await observe(ctx, async () => {
    const reply = await tool(ctx, 'DRAW_SHAPE', { pageId: origin, shapeType: 'rectangle', params: { name: `${MARKER_PREFIX}catchup`, x: at.x, y: at.y, width: 40, height: 40 } });
    const id = reply?.payload?.shape?.id;
    if (id) made.shapes.push({ id, pageId: origin });
    else made.sweep = true;
    return reply;
  });
  if (o.result?.success === false) return { ok: false, detail: `draw-shape failed: ${redact(o.result.message)}` };
  const again = await readFile(ctx, pages, true, incomplete);
  const h1 = again.hash;
  await probe(ctx, SRS23_PROBE.CLEANUP, { shapes: made.shapes, sweep: made.sweep, openPage: origin });
  const h2 = (await readFile(ctx, pages, false, incomplete)).hash;

  const R = again.trip;
  const D = o.firstSaveMs;
  const X = (D ?? 0) + R;
  const problems = [];
  if (h1 === h0) problems.push('the re-read did not show the change');
  if (X > CATCHUP_LIMIT_MS) problems.push('OVER THE LIMIT');
  const after = D === null
    ? `no save came${hasSignal(o) ? ' (revn changed)' : ''}: after a user edit = R only (this run: X = R = ${R} ms)`
    : `after a user edit = save delay + R (this run: ${D} + ${R} = ${X} ms)`;
  const detail = [
    ...problems,
    ...(incomplete.size ? [`INCOMPLETE READ, the times are a lower bound: ${[...incomplete].join(', ')}`] : []),
    `quiet ${TIMES.QUIET_MS} ms; one tool write: ${signalText(o)}`,
    `re-read of the open file (${pages.length} page${pages.length === 1 ? '' : 's'}): script ${again.script} ms, round trip R ${R} ms, payload ${again.chars} chars`,
    `change visible in the re-read: ${h1 !== h0 ? 'yes (h1 != h0)' : 'NO (h1 == h0)'}`,
    `file back to the start: ${h2 === h0 ? 'yes (h2 == h0)' : 'NO (h2 != h0)'}`,
    `stand-in catch-up after an agent write = ${R} ms`,
    after,
    `limit ${CATCHUP_LIMIT_MS} ms (FR-2.5); no index exists yet, so building it is not included`,
  ].join('; ');
  if (problems.length) return { ok: false, detail };
  return D === null || h2 !== h0 || incomplete.size ? { warn: true, detail } : { ok: true, detail };
});

const guarded = (run) => async (ctx) => {
  try {
    return await run(ctx);
  } catch (e) {
    return e.unavailable ? { skip: true, detail: errText(e) } : { ok: false, detail: `threw: ${errText(e)}` };
  }
};

export const readChecks = Object.freeze({
  libraryList: guarded(libraryList),
  indexRead: guarded(indexRead),
  fullRead: guarded(fullRead),
  turnStart: guarded(turnStart),
  catchUp: guarded(catchUp),
});
