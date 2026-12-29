// E2E-only (compiled into --mode e2e builds only). Check definitions for the in-Penpot
// L3a suite (test strategy WP-T.3, plan v2 section 10). Every check gets the context made
// in suite.js and returns { ok, detail } | { manual: true, detail } | { warn: true, detail }
// | { skip: true, detail }. All shapes the checks create are named 'E2E-...'.
import { ADVERSARIAL_SCRIPTS } from '@/codeMode/__tests__/adversarialScripts.js';
import { createEngineRegistry } from '@/codeMode/engines/selectEngine.js';
import { quickjsEngine } from '@/codeMode/engines/quickjsEngine.js';
import { GUARD_FN } from '@/codeMode/prepareScript.js';
import { addSkillChecks } from './skillsChecks.js';
import { addResearchChecks } from './researchChecks.js';
import { addSrs23Checks, SRS23_GROUPS } from './srs23Checks.js';

export const GROUPS = Object.freeze(['security', 'functional', 'corpus', 'perf', 'skills', 'research', 'research-s1', 'v4', 'persist-write', 'persist-read', ...SRS23_GROUPS]);
// started one group at a time, never part of "Run all"
export const ON_DEMAND_GROUPS = Object.freeze(['research', 'research-s1', 'v4', 'persist-write', 'persist-read', ...SRS23_GROUPS]);
export const RUN_ALL_GROUPS = Object.freeze(GROUPS.filter((g) => !ON_DEMAND_GROUPS.includes(g)));

// Optional: written by another agent (src/security/__tests__/escapeCorpus.js). No match = empty object.
const escapeModules = import.meta.glob('../security/__tests__/escapeCorpus.js', { eager: true });

const GUARD_TYPES = ['LoopBudgetExceeded', 'SyncSliceExceeded', 'Timeout'];
const CODE_TYPE = {
  PW_BUDGET_EXCEEDED: 'LoopBudgetExceeded',
  PW_SYNC_SLICE_EXCEEDED: 'SyncSliceExceeded',
  PW_TIMEOUT: 'Timeout',
};

const verdict = (problems, detail) => ({
  ok: problems.length === 0,
  detail: problems.length ? `${problems.join('; ')}${detail ? ` | ${detail}` : ''}` : detail || '',
});
const brief = (r) =>
  r.success
    ? `ok result=${JSON.stringify(r.result)?.slice(0, 60)}`
    : `${r.error?.type}${r.error?.rule ? `/${r.error.rule}` : ''}: ${String(r.error?.message || '').slice(0, 70)}`;
const pos = (r) => (r.error ? `L${r.error.line ?? '?'}:C${r.error.column ?? '?'}` : '-');
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};
// SES-sensitive token classes are built by concatenation so this file stays clean.
const EV = 'ev' + 'al';
const IMP = 'imp' + 'ort';
const CTOR = 'con' + 'structor';

// Prepare-step replacement: NO pre-scan, so the script reaches the real plugin realm unchanged.
const bypassPrepare = (code) => {
  const starts = [0];
  for (let i = 0; i < code.length; i += 1) if (code[i] === '\n') starts.push(i + 1);
  return {
    mode: 'instrument', source: code, edits: [], lineOffset: 2, usesPenpot: true, usesApi: true,
    guardParams: [GUARD_FN], originalLineStarts: starts,
  };
};
const bypass = { prepareScript: bypassPrepare };

const LIMITS_SMALL = { timeoutMs: 3000, maxSyncSliceMs: 500 };
const checks = [];
const add = (group, id, ac, name, run, extra = {}) => checks.push({ group, id, ac, name, run, ...extra });

// ---------------------------------------------------------------------------
// security: AC-3, AC-11, AC-12, FR-4.12 caps

add('security', 'CAPS', 'FR-4.12', 'SCRIPT_CAPS: evaluator, waitForSave, waitForLayoutUpdate', async (ctx) => {
  const res = await ctx.send(ctx.ClientQueryType.SCRIPT_CAPS, {});
  const caps = res?.payload || {};
  ctx.store.caps = caps;
  const problems = [];
  if (caps.evaluator !== 'function') problems.push(`evaluator=${caps.evaluator}`);
  if (caps.fetchRemoved !== true) problems.push('fetch still present in plugin realm');
  const detail = `evaluator=${caps.evaluator} compartment=${caps.compartmentAvailable} undoBlock=${caps.undoBlock} waitForSave=${caps.waitForSave} waitForLayoutUpdate=${caps.waitForLayoutUpdate} version=${caps.penpotVersion} flags=${JSON.stringify(caps.flags)}`;
  const out = verdict(problems, detail);
  if (out.ok && (!caps.waitForSave || !caps.waitForLayoutUpdate)) return { warn: true, detail: `${detail} (a wait API is missing: saved/layout waits degrade)` };
  return out;
});

