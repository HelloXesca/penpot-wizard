import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  prepareScript,
  wrapForFunction,
  mapRuntimePosition,
  mapRuntimeError,
  positionFromStack,
  findSesForbiddenTokens,
  PrepareScriptError,
  DENIED_IDENTIFIERS,
  GUARD_FN,
  WRAPPER_PREFIX,
  WRAPPER_SUFFIX,
  SCRIPT_SOURCE_URL,
  FUNCTION_WRAPPER_LINE_OFFSET,
} from '../prepareScript.js';
import { createGuard, isGuardError } from '../../plugin/script/guard.js';
import { ADVERSARIAL_SCRIPTS } from './adversarialScripts.js';
import { findForbiddenTokens } from '../../../scripts/checkPluginBundle.js';

// SES-forbidden tokens, built by concatenation so this file stays clean too.
const EV = 'ev' + 'al';
const IMP = 'imp' + 'ort';
const HTML_OPEN = '<' + '!' + '--';
const HTML_CLOSE = '-' + '-' + '>';
const SES_RES = [
  new RegExp('\\b' + EV + '\\s*\\('),
  new RegExp('\\b' + IMP + '\\s*(?:\\(|/[/*])'),
  new RegExp(HTML_OPEN),
  new RegExp(HTML_CLOSE),
];
const hasSesToken = (text) => SES_RES.some((re) => re.test(text));

const SLICE_LIMITS = { maxSyncSliceMs: 200, timeoutMs: 500 };
const lineCount = (s) => s.split(/\r\n|[\n\r\u2028\u2029]/).length;

/** Evaluate a prepared script the way the plugin runner will (engine B). */
function compile(prepared, params = ['penpot', 'console']) {
  // eslint-disable-next-line no-new-func -- engine B evaluates exactly like this
  return new Function(...params, ...prepared.guardParams, wrapForFunction(prepared.source));
}

async function runScript(code, { limits = SLICE_LIMITS, penpot = {}, options } = {}) {
  const prepared = prepareScript(code, options);
  const guard = createGuard({ limits });
  const fn = compile(prepared);
  const hooks = prepared.guardParams.map((p) => (p === GUARD_FN ? guard.check : guard.awaitHook));
  const t0 = Date.now();
  try {
    const value = await guard.race(fn(penpot, console, ...hooks));
    return { ok: true, value, ms: Date.now() - t0, guard, prepared };
  } catch (error) {
    return { ok: false, error, ms: Date.now() - t0, guard, prepared };
  }
}

function rejectionOf(code, options) {
  try {
    prepareScript(code, options);
  } catch (e) {
    return e;
  }
  throw new Error('expected prepareScript to throw for: ' + code);
}

// ---------------------------------------------------------------------------

