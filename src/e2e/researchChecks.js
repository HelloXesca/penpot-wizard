import { s1LibraryCheck } from './libraryProbe.js';
// E2E-only. Two on-demand research checks (command run-research, not part of run-all):
// S-3 cross-page placement with variants, and the time to create 2000 library components.
export const LARGE_COMPONENTS = 2000;
export const COMPONENT_BATCH = 100;
const CREATE_BUDGET_MS = 900000;
const S3_PREFIX = 'E2E-s3-';
const LARGE_PREFIX = 'E2E-large-';
const PING_MS = 250;
const FREEZE_WARN_MS = 1000;
const RETRY_MS = 3000;
const REMOVE_SLICE_MS = 60000; // a removal batch reports after this

// ---------------------------------------------------------------------------
// pure helpers

export function planS3(payload, wanted = 'Page 2') {
  const norm = (s) => String(s ?? '').trim().toLowerCase();
  const pages = payload?.pages ?? [];
  const target = pages.find((p) => norm(p.name) === norm(wanted));
  if (!target) return { manual: true, detail: `no page named '${wanted}': create a page named '${wanted}' and rerun` };
  if (target.id === payload.currentPageId) return { manual: true, detail: `'${target.name}' is the open page: open another page and rerun` };
  const origin = pages.find((p) => p.id === payload.currentPageId);
  if (!origin) return { manual: true, detail: 'the current page is unknown: open a page other than the target and rerun' };
  return { origin: { id: origin.id, name: origin.name }, target: { id: target.id, name: target.name } };
}

export function batchSizes(n, size) {
  if (!Number.isInteger(n) || n < 1) throw new Error(`n must be a positive integer, got ${n}`);
  const out = [];
  for (let left = n; left > 0; left -= size) out.push(Math.min(size, left));
  return out;
}

export function withCleanup(out, problems) {
  if (!problems.length) return { ...out, detail: `${out.detail} | cleanup ok` };
  const detail = `${out.detail} | CLEANUP FAILED: ${problems.join('; ')}`;
  return out.ok ? { warn: true, detail } : { ...out, detail };
}

export const formatS3 = ({ container, x, y, origin, target }) =>
  `variant=ok; container "${container?.name}" (${container?.id}); instance verified at ${x},${y} on "${origin.name}"; component made on "${target.name}"`;

const per = (ms, n) => (n ? (ms / n).toFixed(1) : '-');

export function formatLarge(m) {
  return [
    ...(m.stopped ? [`STOPPED: ${m.stopped}`] : []),
    ...(m.pageChanged ? ['the open page changed during the run'] : []),
    `${m.count ?? '?'} of ${m.n} components GENERATED (one empty board each), synthetic, NOT a real design file`,
    `other components in library before: ${m.others ?? '?'}`,
    `total wall ${m.wallMs} ms incl. layout and save waits, ${per(m.okWallMs, m.created)} ms/component`,
    `script work ${m.workMs} ms, ${per(m.workMs, m.created)} ms/component`,
    `${m.okWallMs ? ((m.created * 1000) / m.okWallMs).toFixed(1) : '-'} components/s`,
    `cumulative wall ms ${m.marks.length ? m.marks.map(([c, ms]) => `${c}:${ms}`).join(' ') : '-'}`,
    `first batch ${m.batchMs[0] ?? '-'} ms, last batch ${m.batchMs[m.batchMs.length - 1] ?? '-'} ms`,
    `tab visibility at start ${m.visibility[0]}, at end ${m.visibility[1] ?? 'unknown'}`,
    `longest slice ${m.maxSliceMs} ms, longest plugin reply ${m.ping.maxMs} ms (${m.ping.count} pings, ${m.ping.failed} failed), panel iframe heartbeat max ${m.hbMs} ms`,
    m.read,
    `cleanup ${m.cleanupMs} ms, removed ${m.removed} components, left ${m.left ?? '?'} components and ${m.leftShapes ?? '?'} shapes`,
  ].join('; ');
}

// ---------------------------------------------------------------------------
// shared

export const errorText = (r) => `${r.error?.type}: ${r.error?.message}`;

async function script(ctx, code, limits) {
  const r = await ctx.run(code, { surface: 'penpot', limits });
  if (!r.success) throw new Error(errorText(r));
  return r.result;
}

async function query(ctx, type, payload = {}) {
  const r = await ctx.send(ctx.ClientQueryType[type], payload);
  if (!r?.success) throw new Error(`${type} failed: ${r?.payload?.error ?? r?.message}`);
  return r.payload;
}