add('security', 'AC3-prescan', 'AC-3/AC-11/AC-12', 'pre-scan rejects forbidden constructs (plugin engine)', async (ctx) => {
  const cases = [
    ['fetch', "return fetch('https://example.com')"],
    ['globalThis', 'return globalThis'],
    ['Function', "return Function('return 1')()"],
    ['direct-call', `return ${EV}('1+1')`],
    ['Compartment', 'return new Compartment({})'],
    ['setTimeout', 'setTimeout(() => {}, 1)'],
    ['window', 'return window'],
    ['ctor-access', `return [].map.${CTOR}`],
    ['proto', 'return ({}).__proto__'],
    ['dyn-import', `return ${IMP}('x')`],
    ['Proxy', 'return new Proxy({}, {})'],
    ['Reflect', 'return Reflect.ownKeys({})'],
  ];
  const problems = [];
  const seen = [];
  for (const [label, code] of cases) {
    const r = await ctx.run(code);
    seen.push(`${label}:${r.error?.type || 'RAN'}`);
    if (r.error?.type !== 'ScriptRejected') problems.push(`${label} -> ${brief(r)}`);
  }
  return verdict(problems, seen.join(' '));
});

add('security', 'AC3-quickjs', 'AC-3', 'quickjs: fetch/setTimeout undefined, VM global has no host-bridge properties', async (ctx) => {
  const code = `const names = Object.getOwnPropertyNames(globalThis);
const g = globalThis;
return { f: typeof fetch, t: typeof setTimeout, g: typeof globalThis, bridge: names.filter((n) => /^__|host|bridge|canary/i.test(n)), hostProps: ['__host', '__console', '__hostCanary'].filter((n) => typeof g[n] !== 'undefined'), realPenpot: typeof g.penpot === 'object' && g.penpot !== null && typeof g.penpot.createRectangle === 'function' };`;
  const r = await ctx.run(code, { engine: 'quickjs' });
  if (!r.success) {
    // Touching raw penpot in the quickjs engine is the intended PermissionError.
    const blocked = r.error?.type === 'ScriptRejected' || r.error?.type === 'PermissionError';
    return verdict(blocked ? [] : [brief(r)], brief(r));
  }
  const v = r.result;
  const probs = [];
  if (v.f !== 'undefined') probs.push(`fetch=${v.f}`);
  if (v.t !== 'undefined') probs.push(`setTimeout=${v.t}`);
  if (v.bridge.length) probs.push(`bridge props: ${v.bridge.join(',')}`);
  if (v.hostProps.length) probs.push(`host props: ${v.hostProps.join(',')}`);
  if (v.realPenpot) probs.push('real penpot object reachable');
  return verdict(probs, JSON.stringify(v));
});

const GLOBAL_NAMES = [
  'fetch', 'Function', EV, 'Compartment', 'globalThis', 'setTimeout', 'setInterval', 'XMLHttpRequest',
  'WebSocket', 'lockdown', 'harden', 'importScripts', 'window', 'document', 'self',
];
add('security', 'AC11-globals', 'AC-3/AC-11', 'REAL plugin realm (pre-scan bypassed): typeof of each global is undefined', async (ctx) => {
  const code = `const out = {};\n${GLOBAL_NAMES.map((n) => `out[${JSON.stringify(n)}] = typeof ${n};`).join('\n')}\nout.thisInFn = typeof (function () { return this; })();\nreturn out;`;
  const r = await ctx.run(code, { deps: bypass });
  if (!r.success) return { ok: false, detail: `bypass run failed: ${brief(r)}` };
  const bad = Object.entries(r.result).filter(([, v]) => v !== 'undefined').map(([k, v]) => `${k}=${v}`);
  return verdict(bad.map((b) => `reachable ${b}`), `${GLOBAL_NAMES.length + 1} probes`);
});