describe('adversarial corpus (WP-0.4, AC-13)', () => {
  it('has unique names and covers every expectation kind', () => {
    const names = ADVERSARIAL_SCRIPTS.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
    expect(new Set(ADVERSARIAL_SCRIPTS.map((s) => s.expect))).toEqual(new Set(['guard', 'guard-or-stack', 'rejected']));
  });

  for (const script of ADVERSARIAL_SCRIPTS) {
    if (script.expect === 'rejected') {
      it(script.name + ' is rejected by the pre-scan', () => {
        const err = rejectionOf(script.code);
        expect(err).toBeInstanceOf(PrepareScriptError);
        expect(err.type).toBe('ScriptRejected');
        expect(err.rule).toBe(script.rule);
        expect(err.line).toBeGreaterThanOrEqual(1);
      });
      continue;
    }
    it(script.name + ' ends with a structured error in < 1 s (200 ms slice)', async () => {
      const r = await runScript(script.code);
      expect(r.ok).toBe(false);
      expect(r.ms).toBeLessThan(1000);
      if (script.expect === 'guard') {
        expect(isGuardError(r.error)).toBe(true);
      } else {
        expect(isGuardError(r.error) || r.error instanceof RangeError).toBe(true);
      }
      if (script.codes) expect(script.codes).toContain(r.error.code);
      // the run is over: the guard is poisoned
      expect(r.guard.state().ended).toBe(true);
      expect(() => r.guard.check()).toThrow();
      // instrumentation kept the line structure and produced clean text
      expect(lineCount(r.prepared.source)).toBe(lineCount(script.code));
      expect(hasSesToken(wrapForFunction(r.prepared.source))).toBe(false);
    });
  }

  it('the sync-slice cap alone stops a tight loop when the iteration budget is huge', async () => {
    const r = await runScript('while (true) {}', { limits: { ...SLICE_LIMITS, maxIterations: 1e15 } });
    expect(r.error.code).toBe('PW_SYNC_SLICE_EXCEEDED');
    expect(r.error.name).toBe('SyncSliceExceeded');
    expect(r.ms).toBeGreaterThanOrEqual(190);
    expect(r.ms).toBeLessThan(1000);
  });

  it('a microtask-only await loop is stopped by the slice cap', async () => {
    const r = await runScript('let n = 0;\nwhile (true) { await null; n++; }', { limits: { ...SLICE_LIMITS, maxIterations: 1e15 } });
    expect(r.error.code).toBe('PW_SYNC_SLICE_EXCEEDED');
    expect(r.ms).toBeLessThan(1000);
  });

  it('the budget error reports the iteration limit and a loop position in the model code', async () => {
    const code = 'let i = 0;\nwhile (true) { i++; }';
    const r = await runScript(code, { limits: { ...SLICE_LIMITS, maxIterations: 1000 } });
    expect(r.error.code).toBe('PW_BUDGET_EXCEEDED');
    expect(r.error.name).toBe('LoopBudgetExceeded');
    expect(r.guard.state().iterations).toBe(1001);
    const pos = mapRuntimeError(r.prepared, r.error);
    expect(pos).toEqual({ line: 2, column: code.split('\n')[1].indexOf('{') + 2 });
  });
});

// ---------------------------------------------------------------------------