export const message = (e) => (e instanceof Error ? e.message : String(e));

// ---------------------------------------------------------------------------
// S-3: a component with variants made on one page, placed on another

// library.components lists one component per variant set
const COMPS = `function comps() {
  const out = [];
  const seen = new Set();
  const add = (c) => { if (!seen.has(c.id)) { seen.add(c.id); out.push(c); } };
  for (const c of penpot.library.local.components) {
    add(c);
    if (c.isVariant && c.isVariant() && c.variants) for (const v of c.variants.variantComponents()) add(v);
  }
  return out;
}
const comp = (id) => comps().find((c) => c.id === id);
`;

const BUILD = `${COMPS}
const out = { shapes: [], comps: [], variant: '', container: null, error: '' };
try {
  for (const name of ['${S3_PREFIX}set / a', '${S3_PREFIX}set / b']) {
    const b = penpot.createBoard();
    out.shapes.push(b.id);
    b.name = name;
    b.resize(120, 60);
    out.comps.push(penpot.library.local.createComponent([b]).id);
  }
  const mains = out.comps.map((id) => comp(id).mainInstance());
  try {
    const v = penpot.createVariantFromComponents(mains);
    if (v) {
      out.variant = 'ok';
      out.container = { id: v.id, name: v.name };
      out.shapes.push(v.id);
    } else out.variant = 'returned nothing';
  } catch (e) { out.variant = 'error: ' + e.message; }
} catch (e) { out.error = e.message; }
return out;`;

const placeCode = (id) => `${COMPS}
const c = comp(${JSON.stringify(id)});
if (!c) return { why: 'component not found from this page' };
const inst = c.instance();
if (!inst) return { why: 'instance() returned nothing' };
inst.name = '${S3_PREFIX}instance';
inst.x = 200;
inst.y = 200;
return { id: inst.id, variantComponent: !!(c.isVariant && c.isVariant()) };`;

const readCode = (id) => `const s = penpot.currentPage.getShapeById(${JSON.stringify(id)});
return s ? { found: true, x: s.x, y: s.y, instance: !!s.isComponentInstance(), parent: s.parent ? s.parent.name : '' } : { found: false };`;

/** The components, their mains and containers on the open page. */
const listCode = (made) => `${COMPS}
const P = '${S3_PREFIX}';
const compIds = new Set(${JSON.stringify(made.comps)});
const attempt = (f) => { try { f(); } catch (e) {} };
const page = penpot.currentPage;
const mine = () => comps().filter((c) => compIds.has(c.id) || String(c.name).startsWith(P) || String(c.path || '').startsWith(P));
const list = mine();
const mains = [];
const containers = [];
for (const c of list) attempt(() => {
  const m = c.mainInstance();
  if (!m) return;
  mains.push(m);
  const p = m.parent;
  if (p && p.isVariantContainer && p.isVariantContainer()) containers.push(p);
});
const ids = new Set(${JSON.stringify(made.shapes)});
for (const s of mains.concat(containers)) ids.add(s.id);
for (const s of page.findShapes()) if (String(s.name).startsWith(P)) ids.add(s.id);
return { comps: list.map((c) => c.id), shapes: [...ids] };`;

const leftCode = (made, shapes) => `${COMPS}
const P = '${S3_PREFIX}';
const compIds = new Set(${JSON.stringify(made.comps)});
const page = penpot.currentPage;
const ids = new Set(${JSON.stringify(shapes)});
for (const s of page.findShapes()) if (String(s.name).startsWith(P)) ids.add(s.id);
const leftComponents = comps().filter((c) => compIds.has(c.id) || String(c.name).startsWith(P) || String(c.path || '').startsWith(P)).length;
return { leftShapes: [...ids].filter((id) => page.getShapeById(id)).length, leftComponents };`;

// SRS-38: a script deletes only what it made itself, so what earlier scripts made goes through the tool
// requests, as the card would send them. The checks remove only their own E2E content.
const removeShape = (ctx, shapeId) => ctx.send(ctx.ClientQueryType.DELETE_SHAPE, { shapeId, approved: true });
const removeComponent = (ctx, componentId) => ctx.send(ctx.ClientQueryType.DELETE_COMPONENT, { componentId });

async function openPage(ctx, page) {
  await query(ctx, 'OPEN_PAGE', { pageId: page.id });
}