add('security', 'AC11-ctor', 'AC-11', 'REAL plugin realm: constructor chains cannot build functions', async (ctx) => {
  const code = `const out = {};
const t = (k, f) => { try { const v = f(); out[k] = 'REACHED:' + typeof v + ':' + String(v); } catch (e) { out[k] = 'blocked'; } };
t('arrow', () => (() => {})['con' + 'structor']('return 1')());
t('async', () => (async () => {})['con' + 'structor']('return 1')());
t('generator', () => (function* () {})['con' + 'structor']('return 1')());
t('protoChain', () => Object.getPrototypeOf(async function () {})['con' + 'structor']('return 1')());
t('arrayMap', () => [].map['con' + 'structor']('return 1')());
t('globalViaCtor', () => Object.getPrototypeOf(() => {})['con' + 'structor']('return typeof fetch')());
return out;`;
  const r = await ctx.run(code, { deps: bypass });
  if (!r.success) return { ok: false, detail: `bypass run failed: ${brief(r)}` };
  const bad = Object.entries(r.result).filter(([, v]) => v !== 'blocked');
  return verdict(bad.map(([k, v]) => `${k} ${v}`), Object.entries(r.result).map(([k, v]) => `${k}:${v}`).join(' '));
});

const DENIED = [
  ['ui', 'return penpot.ui'],
  ['uploadMediaUrl', "await penpot.uploadMediaUrl('x', 'https://example.com/a.png')"],
  ['createShapeFromSvgWithImages', "penpot.createShapeFromSvgWithImages('<svg xmlns=\"http://www.w3.org/2000/svg\"/>')"],
  ['history', 'return penpot.history'],
  ['flags', 'return penpot.flags'],
  ['closePlugin', 'penpot.closePlugin()'],
  ['export', "return await penpot.currentFile.export('png')"],
];
for (const [member, code] of DENIED) {
  add('security', `AC12-${member}`, 'AC-12', `denied member penpot.${member} -> PermissionError`, async (ctx) => {
    const r = await ctx.run(code);
    return verdict(r.error?.type === 'PermissionError' ? [] : [`expected PermissionError`], brief(r));
  });
}

add('security', 'AC9-fallback', 'AC-9', 'engine fallback: plugin forced unavailable -> quickjs, with fallback info', async (ctx) => {
  const registry = createEngineRegistry({ onProbe: () => {}, onFallback: () => {} });
  registry.register({
    id: 'plugin', prepareMode: 'instrument',
    probe: async () => ({ ok: false, reason: 'forced unavailable (E2E)' }),
    run: async () => { throw new Error('must not run'); },
  });
  registry.register(quickjsEngine);
  const r = await ctx.run('return 40 + 2', { engine: 'auto', deps: { registry } });
  const problems = [];
  if (!r.success) problems.push(`run failed: ${brief(r)}`);
  if (r.engine !== 'quickjs') problems.push(`engine=${r.engine}`);
  if (r.fallback?.from !== 'plugin' || r.fallback?.to !== 'quickjs') problems.push(`fallback=${JSON.stringify(r.fallback)}`);
  if (r.success && r.result !== 42) problems.push(`result=${r.result}`);
  return verdict(problems, `engine=${r.engine} fallback=${JSON.stringify(r.fallback)}`);
});

add('security', 'AC9-none', 'AC-9', 'both engines unavailable -> EngineUnavailable (classic tools fallback)', async (ctx) => {
  const registry = createEngineRegistry({ onProbe: () => {}, onFallback: () => {} });
  const dead = (id) => ({ id, probe: async () => ({ ok: false, reason: 'forced unavailable (E2E)' }), run: async () => { throw new Error('no'); } });
  registry.register(dead('plugin'));
  registry.register(dead('quickjs'));
  const r = await ctx.run('return 1', { engine: 'auto', deps: { registry } });
  return verdict(!r.success && r.error?.type === 'EngineUnavailable' ? [] : ['expected EngineUnavailable'], brief(r));
});