describe('reject rules (FR-4.8, FR-1.4 positions)', () => {
  const cases = [
    // [code, rule, line, column]
    [IMP + "('https://x.invalid')", 'no-import', 1, 1],
    ['const a = 1;\n  ' + IMP + " x from 'y'", 'no-import', 2, 3],
    ['const u = ' + IMP + '.meta.url', 'no-import', 1, 11],
    ['export const a = 1', 'no-import', 1, 1],
    ['let o = {};\nwith (o) {}', 'no-with', 2, 1],
    ['debugger;', 'no-debugger', 1, 1],
    ['__pwChk();', 'no-reserved-prefix', 1, 1],
    ['const x = 1;\nlet __pwState = 2', 'no-reserved-prefix', 2, 5],
    ['a.constructor', 'no-constructor-access', 1, 3],
    ["a['constructor']", 'no-constructor-access', 1, 3],
    ['a[`prototype`]', 'no-constructor-access', 1, 3],
    ['a.__proto__ = null', 'no-constructor-access', 1, 3],
    ['Array.prototype.x = 1', 'no-constructor-access', 1, 7],
    ['a?.constructor', 'no-constructor-access', 1, 4],
    ['const { constructor: C } = a', 'no-constructor-access', 1, 9],
    ['const o = { __proto__: null }', 'no-constructor-access', 1, 13],
    ["Object.getOwnPropertyDescriptor(f, 'constructor')", 'no-constructor-access', 1, 36],
    ['x.__defineGetter__', 'no-constructor-access', 1, 3],
    ['return this', 'no-top-level-this', 1, 8],
    ['const f = () => this', 'no-top-level-this', 1, 17],
    ['arguments.length', 'no-top-level-arguments', 1, 1],
  ];
  for (const [code, rule, line, column] of cases) {
    it(rule + ' at ' + line + ':' + column + ' for ' + JSON.stringify(code), () => {
      const err = rejectionOf(code);
      expect(err).toBeInstanceOf(PrepareScriptError);
      expect(err.type).toBe('ScriptRejected');
      expect(err.rule).toBe(rule);
      expect({ line: err.line, column: err.column }).toEqual({ line, column });
      expect(typeof err.hint).toBe('string');
    });
  }

  for (const name of ['eval', 'Function', 'globalThis', 'Compartment', 'lockdown', 'harden', 'fetch', 'setTimeout',
    'setInterval', 'queueMicrotask', 'Reflect', 'Proxy', 'WebAssembly', 'self', 'window', 'document']) {
    it('denies identifier ' + name + ' with its position', () => {
      expect(DENIED_IDENTIFIERS).toContain(name);
      const err = rejectionOf('const ok = 1;\nconst x =  ' + name + ';');
      expect(err.rule).toBe('no-forbidden-identifier');
      expect({ line: err.line, column: err.column }).toEqual({ line: 2, column: 12 });
      expect(err.message).toContain(name);
    });
  }

  it('reports every violation, sorted by position', () => {
    const err = rejectionOf('fetch(1);\nconst w = window;\nx.constructor;');
    expect(err.violations.map((v) => [v.rule, v.line, v.column])).toEqual([
      ['no-forbidden-identifier', 1, 1],
      ['no-forbidden-identifier', 2, 11],
      ['no-constructor-access', 3, 3],
    ]);
  });

  it('allows harmless uses of denied names (non-computed members, keys, class constructors, labels)', () => {
    const code = [
      'const o = { window: 1, fetch: 2, document: 3 };',
      'const d = shape.document + o.window + o.fetch;',
      'class A { constructor() { this.x = 1; } get y() { return this.x; } static z = 1; }',
      'function f() { return arguments.length + (this ? 1 : 0); }',
      'loop: for (const k of [1]) { break loop; }',
      'return new A().y + d + f.call(null)',
    ].join('\n');
    expect(() => prepareScript(code)).not.toThrow();
  });

  it('positions syntax errors with the parser (FR-1.4)', () => {
    const e1 = rejectionOf('for (let i = 0; i <; i++) {}');
    expect([e1.type, e1.line, e1.column]).toEqual(['SyntaxError', 1, 20]);
    const e2 = rejectionOf('const a = 1;\nconst = 2;');
    expect([e2.type, e2.line, e2.column]).toEqual(['SyntaxError', 2, 7]);
  });

  it('rejects strict-mode-only errors with the right position (scripts run strict)', () => {
    const e1 = rejectionOf('let x = 010;');
    expect([e1.type, e1.line, e1.column]).toEqual(['SyntaxError', 1, 9]);
    const e2 = rejectionOf('a = 1;\nfunction f(a, a) {}');
    expect([e2.type, e2.line, e2.column]).toEqual(['SyntaxError', 2, 15]);
  });

  it('accepts top-level await and return', () => {
    expect(() => prepareScript('const x = await Promise.resolve(1);\nreturn x')).not.toThrow();
  });

  it('enforces maxCodeBytes in UTF-8 bytes', () => {
    const err = rejectionOf('const s = "' + 'é'.repeat(40) + '";', { maxCodeBytes: 64 });
    expect(err.rule).toBe('code-too-large');
    expect(() => prepareScript('const s = 1;', { maxCodeBytes: 64 })).not.toThrow();
  });

  it('rejects non-string input with a structured error', () => {
    const err = rejectionOf(42);
    expect(err).toBeInstanceOf(PrepareScriptError);
    expect(err.type).toBe('SyntaxError');
  });

  it('lint mode (engine A) only rejects syntax and modules, and leaves the code untouched', () => {
    const code = 'while (true) {} // fetch(window)';
    const p = prepareScript(code, { mode: 'lint' });
    expect(p.source).toBe(code);
    expect(p.guardParams).toEqual([]);
    expect(rejectionOf(IMP + "('x')", { mode: 'lint' }).rule).toBe('no-import');
    expect(rejectionOf('for (;', { mode: 'lint' }).type).toBe('SyntaxError');
  });

  it('detects free use of penpot and api', () => {
    expect(prepareScript('penpot.createRectangle()')).toMatchObject({ usesPenpot: true, usesApi: false });
    expect(prepareScript('await api.drawShape({})')).toMatchObject({ usesPenpot: false, usesApi: true });
    expect(prepareScript('const x = { penpot: 1 }; x.api')).toMatchObject({ usesPenpot: false, usesApi: false });
  });
});

// ---------------------------------------------------------------------------