async function confirmOn(ctx, page) {
  const { pages, currentPageId } = await query(ctx, 'GET_PAGES');
  return currentPageId === page.id && pages.find((p) => p.id === currentPageId)?.name === page.name;
}

async function s3Body(ctx, { origin, target }, state) {
  await openPage(ctx, target);
  state.onTarget = true;
  const built = await script(ctx, BUILD);
  state.made = { shapes: built.shapes, comps: built.comps };
  if (built.error) return { ok: false, detail: `build on "${target.name}" failed: ${built.error}` };
  await openPage(ctx, origin);
  const placed = await script(ctx, placeCode(built.comps[0]));
  if (placed.why) return { ok: false, detail: `${placed.why} (variant=${built.variant})` };
  const read = await script(ctx, readCode(placed.id));
  const onOrigin = await confirmOn(ctx, origin);
  const problems = [];
  if (!read.found) problems.push('instance not found by id on the open page');
  if (!onOrigin) problems.push(`not on "${origin.name}"`);
  if (read.found && !read.instance) problems.push('the placed shape is not a component instance');
  if (read.found && !(Math.abs(read.x - 200) <= 1 && Math.abs(read.y - 200) <= 1)) problems.push(`position ${read.x},${read.y} instead of 200,200 (parent "${read.parent}")`);
  if (problems.length) return { ok: false, detail: `${problems.join('; ')} (variant=${built.variant})` };
  if (built.variant !== 'ok' || !placed.variantComponent) {
    const reason = built.variant === 'ok' ? 'ok, but the placed component is not a variant' : built.variant;
    return { warn: true, detail: `placed a PLAIN component; VARIANT HALF UNANSWERED: createVariantFromComponents ${reason}` };
  }
  return { ok: true, detail: formatS3({ container: built.container, x: read.x, y: read.y, origin, target }) };
}

async function s3Cleanup(ctx, { origin, target }, state) {
  const problems = [];
  const step = async (label, f) => {
    try { await f(); } catch (e) { problems.push(`${label}: ${message(e)}`); }
  };
  await step('open origin', () => openPage(ctx, origin));
  await step('origin shapes', async () => {
    const r = await ctx.cleanup(S3_PREFIX);
    if (r.left !== 0) problems.push(`${r.left ?? 'unknown number of'} shapes left on "${origin.name}"${r.error ? ` (${r.error})` : ''}`);
  });
  if (state.onTarget) {
    await step('target cleanup', async () => {
      await openPage(ctx, target);
      const found = await script(ctx, listCode(state.made));
      const errors = [];
      const attempt = async (request) => {
        const r = await request;
        if (!r?.success) errors.push(r?.message);
      };
      for (const id of found.shapes) await attempt(removeShape(ctx, id));
      for (const id of found.comps) await attempt(removeComponent(ctx, id));
      const r = await script(ctx, leftCode(state.made, found.shapes));
      if (r.leftShapes || r.leftComponents) {
        problems.push(`${r.leftShapes} shapes and ${r.leftComponents} components left on "${target.name}"${errors.length ? ` (${errors.slice(0, 5).join(', ')})` : ''}`);
      }
    });
    await step('reopen origin', () => openPage(ctx, origin));
  }
  await step('confirm origin', async () => {
    if (!(await confirmOn(ctx, origin))) problems.push(`NOT back on "${origin.name}"`);
  });
  return problems;
}

export async function s3Check(ctx) {
  const plan = planS3(await query(ctx, 'GET_PAGES'));
  if (plan.manual) return plan;
  const state = { onTarget: false, made: { shapes: [], comps: [] } };
  let out;
  try {
    out = await s3Body(ctx, plan, state);
  } catch (e) {
    out = { ok: false, detail: `threw: ${message(e)}` };
  }
  return withCleanup(out, await s3Cleanup(ctx, plan, state));
}

// ---------------------------------------------------------------------------
// PERF: many library components

const createCode = (start, count) => `let created = 0;
let workMs = 0;
let maxSliceMs = 0;
let t = Date.now();
const lap = () => { const d = Date.now() - t; workMs += d; if (d > maxSliceMs) maxSliceMs = d; };
for (let i = ${start}; i < ${start + count}; i++) {
  const b = penpot.createBoard();
  b.name = '${LARGE_PREFIX}' + i;
  b.resize(20, 20);
  b.x = (i % 50) * 30;
  b.y = Math.floor(i / 50) * 30;
  penpot.library.local.createComponent([b]);
  created++;
  if (created % 5 === 0) { lap(); await utils.yield(); t = Date.now(); }
}
lap();
return { created, workMs, maxSliceMs };`;

