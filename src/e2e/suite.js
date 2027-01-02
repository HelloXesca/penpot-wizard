// E2E-only (compiled into --mode e2e builds only). Runner for the in-Penpot L3a suite
// (WP-T.3). Runs the checks of suiteDefs.js through the real runScript against the real plugin.
import { runScript } from '@/codeMode/runScript.js';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { ClientQueryType } from '@/types/types';
import { CHECKS, GROUPS, RUN_ALL_GROUPS, listCorpus, checkIdsForName } from './suiteDefs.js';

export const SHAPE_PREFIX = 'E2E-';
export { GROUPS, RUN_ALL_GROUPS, CHECKS, listCorpus, checkIdsForName };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** setInterval heartbeat in the UI iframe: the largest gap between ticks is the observed freeze. */
export function createHeartbeat(intervalMs = 20) {
  let last = now();
  let max = 0;
  let overall = 0;
  const id = setInterval(() => {
    const t = now();
    const gap = Math.max(0, t - last - intervalMs);
    if (gap > max) max = gap;
    if (gap > overall) overall = gap;
    last = t;
  }, intervalMs);
  return {
    reset() { last = now(); max = 0; },
    max: () => Math.round(max),
    overall: () => Math.round(overall),
    stop: () => clearInterval(id),
  };
}

/** Removes the open page's shapes named prefix*, yielding so a large page does not trip the guard. */
export const cleanupCode = (prefix) => `const P = ${JSON.stringify(prefix)};
let n = 0;
let i = 0;
for (const s of penpot.currentPage.findShapes()) {
  if (typeof s.name === 'string' && s.name.startsWith(P)) {
    try { s.remove(); n++; } catch (e) {}
    if (++i % 25 === 0) await utils.yield();
  }
}
return n;`;

/** Context handed to every check. */
export function createContext(flags = {}) {
  const hb = createHeartbeat();
  let unhandled = 0;
  const onUnhandled = () => { unhandled += 1; };
  window.addEventListener('unhandledrejection', onUnhandled);

  const ctx = {
    hb,
    store: {},
    flags,
    last: { ms: 0, freezeMs: 0 },
    send: sendMessageToPlugin,
    ClientQueryType,
    sleep,
    now,
    wall: () => Date.now(),
    say() {}, // runChecks replaces these two per check
    stopRequested: () => false,
    unhandled: () => unhandled,
    dispose() {
      hb.stop();
      window.removeEventListener('unhandledrejection', onUnhandled);
    },
    async run(code, { engine = 'plugin', surface, onError, limits, signal, deps } = {}) {
      hb.reset();
      const t0 = now();
      const agentCodeMode = { engine, limits: { timeoutMs: 20000, ...(limits || {}) } };
      if (surface) agentCodeMode.surface = surface;
      const result = await runScript({ code, onError, agentCodeMode, signal, deps });
      ctx.last = { ms: Math.round(now() - t0), freezeMs: hb.max() };
      return result;
    },
    async countPrefix(prefix) {
      const r = await ctx.run(
        `const P = ${JSON.stringify(prefix)};\nlet n = 0;\nfor (const s of penpot.currentPage.findShapes()) { if (typeof s.name === 'string' && s.name.startsWith(P)) n++; }\nreturn n;`,
      );
      return r.success ? r.result : null;
    },
    async childCount(id) {
      const r = await ctx.run(
        `const s = penpot.currentPage.getShapeById(${JSON.stringify(id)});\nreturn s && s.children ? s.children.length : -1;`,
      );
      return r.success ? r.result : null;
    },
    /** Delete every shape of the current page whose name starts with prefix (default 'E2E-'). */
    async cleanup(prefix = SHAPE_PREFIX) {
      const P = JSON.stringify(prefix);
      const del = await ctx.run(cleanupCode(prefix), { limits: { timeoutMs: 120000 } });
      let left = await ctx.countPrefix(prefix);
      let viaMessages = 0;
      if (left && left <= 100) { // one message per shape: too slow beyond that
        const list = await ctx.run(
          `const P = ${P};\nconst ids = [];\nfor (const s of penpot.currentPage.findShapes()) { if (typeof s.name === 'string' && s.name.startsWith(P)) ids.push(s.id); }\nreturn ids;`,
        );
        for (const shapeId of (list.success && Array.isArray(list.result) ? list.result : []).reverse()) {
          // approved: the harness removes only what carries its prefix (SRS-38 FR-3.1)
          const r = await sendMessageToPlugin(ClientQueryType.DELETE_SHAPE, { shapeId, approved: true });
          if (r?.success) viaMessages += 1;
        }
        left = await ctx.countPrefix(prefix);
      }
      return {
        removed: del.success ? del.result : 0,
        viaMessages,
        left,
        error: del.success ? undefined : `${del.error?.type}: ${del.error?.message}`,
      };
    },
  };
  return ctx;
}