describe('sanitise pass (FR-4.10, S23)', () => {
  const evaluate = async (code) => {
    const r = await runScript(code);
    if (!r.ok) throw r.error;
    return r;
  };

  it('rewrites forbidden tokens inside strings without changing their value', async () => {
    const values = ['Next ' + HTML_CLOSE, HTML_OPEN + ' x', EV + '(1)', IMP + '(x)', IMP + ' //y', EV + '  (z'];
    const code = 'return [' + values.map((v) => JSON.stringify(v)).join(', ') + ']';
    const r = await evaluate(code);
    expect(hasSesToken(r.prepared.source)).toBe(false);
    expect(r.value).toEqual(values);
  });

  it('rewrites tokens inside template literals (cooked value kept)', async () => {
    const r = await evaluate('const n = 2;\nreturn `' + HTML_OPEN + ' ${n} ' + EV + '( ' + HTML_CLOSE + '`');
    expect(hasSesToken(r.prepared.source)).toBe(false);
    expect(r.value).toBe(HTML_OPEN + ' 2 ' + EV + '( ' + HTML_CLOSE);
  });

  it('rewrites tokens inside regular expressions (same matches, incl. classes and lookbehind)', async () => {
    const code = [
      'const a = /' + HTML_CLOSE + '/;',
      'const b = /[' + HTML_OPEN + ']+/;',
      'const c = /(?<' + '!' + '--)x/;',
      'const d = /' + EV + '\\(/u;',
      "return [a.test('a" + HTML_CLOSE + "'), b.exec('zz<!-')[0], c.test('-x'), c.test('--x'), d.test('" + EV + "(')]",
    ].join('\n');
    const r = await evaluate(code);
    expect(hasSesToken(r.prepared.source)).toBe(false);
    expect(r.value).toEqual([true, '<!-', true, false, true]);
  });

  it('blanks comments in place, including forbidden tokens in them', async () => {
    const code = '// ' + EV + '(x) ' + HTML_CLOSE + '\nconst a = 1; /* ' + IMP + '(y)\n' + HTML_OPEN + ' */\nreturn a';
    const r = await evaluate(code);
    expect(hasSesToken(r.prepared.source)).toBe(false);
    expect(lineCount(r.prepared.source)).toBe(lineCount(code));
    expect(r.value).toBe(1);
  });

  it('removes HTML-like comments (script goal) instead of failing', async () => {
    const code = 'const x = 1 ' + HTML_OPEN + ' hidden\n' + HTML_CLOSE + ' also hidden\nreturn x';
    const r = await evaluate(code);
    expect(hasSesToken(r.prepared.source)).toBe(false);
    expect(r.value).toBe(1);
  });

  it('rewrites the code form a' + '-' + '->b to a-- >b with the same result', async () => {
    const r = await evaluate('let a = 2, b = 1;\nconst t = a' + HTML_CLOSE + 'b;\nreturn [t, a]');
    expect(r.prepared.source).toContain('a-- >b');
    expect(hasSesToken(r.prepared.source)).toBe(false);
    expect(r.value).toEqual([true, 1]);
  });

  it('rejects code-form tokens it cannot rewrite, with a position', () => {
    const err = rejectionOf('const x = 1;\nmath.' + EV + '(1)');
    expect(err.rule).toBe('ses-forbidden-token');
    expect({ line: err.line, column: err.column }).toEqual({ line: 2, column: 6 });
  });

  it('accepts a model writing a label like "Next ' + HTML_CLOSE + '" (the S23 failure)', async () => {
    const r = await evaluate('const label = "Next ' + HTML_CLOSE + '";\nreturn label.length');
    expect(r.value).toBe(8);
  });
});

// ---------------------------------------------------------------------------