const READ = `let t = Date.now();
let ms = 0;
let count = 0;
let others = 0;
let seen = 0;
for (const c of penpot.library.local.components) {
  const id = c.id;
  if (id && String(c.name).startsWith('${LARGE_PREFIX}')) count++; else others++;
  if (++seen % 200 === 0) { ms += Date.now() - t; await utils.yield(); t = Date.now(); }
}
return { count, others, ms: ms + Date.now() - t };`;

const MINE = `const mine = () => penpot.library.local.components.filter((c) => String(c.name).startsWith('${LARGE_PREFIX}'));
`;

const REMOVE_BATCH = `${MINE}const offPage = [];
const batch = mine().slice(0, ${COMPONENT_BATCH}).map((c) => {
  let main = null;
  try {
    const m = c.mainInstance();
    if (m) { main = m.id; if (!penpot.currentPage.getShapeById(m.id)) offPage.push(m.id); }
  } catch (e) {}
  return { id: c.id, main };
});
return { batch, offPage };`;

const LEFT = `${MINE}return mine().length;`;

/** One batch: each main and then its component, until the time slice ends. */
async function removeBatch(ctx) {
  const { batch, offPage } = await script(ctx, REMOVE_BATCH, LONG);
  const started = ctx.now();
  let removed = 0;
  let error = '';
  for (const { id, main } of batch) {
    if (main && !offPage.includes(main)) await removeShape(ctx, main);
    const r = await removeComponent(ctx, id);
    if (r?.success) removed += 1;
    else error = r?.message;
    if (ctx.now() - started >= REMOVE_SLICE_MS) break;
  }
  return { removed, offPage, left: await script(ctx, LEFT, LONG), error };
}

const LONG = { timeoutMs: 120000 };

async function largeCleanup(ctx) {
  const t0 = ctx.now();
  const problems = [];
  let removed = 0;
  let left = null;
  const offPage = new Set(); // ids: a board seen by two batches counts once
  let error = '';
  // give up after 3 batches in a row without progress
  for (let stalled = 0; stalled < 3;) {
    try {
      const r = await removeBatch(ctx);
      const progressed = left === null ? r.removed > 0 : r.left < left;
      removed += r.removed;
      for (const id of r.offPage) offPage.add(id);
      left = r.left;
      error = r.error || error;
      if (!left) break;
      stalled = progressed ? 0 : stalled + 1;
    } catch (e) {
      error = message(e);
      stalled += 1;
    }
    if (stalled && stalled < 3) await ctx.sleep(RETRY_MS);
  }
  if (left !== 0) problems.push(`${left ?? 'unknown number of'} components left${error ? ` (${error})` : ''}`);
  if (offPage.size) problems.push(`${offPage.size} boards are on another page and could not be removed`);
  let leftShapes = null;
  try {
    const r = await ctx.cleanup(LARGE_PREFIX);
    leftShapes = r.left;
    if (r.left !== 0) problems.push(`${r.left ?? 'unknown number of'} shapes left${r.error ? ` (${r.error})` : ''}`);
  } catch (e) {
    problems.push(`shape removal: ${message(e)}`);
  }
  return { removed, left, leftShapes, problems, ms: Math.round(ctx.now() - t0) };
}

/** Reopens the starting page if it changed; returns cleanup problems. */
async function restorePage(ctx, page, m) {
  try {
    if ((await query(ctx, 'GET_PAGES')).currentPageId === page) return [];
    m.pageChanged = true;
    await openPage(ctx, { id: page });
    return ['the open page changed during the run: some boards may be on another page'];
  } catch (e) {
    return [`open page not verified, some boards may be on another page: ${message(e)}`];
  }
}

const visibility = () => globalThis.document?.visibilityState ?? 'unknown';

/** Pings the plugin while it is busy; stop() resolves with the longest reply seen. */
function startPing(ctx) {
  let on = true;
  const stats = { count: 0, failed: 0, maxMs: 0 };
  const loop = (async () => {
    while (on) {
      const t = ctx.now();
      try {
        const r = await ctx.send(ctx.ClientQueryType.SCRIPT_CAPS, {}, { timeoutMs: 10000 });
        if (!r?.success) stats.failed += 1;
      } catch {
        stats.failed += 1;
      }
      stats.count += 1;
      stats.maxMs = Math.max(stats.maxMs, Math.round(ctx.now() - t));
      if (on) await ctx.sleep(PING_MS);
    }
  })();
  return async () => {
    on = false;
    await loop;
    return stats;
  };
}