const withTimeout = (p, ms, label) =>
  Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${label} exceeded ${ms} ms (harness timeout)`)), ms))]);

/** Run checks sequentially; onRow(row) is called when a check starts (status RUN) and ends. */
export async function runChecks(checks, { onRow, shouldStop, flags } = {}) {
  const ctx = createContext(flags);
  const rows = [];
  try {
    for (const check of checks) {
      if (shouldStop?.()) break;
      const base = { id: check.id, name: check.name, ac: check.ac, group: check.group };
      // awaited: lets the caller flush a pre-flight message before the check can freeze the page
      try { await onRow?.({ ...base, status: 'RUN', ms: 0, detail: '' }); } catch { /* ignore */ }
      const t0 = now();
      let row;
      // a check can show an instruction while it waits; ignored once the row has ended
      let live = true;
      ctx.say = (text) => {
        if (!live) return;
        try { onRow?.({ ...base, status: 'RUN', ms: Math.round(now() - t0), detail: String(text ?? '') }); } catch { /* ignore */ }
      };
      ctx.stopRequested = () => !!shouldStop?.();
      try {
        const out = await withTimeout(Promise.resolve(check.run(ctx)), check.timeoutMs || 120000, check.id);
        const status = out.manual ? 'MANUAL' : out.skip ? 'SKIP' : out.warn ? 'WARN' : out.ok ? 'PASS' : 'FAIL';
        row = { ...base, status, ms: Math.round(now() - t0), detail: String(out.detail ?? '') };
      } catch (err) {
        row = { ...base, status: 'FAIL', ms: Math.round(now() - t0), detail: `threw: ${err instanceof Error ? err.message : String(err)}` };
      } finally {
        live = false;
      }
      rows.push(row);
      onRow?.(row);
    }
  } finally {
    ctx.dispose();
  }
  return rows;
}

export const checksFor = (groups) => CHECKS.filter((c) => groups.includes(c.group));

export function summarize(rows) {
  const s = { total: rows.length, PASS: 0, FAIL: 0, MANUAL: 0, WARN: 0, SKIP: 0 };
  for (const r of rows) if (r.status in s) s[r.status] += 1;
  return s;
}

export function titleFor(rows, state) {
  const s = summarize(rows);
  return `E2E ${state} P${s.PASS} F${s.FAIL} W${s.WARN} M${s.MANUAL} S${s.SKIP} /${s.total}`;
}

/** Plain-text table: id | name | status | ms | detail (also what <pre id=e2e-results> shows). */
export function formatText(rows, header = '') {
  const s = summarize(rows);
  const lines = [];
  if (header) lines.push(header);
  lines.push(`SUMMARY pass=${s.PASS} fail=${s.FAIL} warn=${s.WARN} manual=${s.MANUAL} skip=${s.SKIP} total=${s.total}`);
  lines.push('id | ac | name | status | ms | detail');
  for (const r of rows) {
    lines.push([r.id, r.ac || '-', r.name, r.status, r.ms, r.detail].join(' | '));
  }
  return lines.join('\n');
}