describe('instrumentation shape (FR-4.9)', () => {
  it('inserts the checker in loop and function bodies, wrapping braceless bodies and arrow expressions', () => {
    const { source } = prepareScript('for (const s of a) s.x += 1;\nconst f = (x) => x * 2;\nwhile (i < 3) { i++; }\nfunction g() { return 1; }');
    expect(source).toBe(
      'for (const s of a) {__pwChk();s.x += 1;}\nconst f = (x) => (__pwChk(),x * 2);\nwhile (i < 3) {__pwChk(); i++; }\nfunction g() {__pwChk(); return 1; }',
    );
  });

  it('keeps arrow object bodies and nested braceless loops valid', () => {
    expect(prepareScript('const f = a => ({ a });').source).toBe('const f = a => ((__pwChk(),{ a }));');
    expect(prepareScript('for (;;) for (;;) x;').source).toBe('for (;;) {__pwChk();for (;;) {__pwChk();x;}}');
    expect(prepareScript('const h = a => b => a + b;').source).toBe('const h = a => (__pwChk(),b => (__pwChk(),a + b));');
  });

  it('never inserts newlines: line count and every line start are preserved', () => {
    const fixtures = [...ADVERSARIAL_SCRIPTS.filter((s) => s.expect !== 'rejected').map((s) => s.code),
      'if (a)\n  for (;;)\n    x();\nconst f = (q) =>\n  q + 1;\r\nwhile (0) y();\u2028z()'];
    for (const code of fixtures) {
      const { source } = prepareScript(code);
      const orig = code.split(/\r\n|[\n\r\u2028\u2029]/);
      const out = source.split(/\r\n|[\n\r\u2028\u2029]/);
      expect(out.length).toBe(orig.length);
    }
  });

  it('is idempotent on already-safe code (no loops or functions)', () => {
    const code = 'const a = 1;\nconst b = { c: [a, 2] };\nreturn b.c.length + a';
    expect(prepareScript(code).source).toBe(code);
  });

  it('is idempotent on its own output when guard calls are trusted', () => {
    const fixtures = [...ADVERSARIAL_SCRIPTS.filter((s) => s.expect !== 'rejected').map((s) => s.code),
      'const f = a => ({ a });\nfor (;;) for (;;) x;\nconst h = a => b => a + b;\nlet a = 2, b = 1; a' + HTML_CLOSE + 'b;',
      'const s = "' + HTML_CLOSE + '"; // ' + EV + '(\nawait p;'];
    for (const code of fixtures) {
      const once = prepareScript(code, { awaitHook: true });
      const twice = prepareScript(once.source, { awaitHook: true, trustGuardCalls: true });
      expect(twice.source).toBe(once.source);
    }
  });

  it('does not trust existing guard calls by default', () => {
    expect(rejectionOf('while (x) {__pwChk(); }').rule).toBe('no-reserved-prefix');
    expect(rejectionOf('const __pwChk = () => 1;', { trustGuardCalls: true }).rule).toBe('no-reserved-prefix');
  });

  it('awaitHook option wraps awaits and still runs', async () => {
    const p = prepareScript('const a = await Promise.resolve(2);\nreturn a + await 3', { awaitHook: true });
    expect(p.source).toBe('const a = await __pwAwait(await Promise.resolve(2));\nreturn a + await __pwAwait(await 3)');
    expect(p.guardParams).toEqual(['__pwChk', '__pwAwait']);
    const r = await runScript('const a = await Promise.resolve(2);\nreturn a + await 3', { options: { awaitHook: true } });
    expect(r.value).toBe(5);
  });

  it('keeps ordinary scripts working (control flow, generators, classes, async)', async () => {
    const code = [
      'let s = 0;',
      'outer: for (let i = 0; i < 5; i++) { for (let j = 0; j < 5; j++) { if (j === 2) continue outer; s += j; } }',
      'function* g() { yield 1; yield 2; }',
      'for (const v of g()) s += v;',
      'class P { constructor(x) { this.x = x; } get double() { return this.x * 2; } }',
      'const items = [3, 1, 2].sort((a, b) => a - b).map((n) => new P(n).double);',
      'async function later(v) { await null; return v; }',
      'const l = await later(7);',
      'let k = 0; do k++; while (k < 3);',
      'return { s, items, l, k }',
    ].join('\n');
    const r = await runScript(code);
    expect(r.ok).toBe(true);
    expect(r.value).toEqual({ s: 8, items: [2, 4, 6], l: 7, k: 3 });
  });
});

// ---------------------------------------------------------------------------