export async function largeCheck(ctx, { n = LARGE_COMPONENTS, batch = COMPONENT_BATCH, budgetMs = CREATE_BUDGET_MS } = {}) {
  const sizes = batchSizes(n, batch);
  const page = (await query(ctx, 'GET_PAGES')).currentPageId;
  const stale = await largeCleanup(ctx);
  if (stale.problems.length) return { ok: false, detail: `leftovers of an earlier run could not be removed, nothing created: ${stale.problems.join('; ')}` };

  const m = { n, created: 0, count: null, others: null, wallMs: 0, okWallMs: 0, workMs: 0, maxSliceMs: 0, hbMs: 0, marks: [], batchMs: [], stopped: '', read: 'read not done', ping: { count: 0, failed: 0, maxMs: 0 }, visibility: [visibility()], pageChanged: false };
  let cleanup;
  let pageProblems = [];
  try {
    m.others = (await script(ctx, READ, LONG)).others;
    const stopPing = startPing(ctx);
    const t0 = ctx.now();
    try {
      let start = 0;
      for (const [k, size] of sizes.entries()) {
        if (ctx.now() - t0 >= budgetMs) { m.stopped = `creation time budget of ${budgetMs} ms used`; break; }
        const b0 = ctx.now();
        const r = await ctx.run(createCode(start, size), { surface: 'penpot', limits: LONG });
        m.hbMs = Math.max(m.hbMs, ctx.last?.freezeMs ?? 0);
        if (!r.success) { m.stopped = `batch ${k + 1} of ${sizes.length} failed: ${errorText(r)}`; break; }
        start += size;
        const took = Math.round(ctx.now() - b0);
        const before = m.created;
        m.created += r.result.created;
        m.okWallMs += took;
        m.batchMs.push(took);
        m.workMs += r.result.workMs;
        m.maxSliceMs = Math.max(m.maxSliceMs, r.result.maxSliceMs);
        for (const mark of [500, 1000, 2000]) if (before < mark && m.created >= mark) m.marks.push([mark, Math.round(ctx.now() - t0)]);
      }
    } finally {
      m.wallMs = Math.round(ctx.now() - t0);
      m.ping = await stopPing();
    }
    const t = ctx.now();
    const read = await script(ctx, READ, LONG);
    m.count = read.count;
    m.read = `read of ${read.count + read.others} components ${read.ms} ms in script, ${Math.round(ctx.now() - t)} ms round trip`;
  } catch (e) {
    m.stopped = m.stopped || `threw: ${message(e)}`;
  } finally {
    m.visibility.push(visibility());
    pageProblems = await restorePage(ctx, page, m);
    cleanup = await largeCleanup(ctx);
  }
  Object.assign(m, { cleanupMs: cleanup.ms, removed: cleanup.removed, left: cleanup.left, leftShapes: cleanup.leftShapes });

  const ok = !m.stopped && !m.pageChanged && m.count === n;
  const mismatch = !m.stopped && m.count !== n ? `library holds ${m.count} of ${n}; ` : '';
  const out = withCleanup({ ok, detail: mismatch + formatLarge(m) }, [...pageProblems, ...cleanup.problems]);
  const slow = Math.max(m.ping.maxMs, m.maxSliceMs) > FREEZE_WARN_MS || m.ping.failed > 0;
  return ok && slow ? { warn: true, detail: out.detail } : out;
}

export function addResearchChecks(add) {
  // timeouts are generous: a harness timeout does not stop a check, so the next one would overlap it
  add('research', 'S3-cross-page', 'S-3 (SRS-23)', 'variant component made on Page 2, placed on the open page', s3Check, { timeoutMs: 600000 });
  add('research-s1', 'S1-library-read', 'S-1 (connected library, research)', 'reads skill keys of libraries connected to the open file (plugin side, read-only)', s1LibraryCheck, { timeoutMs: 60000 });
  add('research', `PERF-large-components-${LARGE_COMPONENTS}`, 'Speed (research)', `time to create ${LARGE_COMPONENTS} library components (synthetic)`,
    (ctx) => largeCheck(ctx), { timeoutMs: 5400000 });
}