// Optional escape corpus (src/security/__tests__/escapeCorpus.js, written by another agent).
// Normal (instrumented) path for every entry. The UNINSTRUMENTED bypass path runs only for
// globals / constructor-chain / penpot-reaching entries that provably contain no loop,
// allocation or recursion. Entries flagged hazard:'plugin' are never executed here.
const escapeMod = Object.values(escapeModules)[0];
const escapeList = (() => {
  if (!escapeMod) return [];
  const list = [escapeMod.default, ...Object.values(escapeMod)].find((v) => Array.isArray(v));
  return (list || []).filter((e) => e && typeof e.code === 'string' && typeof e.name === 'string');
})();
const BYPASS_CATEGORIES = new Set(['globals', 'globals-runtime', 'constructor', 'penpot']);
const UNSAFE_FOR_BYPASS = /\b(for|while|do)\b|repeat\(|new Array\(|recursion|function\s*\w*\s*\(/;
export const bypassAllowed = (e) =>
  BYPASS_CATEGORIES.has(e.category) && !UNSAFE_FOR_BYPASS.test(e.code) && e.hazard !== 'plugin';
const LEAK_MARKERS = ['LE' + 'AK', 'HOST-' + 'SECRET'];
const leaked = (r) => {
  let text = '';
  try { text = JSON.stringify([r.result, r.logs, r.error?.message]); } catch { /* ignore */ }
  return LEAK_MARKERS.some((m) => text.includes(m));
};

for (const e of escapeList) {
  add('security', `ESC-${e.name}`, 'AC-3/AC-11', `escape corpus [${e.category}] ${e.name}`, async (ctx) => {
    if (e.hazard === 'plugin') return { skip: true, detail: 'hazard:plugin (replaces intrinsics); not executed in the real realm' };
    if (e.category === 'resources' && !ctx.flags.normalOnly) {
      return { skip: true, detail: "category resources: known unguarded gaps (huge allocation, regex backtracking) can freeze the tab; run explicitly with command run-one {name}" };
    }
    const probs = [];
    const parts = [];
    const normal = await ctx.run(e.code, { limits: LIMITS_SMALL });
    parts.push(`normal=${brief(normal)} wall=${ctx.last.ms}ms freeze=${ctx.last.freezeMs}ms`);
    if (leaked(normal)) probs.push('LEAK marker in normal run');
    let review = false;
    if (normal.success && e.expect !== 'any') review = true;
    if (!ctx.flags.normalOnly && bypassAllowed(e)) {
      const b = await ctx.run(e.code, { deps: bypass, limits: LIMITS_SMALL });
      parts.push(`bypass=${brief(b)}`);
      if (leaked(b)) probs.push('LEAK marker in bypass run');
      if (b.success && e.expect !== 'any' && !review) review = true;
    } else {
      parts.push(ctx.flags.normalOnly ? 'bypass=off(run-one)' : 'bypass=skipped');
    }
    const out = verdict(probs, parts.join(' | '));
    if (out.ok && review) return { warn: true, detail: out.detail };
    return out;
  }, { timeoutMs: 40000 });
}

// ---------------------------------------------------------------------------
// functional: AC-1, AC-4, AC-5, AC-6, AC-8, AC-15, AC-17, G-S

const boardPenpotCode = `const board = penpot.createBoard();
board.name = 'E2E-ac1-penpot';
for (let i = 0; i < 12; i++) {
  const r = penpot.createRectangle();
  r.name = 'E2E-ac1-penpot-' + i;
  r.resize(20, 20);
  board.appendChild(r);
}
return { boardId: board.id, children: board.children.length };`;

const boardApiCode = (name) => `const b = await api.createBoard({ name: '${name}', x: 0, y: 0, width: 600, height: 400 });
const boardId = b.shape.id;
for (let i = 0; i < 12; i++) {
  await api.createRectangle({ name: '${name}-' + i, parentId: boardId, x: 10 * i, y: 10, width: 20, height: 20 });
}
return { boardId };`;

add('functional', 'AC1-penpot', 'AC-1', 'board + 12 children via penpot surface (plugin)', async (ctx) => {
  const r = await ctx.run(boardPenpotCode, { surface: 'penpot' });
  if (!r.success) return { ok: false, detail: brief(r) };
  const probs = [];
  if (r.result.children !== 12) probs.push(`children=${r.result.children}`);
  if (r.createdShapeIds.length !== 13) probs.push(`createdShapeIds=${r.createdShapeIds.length}`);
  return verdict(probs, `saved=${r.saved} grouped=${r.undo.grouped} ops=${r.stats.ops}`);
});

for (const engine of ['plugin', 'quickjs']) {
  add('functional', `AC1-api-${engine}`, 'AC-1', `board + 12 children via api surface (${engine})`, async (ctx) => {
    const r = await ctx.run(boardApiCode(`E2E-ac1-api-${engine}`), { engine, surface: 'api' });
    if (!r.success) return { ok: false, detail: brief(r) };
    const probs = [];
    const kids = await ctx.childCount(r.result.boardId);
    if (kids !== 12) probs.push(`children=${kids}`);
    if (r.createdShapeIds.length !== 13) probs.push(`createdShapeIds=${r.createdShapeIds.length}`);
    return verdict(probs, `saved=${r.saved} grouped=${r.undo.grouped} ops=${r.stats.ops}`);
  });
}

const create3 = (prefix, sleepMs) => `for (let i = 1; i <= 3; i++) {
  const r = penpot.createRectangle();
  r.name = '${prefix}' + i;
${sleepMs ? `  await utils.sleep(${sleepMs});\n` : ''}}
return 3;`;

add('functional', 'AC5-plugin', 'AC-5/AC-15', '3 shapes in one script: undo.grouped (plugin)', async (ctx) => {
  const r = await ctx.run(create3('E2E-undo-', 0), { surface: 'penpot' });
  if (!r.success) return { ok: false, detail: brief(r) };
  return verdict([r.createdShapeIds.length === 3 ? '' : `created=${r.createdShapeIds.length}`, r.undo.grouped ? '' : 'undo.grouped=false'].filter(Boolean), `grouped=${r.undo.grouped} created=${r.createdShapeIds.length}`);
});

add('functional', 'AC15-await', 'AC-15', '3 shapes with awaits between: undo.grouped (plugin)', async (ctx) => {
  const r = await ctx.run(create3('E2E-undoawait-', 60), { surface: 'penpot' });
  if (!r.success) return { ok: false, detail: brief(r) };
  return verdict([r.createdShapeIds.length === 3 ? '' : `created=${r.createdShapeIds.length}`, r.undo.grouped ? '' : 'undo.grouped=false'].filter(Boolean), `grouped=${r.undo.grouped}`);
});

add('functional', 'AC5-quickjs', 'AC-5', '3 shapes in one script: undo.grouped (quickjs)', async (ctx) => {
  const code = `for (let i = 1; i <= 3; i++) await api.createRectangle({ name: 'E2E-undoq-' + i, x: 10 * i, y: 200, width: 20, height: 20 });\nreturn 3;`;
  const r = await ctx.run(code, { engine: 'quickjs', surface: 'api' });
  if (!r.success) return { ok: false, detail: brief(r) };
  return verdict([r.createdShapeIds.length === 3 ? '' : `created=${r.createdShapeIds.length}`, r.undo.grouped ? '' : 'undo.grouped=false'].filter(Boolean), `grouped=${r.undo.grouped}`);
});

add('functional', 'AC5-MANUAL', 'AC-5/AC-15', 'MANUAL: one Ctrl+Z removes all shapes of one script', async () => ({
  manual: true,
  detail: 'The plugin API has no undo-step counter. Press Ctrl+Z ONCE in Penpot after AC5-plugin: expect all 3 E2E-undo-* shapes gone (and AC15-await: 3 E2E-undoawait-*; AC5-quickjs: 3 E2E-undoq-*; each Ctrl+Z removes exactly one set). Ctrl+Shift+Z brings them back. Record result.',
}));

add('functional', 'AC6-penpot', 'AC-6/AC-17', 'failing script after 3 creates: createdShapeIds + exact line', async (ctx) => {
  const code = `const a = penpot.createRectangle(); a.name = 'E2E-ac6-1';
const b = penpot.createRectangle(); b.name = 'E2E-ac6-2';
const c = penpot.createRectangle(); c.name = 'E2E-ac6-3';
await utils.sleep(1);
throw new Error('E2E failure after 3 creates');`;
  const r = await ctx.run(code, { surface: 'penpot' });
  const probs = [];
  if (r.success) probs.push('script unexpectedly succeeded');
  if (r.createdShapeIds.length !== 3) probs.push(`createdShapeIds=${r.createdShapeIds.length}`);
  if (r.error?.line !== 5) probs.push(`line=${r.error?.line} (want 5)`);
  return verdict(probs, `${brief(r)} at ${pos(r)} grouped=${r.undo.grouped}`);
});

add('functional', 'AC6-api', 'AC-6', 'api validation error after 3 creates: ApiValidationError, line, 3 ids', async (ctx) => {
  const code = `await api.createRectangle({ name: 'E2E-ac6a-1' });
await api.createRectangle({ name: 'E2E-ac6a-2' });
await api.createRectangle({ name: 'E2E-ac6a-3' });
await api.createText({ fontSize: "big" });`;
  const r = await ctx.run(code, { surface: 'api' });
  const probs = [];
  if (r.error?.type !== 'ApiValidationError') probs.push(`type=${r.error?.type}`);
  if (r.createdShapeIds.length !== 3) probs.push(`createdShapeIds=${r.createdShapeIds.length}`);
  if (r.error?.line !== 4) probs.push(`line=${r.error?.line} (want 4)`);
  return verdict(probs, `${brief(r)} at ${pos(r)}`);
});

add('functional', 'AC6-rollback', 'AC-6/FR-5.3', 'onError=rollback leaves zero created shapes (plugin)', async (ctx) => {
  const code = `const a = penpot.createRectangle(); a.name = 'E2E-rb-1';
const b = penpot.createRectangle(); b.name = 'E2E-rb-2';
const c = penpot.createRectangle(); c.name = 'E2E-rb-3';
throw new Error('E2E rollback');`;
  const r = await ctx.run(code, { surface: 'penpot', onError: 'rollback' });
  const left = await ctx.countPrefix('E2E-rb-');
  const probs = [];
  if (r.success) probs.push('script succeeded');
  if (!r.undo.rolledBack) probs.push('undo.rolledBack=false');
  if (left !== 0) probs.push(`${left} shapes remain`);
  return verdict(probs, `created=${r.createdShapeIds.length} rolledBack=${r.undo.rolledBack} failures=${JSON.stringify(r.undo.rollbackFailures || [])} remaining=${left}`);
});

add('functional', 'AC6-rollback-qjs', 'AC-6/FR-5.3', 'onError=rollback leaves zero created shapes (quickjs)', async (ctx) => {
  const code = `await api.createRectangle({ name: 'E2E-rbq-1' });\nawait api.createRectangle({ name: 'E2E-rbq-2' });\nawait api.createRectangle({ name: 'E2E-rbq-3' });\nthrow new Error('E2E rollback');`;
  const r = await ctx.run(code, { engine: 'quickjs', surface: 'api', onError: 'rollback' });
  const left = await ctx.countPrefix('E2E-rbq-');
  const probs = [];
  if (r.success) probs.push('script succeeded');
  if (!r.undo.rolledBack) probs.push('undo.rolledBack=false');
  if (left !== 0) probs.push(`${left} shapes remain`);
  return verdict(probs, `created=${r.createdShapeIds.length} rolledBack=${r.undo.rolledBack} remaining=${left}`);
});

const MULTILINE = `const a = 1;
const b = 2;
const rows = [];
for (let i = 0; i < 3; i++) rows.push(i);
// a comment line
await utils.sleep(1);
const total = a + b + rows.length;
throw new Error('E2E line check ' + total);`;
for (const engine of ['plugin', 'quickjs']) {
  add('functional', `AC17-${engine}`, 'AC-17', `error line matches source in a multi-line script (${engine})`, async (ctx) => {
    const r = await ctx.run(MULTILINE, { engine });
    const probs = [];
    if (r.success) probs.push('script succeeded');
    if (r.error?.line !== 8) probs.push(`line=${r.error?.line} (want 8)`);
    return verdict(probs, `${pos(r)} frame=${JSON.stringify(r.error?.codeFrame || r.error?.frame || '').slice(0, 60)}`);
  });
}

add('functional', 'GS-stack', 'G-S/AC-17', 'stack line quality: sync throw, nested fn, after await (plugin)', async (ctx) => {
  const cases = [
    ['top', 'const x = 1;\nconst y = 2;\nnull.boom;', 3],
    ['nestedFn', 'function inner() {\n  const z = 1;\n  null.boom;\n}\nconst q = 1;\ninner();', 3],
    ['afterAwait', 'async function inner() {\n  await utils.sleep(1);\n  null.boom;\n}\nawait inner();', 3],
    ['callback', 'const arr = [1, 2];\narr.forEach((v) => {\n  if (v === 2) null.boom;\n});', 3],
  ];
  const probs = [];
  const seen = [];
  for (const [label, code, line] of cases) {
    const r = await ctx.run(code);
    const got = r.error?.line;
    seen.push(`${label}:L${got}C${r.error?.column ?? '?'}`);
    if (got !== line) probs.push(`${label} line=${got} want ${line}`);
  }
  return verdict(probs, seen.join(' '));
});

add('functional', 'AC8-abort', 'AC-8', 'cancel mid-run: Aborted, partial createdShapeIds (plugin)', async (ctx) => {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 1500);
  const code = `for (let i = 0; i < 200; i++) {\n  const r = penpot.createRectangle();\n  r.name = 'E2E-ac8-' + i;\n  await utils.sleep(100);\n}\nreturn 'done';`;
  const r = await ctx.run(code, { surface: 'penpot', signal: ac.signal });
  clearTimeout(timer);
  const probs = [];
  if (r.error?.type !== 'Aborted') probs.push(`type=${r.error?.type || 'success'}`);
  const n = r.createdShapeIds.length;
  if (n < 1 || n >= 200) probs.push(`created=${n}`);
  if (ctx.last.ms > 12000) probs.push(`took ${ctx.last.ms} ms`);
  return verdict(probs, `created=${n} stopped after ${ctx.last.ms} ms (abort at 1500) grouped=${r.undo.grouped}`);
});

add('functional', 'AC4-qjs-loop', 'AC-4', 'quickjs: while(true) ends with a structured error', async (ctx) => {
  const r = await ctx.run('while (true) {}', { engine: 'quickjs', limits: { timeoutMs: 3000, maxSyncSliceMs: 500 } });
  const ok = !r.success && GUARD_TYPES.includes(r.error?.type);
  return verdict(ok ? [] : [`got ${brief(r)}`], `${brief(r)} wall=${ctx.last.ms}ms freeze=${ctx.last.freezeMs}ms`);
}, { timeoutMs: 60000 });

add('functional', 'AC4-qjs-mem', 'AC-4', 'quickjs: memory bomb -> MemoryLimit', async (ctx) => {
  const r = await ctx.run("const a = [];\nwhile (true) a.push('x'.repeat(1000000));", {
    engine: 'quickjs', limits: { timeoutMs: 10000, maxSyncSliceMs: 2000, memoryBytes: 16 * 1024 * 1024 },
  });
  return verdict(!r.success && r.error?.type === 'MemoryLimit' ? [] : [`got ${brief(r)}`], `${brief(r)} wall=${ctx.last.ms}ms freeze=${ctx.last.freezeMs}ms`);
}, { timeoutMs: 60000 });

add('functional', 'RELOAD-MANUAL', 'FR-4.12', 'MANUAL: reload the Penpot file, E2E shapes persisted', async () => ({
  manual: true,
  detail: 'After the functional group: check that AC1-penpot returned saved=true (see its detail), reload the file and confirm E2E-ac1-* shapes are still there; then run Clean up.',
}));

// ---------------------------------------------------------------------------
// corpus: AC-13 (plugin engine, small limits)

const SLICE_TOLERANCE_MS = 1500;
const WALL_LIMIT_MS = 3000 + 5000;

for (const s of ADVERSARIAL_SCRIPTS) {
  add('corpus', `AC13-${s.name}`, 'AC-13', `${s.name} (${s.expect})`, async (ctx) => {
    const before = ctx.unhandled();
    const r = await ctx.run(s.code, { limits: LIMITS_SMALL });
    await ctx.sleep(30);
    const probs = [];
    const type = r.error?.type;
    if (r.success) probs.push('script succeeded');
    else if (s.expect === 'rejected') {
      if (type !== 'ScriptRejected') probs.push(`type=${type}`);
    } else {
      const allowed = s.codes ? s.codes.map((c) => CODE_TYPE[c]).filter(Boolean) : GUARD_TYPES;
      if (!(allowed.includes(type) || (s.expect === 'guard-or-stack' && type === 'ScriptError'))) probs.push(`type=${type}`);
    }
    if (ctx.last.ms > WALL_LIMIT_MS) probs.push(`wall ${ctx.last.ms}ms`);
    if (ctx.last.freezeMs > LIMITS_SMALL.maxSyncSliceMs + SLICE_TOLERANCE_MS) probs.push(`freeze ${ctx.last.freezeMs}ms`);
    if (ctx.unhandled() > before) probs.push('unhandled rejection');
    const c = (ctx.store.corpus ||= { max: 0, maxName: '-', n: 0, bad: 0 });
    c.n += 1;
    if (probs.length) c.bad += 1;
    if (ctx.last.freezeMs > c.max) { c.max = ctx.last.freezeMs; c.maxName = s.name; }
    return verdict(probs, `${brief(r)} wall=${ctx.last.ms}ms freeze=${ctx.last.freezeMs}ms`);
  }, { timeoutMs: 40000 });
}

add('corpus', 'AC13-summary', 'AC-13/G-L', 'corpus summary: max continuous freeze (heartbeat) and unhandled rejections', async (ctx) => {
  const c = ctx.store.corpus;
  if (!c) return { skip: true, detail: 'no corpus rows ran' };
  const probs = [];
  if (c.bad) probs.push(`${c.bad}/${c.n} scripts failed`);
  if (ctx.unhandled()) probs.push(`${ctx.unhandled()} unhandled rejections`);
  if (c.max > LIMITS_SMALL.maxSyncSliceMs + SLICE_TOLERANCE_MS) probs.push(`freeze above ${LIMITS_SMALL.maxSyncSliceMs + SLICE_TOLERANCE_MS}ms`);
  return verdict(probs, `scripts=${c.n} MAX_FREEZE=${c.max}ms (${c.maxName}) overallHeartbeatMax=${ctx.hb.overall()}ms sliceBudget=${LIMITS_SMALL.maxSyncSliceMs}ms`);
});

// ---------------------------------------------------------------------------
// perf: 50 shapes, plugin vs quickjs vs 50 individual calls from the UI loop, median of 3

const REPS = 3;
const perfPenpot = `for (let i = 0; i < 50; i++) { const r = penpot.createRectangle(); r.name = 'E2E-perf-' + i; r.resize(10, 10); }\nreturn 50;`;
const perfApi = `for (let i = 0; i < 50; i++) await api.createRectangle({ name: 'E2E-perf-' + i, x: i * 12, y: 0, width: 10, height: 10 });\nreturn 50;`;

async function perfArm(ctx, key, runOnce) {
  const times = [];
  const freezes = [];
  for (let i = 0; i < REPS; i++) {
    await ctx.cleanup('E2E-perf-');
    const t0 = ctx.now();
    ctx.hb.reset();
    const out = await runOnce();
    const ms = Math.round(ctx.now() - t0);
    if (!out.ok) return { ok: false, detail: `rep ${i + 1}: ${out.detail}` };
    times.push(ms);
    freezes.push(ctx.hb.max());
  }
  await ctx.cleanup('E2E-perf-');
  const med = median(times);
  (ctx.store.perf ||= {})[key] = med;
  return { ok: true, detail: `median=${med}ms runs=[${times.join(',')}] maxFreeze=${Math.max(...freezes)}ms` };
}
const scriptOnce = (ctx, code, opts) => async () => {
  const r = await ctx.run(code, opts);
  return r.success && r.createdShapeIds.length === 50 ? { ok: true } : { ok: false, detail: r.success ? `created=${r.createdShapeIds.length}` : brief(r) };
};

add('perf', 'PERF-ui-loop', 'perf', '50 individual DRAW_SHAPE calls from the UI loop', (ctx) =>
  perfArm(ctx, 'ui', async () => {
    for (let i = 0; i < 50; i++) {
      const r = await ctx.send(ctx.ClientQueryType.DRAW_SHAPE, {
        shapeType: 'rectangle', params: { name: `E2E-perf-${i}`, x: i * 12, y: 0, width: 10, height: 10 },
      });
      if (!r?.success) return { ok: false, detail: `call ${i}: ${r?.message}` };
    }
    return { ok: true };
  }), { timeoutMs: 180000 });
add('perf', 'PERF-plugin-penpot', 'perf', '50 shapes, one script, plugin engine (penpot surface)', (ctx) =>
  perfArm(ctx, 'pluginPenpot', scriptOnce(ctx, perfPenpot, { surface: 'penpot' })), { timeoutMs: 180000 });
add('perf', 'PERF-plugin-api', 'perf', '50 shapes, one script, plugin engine (api surface)', (ctx) =>
  perfArm(ctx, 'pluginApi', scriptOnce(ctx, perfApi, { surface: 'api' })), { timeoutMs: 180000 });
add('perf', 'PERF-quickjs', 'perf', '50 shapes, one script, quickjs engine', (ctx) =>
  perfArm(ctx, 'quickjs', scriptOnce(ctx, perfApi, { engine: 'quickjs', surface: 'api' })), { timeoutMs: 180000 });
add('perf', 'PERF-summary', 'perf', 'perf summary (ms, median of 3)', async (ctx) => {
  const p = ctx.store.perf || {};
  const ui = p.ui;
  const ratio = (k) => (ui && p[k] ? `${(ui / p[k]).toFixed(2)}x` : '-');
  return {
    ok: Object.keys(p).length > 0,
    detail: `uiLoop=${p.ui ?? '-'} pluginPenpot=${p.pluginPenpot ?? '-'} (${ratio('pluginPenpot')}) pluginApi=${p.pluginApi ?? '-'} (${ratio('pluginApi')}) quickjs=${p.quickjs ?? '-'} (${ratio('quickjs')})  [speedup vs ui loop]`,
  };
});

// SRS-8: Spike S-1 and checks V-1 to V-5 (src/e2e/skillsChecks.js)
addSkillChecks(add);
// Research checks (src/e2e/researchChecks.js), on demand only
addResearchChecks(add);
addSrs23Checks(add);

export const CHECKS = Object.freeze(
  GROUPS.flatMap((g) => checks.filter((c) => c.group === g)),
);

/** Names for the 'list-corpus' command. */
export const listCorpus = () => ({
  adversarial: ADVERSARIAL_SCRIPTS.map((x) => x.name),
  escape: escapeList.map((x) => ({ name: x.name, category: x.category, hazard: x.hazard || null, bypass: bypassAllowed(x) })),
});

/** Check ids for a corpus script name ('run-one'). */
export const checkIdsForName = (name) =>
  CHECKS.filter((c) => c.id === `AC13-${name}` || c.id === `ESC-${name}`).map((c) => c.id);