describe('runtime error positions (FR-1.4, S22, AC-17)', () => {
  it('uses the V8 one-line wrapper offset of +2', () => {
    expect(FUNCTION_WRAPPER_LINE_OFFSET).toBe(2);
    expect(wrapForFunction('x')).toBe(WRAPPER_PREFIX + 'x' + WRAPPER_SUFFIX);
    expect(WRAPPER_SUFFIX).toContain('sourceURL=' + SCRIPT_SOURCE_URL);
  });

  it('maps an error on a later line with inserted text before it back to the model column', async () => {
    const lines = [
      'const a = 1;',
      'const f = (x) => x + 1;',
      'let n = 0;',
      "while (n < 1) { n++; if (f(n) > 1) throw new Error('boom'); }",
      'return a',
    ];
    const r = await runScript(lines.join('\n'));
    expect(r.error.message).toBe('boom');
    const raw = positionFromStack(r.error.stack);
    expect(raw.line).toBe(4 + 2);
    expect(mapRuntimeError(r.prepared, r.error)).toEqual({ line: 4, column: lines[3].indexOf('new Error') + 1 });
  });

  it('maps an error on line 1 (wrapper prefix shift plus inserted text)', async () => {
    const code = "[1].forEach(() => { throw new Error('one'); });";
    const r = await runScript(code);
    expect(mapRuntimeError(r.prepared, r.error)).toEqual({ line: 1, column: code.indexOf('new Error') + 1 });
  });

  it('maps errors thrown after an await', async () => {
    const code = "await null;\nconst o = null;\nfor (const i of [1]) { await 0; throw new TypeError('late'); }";
    const r = await runScript(code);
    expect(r.error.name).toBe('TypeError');
    expect(mapRuntimeError(r.prepared, r.error)).toEqual({ line: 3, column: code.split('\n')[2].indexOf('new TypeError') + 1 });
  });

  it('returns null outside the script and for stacks without a script frame', () => {
    const p = prepareScript('const a = 1;');
    expect(mapRuntimePosition(p, { line: 1, column: 1 })).toBeNull();
    expect(mapRuntimePosition(p, { line: 99, column: 1 })).toBeNull();
    expect(mapRuntimeError(p, new Error('x'))).toBeNull();
    expect(mapRuntimeError(p, null)).toBeNull();
    expect(positionFromStack('at foo (file.js:1:2)')).toBeNull();
  });
});

// ---------------------------------------------------------------------------

describe('sticky guard through instrumented code (FR-4.14, S17.4)', () => {
  it('a callback that fires after the run ended dies at its first function entry', async () => {
    let created = 0;
    let later = null;
    const penpot = {
      createRectangle: () => {
        created += 1;
        return { id: 'r' + created };
      },
      onLater: (cb) => {
        later = cb;
      },
    };
    const r = await runScript('penpot.onLater(() => penpot.createRectangle());\nreturn "done"', { penpot });
    expect(r.value).toBe('done');
    expect(typeof later).toBe('function');
    let err;
    try {
      later();
    } catch (e) {
      err = e;
    }
    expect(err.code).toBe('PW_RUN_ENDED');
    expect(created).toBe(0);
  });

  it('a promise continuation scheduled before the end cannot proceed after it', async () => {
    let resume;
    const gate = new Promise((res) => {
      resume = res;
    });
    let after = 0;
    let kept = null;
    const penpot = {
      gate,
      mark: () => { after += 1; },
      keep: (p) => { kept = p; },
    };
    const r = await runScript('penpot.keep(penpot.gate.then(() => { penpot.mark(); }));\nreturn 1', { penpot });
    expect(r.value).toBe(1);
    // the detached continuation now runs after the end and must throw at entry
    resume();
    const err = await kept.then(() => null, (e) => e);
    expect(err.code).toBe('PW_RUN_ENDED');
    expect(after).toBe(0);
  });

  it('catching the budget error and continuing still ends with the guard error', async () => {
    const r = await runScript('let caught = 0;\nfor (;;) { try { while (true) {} } catch (e) { caught++; } }', {
      limits: { ...SLICE_LIMITS, maxIterations: 5000 },
    });
    expect(r.error.code).toBe('PW_BUDGET_EXCEEDED');
    expect(r.guard.state().tripped).toBe('PW_BUDGET_EXCEEDED');
  });
});

// ---------------------------------------------------------------------------

describe('the 50-shape spike script still runs after transformation (S20: compare by .id)', () => {
  const COLORS = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93'];
  // Copied from .gluecharm/docs/plans/spike-results/SpikePanel.reference.jsx (scriptB).
  const scriptB = (n) => `
const board = penpot.createBoard();
board.name = 'SPIKE-B';
board.resize(800, 800);
const ids = [];
for (let i = 0; i < ${n}; i++) {
  const r = penpot.createRectangle();
  r.name = 'b-' + i;
  r.resize(30, 30);
  r.x = board.x + (i % 20) * 38;
  r.y = board.y + Math.floor(i / 20) * 38;
  r.fills = [{ fillColor: ${JSON.stringify(COLORS)}[i % 5] }];
  board.appendChild(r);
  ids.push(r.id);
}
console.log('created', ids.length);
return { boardId: board.id, count: ids.length };
`;

  function fakePenpot() {
    let next = 0;
    const shapes = [];
    const make = (type) => {
      const s = {
        id: type + '-' + (next += 1), type, name: '', x: 0, y: 0, width: 100, height: 100, fills: [], children: [],
        resize(w, h) { this.width = w; this.height = h; },
        appendChild(c) { this.children.push(c); },
      };
      shapes.push(s);
      return s;
    };
    return {
      shapes,
      createBoard: () => make('board'),
      createRectangle: () => make('rect'),
    };
  }

  it('creates 50 rectangles inside the board', async () => {
    const penpot = fakePenpot();
    const prepared = prepareScript(scriptB(50));
    const logs = [];
    const guard = createGuard({ limits: SLICE_LIMITS });
    const fn = compile(prepared);
    const value = await guard.race(fn(penpot, { log: (...a) => logs.push(a.join(' ')) }, guard.check));
    expect(value.count).toBe(50);
    expect(value.boardId).toBe('board-1');
    const board = penpot.shapes[0];
    expect(board.children).toHaveLength(50);
    expect(board.children[49]).toMatchObject({ name: 'b-49', x: 9 * 38, y: 2 * 38, width: 30, fills: [{ fillColor: COLORS[4] }] });
    expect(logs).toEqual(['created 50']);
    expect(prepared.usesPenpot).toBe(true);
    expect(guard.state().iterations).toBe(50);
  });
});

// ---------------------------------------------------------------------------

describe('SES-forbidden tokens (FR-4.10, S23)', () => {
  const here = (rel) => fileURLToPath(new URL(rel, import.meta.url));

  for (const file of ['../prepareScript.js', '../../plugin/script/guard.js', '../../plugin/script/hostErrors.js', './adversarialScripts.js']) {
    it(file + ' contains none of the forbidden token classes', () => {
      const text = readFileSync(here(file), 'utf8');
      expect(hasSesToken(text)).toBe(false);
      expect(findForbiddenTokens(text)).toEqual([]);
      expect(findSesForbiddenTokens(text)).toEqual([]);
    });
  }

  it('guard.js is dependency-free (safe to bundle into plugin.js): only the dependency-free host-error registry', () => {
    const text = readFileSync(here('../../plugin/script/guard.js'), 'utf8');
    const imports = text.match(/^\s*import\s.*$/gm) || [];
    expect(imports.every((l) => /from '\.\/hostErrors';$/.test(l.trim()))).toBe(true);
    expect(/\brequire\s*\(/.test(text)).toBe(false);
    const registry = readFileSync(here('../../plugin/script/hostErrors.js'), 'utf8');
    expect(/^\s*import\s/m.test(registry)).toBe(false);
    expect(/\brequire\s*\(/.test(registry)).toBe(false);
  });

  it('findSesForbiddenTokens finds each token class with its index', () => {
    const text = 'a ' + EV + '(1) ' + IMP + '(2) ' + HTML_OPEN + ' ' + HTML_CLOSE + ' retrieval(3)';
    expect(findSesForbiddenTokens(text).map((t) => t.token)).toEqual([EV + '(', IMP + '(', HTML_OPEN, HTML_CLOSE]);
    expect(findSesForbiddenTokens(text)[0].index).toBe(2);
  });

  it('generated code for a token-heavy script is clean for the bundle checker too', () => {
    const code = [
      'const a = "' + HTML_OPEN + '", b = `' + EV + '(${a})`, c = /' + IMP + '\\(/;',
      '// ' + HTML_CLOSE,
      'let x = 3, y = 1; const z = x' + HTML_CLOSE + 'y;',
      'for (const s of [a, b]) console.log(s, c, z);',
    ].join('\n');
    const wrapped = wrapForFunction(prepareScript(code).source);
    expect(findForbiddenTokens(wrapped)).toEqual([]);
    expect(hasSesToken(wrapped)).toBe(false);
  });
});
