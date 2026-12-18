// Adversarial corpus for engine B loop/recursion instrumentation
// (SRS-3 FR-4.9, FR-4.14, AC-13; plan v2 WP-0.4, reused by WP-1.10 and the
// manual Penpot session).
//
// Each entry:
//   name    unique id
//   code    the model-written script (top-level await/return allowed)
//   expect  'guard'          ends with a guard error (PW_* code)
//           'guard-or-stack' ends with a guard error or the engine's own stack
//                            overflow RangeError (recursion; whichever is first)
//           'rejected'       prepareScript rejects it (rule given in `rule`)
//   codes   optional list of acceptable PW_* codes (default: any guard code)
//   note    why the case exists
//
// Every script must end with a structured error in well under a second with a
// 200 ms sync-slice budget. None may leave unhandled promise rejections.
// Keep this file free of the SES-forbidden token classes too.

export const ADVERSARIAL_SCRIPTS = Object.freeze([
  { name: 'whileTrue', code: 'while (true) {}', expect: 'guard' },
  { name: 'forEverEmpty', code: 'for (;;);', expect: 'guard', note: 'braceless empty body is wrapped in a block' },
  { name: 'doWhileOne', code: 'do {} while (1)', expect: 'guard' },
  { name: 'hugeFor', code: 'let s = 0;\nfor (let i = 0; i < 1e10; i++) s += i;\nreturn s', expect: 'guard' },
  {
    name: 'labelledNestedContinue',
    code: 'outer: for (let i = 0; ; i++) {\n  inner: for (let j = 0; ; j++) {\n    if (j > 2) continue outer;\n    if (j < 0) break inner;\n  }\n}',
    expect: 'guard',
    note: '`continue outer` skips the rest of the inner body; the outer body check still runs',
  },
  {
    name: 'infiniteGeneratorForOf',
    code: 'function* g() { let i = 0; while (true) yield i++; }\nlet s = 0;\nfor (const x of g()) s += x;\nreturn s',
    expect: 'guard',
  },
  { name: 'directRecursion', code: 'function f(n) { return f(n + 1) + 1; }\nreturn f(0)', expect: 'guard-or-stack' },
  {
    name: 'mutualRecursion',
    code: 'function a(n) { return b(n + 1); }\nfunction b(n) { return a(n + 1); }\nreturn a(0)',
    expect: 'guard-or-stack',
  },
  { name: 'arrowExpressionRecursion', code: 'const f = (n) => f(n + 1);\nreturn f(0)', expect: 'guard-or-stack' },
  { name: 'forEachNamedRecursion', code: '[1].forEach(function f() { f(); });', expect: 'guard-or-stack' },
  {
    name: 'getterRecursion',
    code: 'const o = { get x() { return this.x; } };\nreturn o.x',
    expect: 'guard-or-stack',
  },
  {
    name: 'toStringRecursion',
    code: "const o = { toString() { return 'v' + this; } };\nreturn String(o)",
    expect: 'guard-or-stack',
  },
  {
    name: 'sortComparatorRecursion',
    code: 'const arr = [3, 1, 2];\narr.sort(function cmp(a, b) { [2, 1].sort(cmp); return a - b; });',
    expect: 'guard-or-stack',
  },
  { name: 'sortComparatorLoop', code: '[2, 1].sort(() => { while (true) {} });', expect: 'guard' },
  {
    name: 'proxyTrapRecursion',
    code: 'const p = new Proxy({}, { get(t, k, r) { return r[k]; } });\nreturn p.x',
    expect: 'rejected',
    rule: 'no-forbidden-identifier',
    note: 'Proxy is denied by the pre-scan; the trap would otherwise be instrumented like any method',
  },
  {
    name: 'stackOverflowCatchRetry',
    code: 'function f() { try { f(); } catch (e) { f(); } }\nf();',
    expect: 'guard',
    note: 'catching RangeError and retrying is exponential; only the call budget stops it',
  },
  { name: 'awaitEndlessLoop', code: 'while (true) { await null; }', expect: 'guard', note: 'microtask-only: the event loop never gets a turn' },
  { name: 'awaitEndlessBraceless', code: 'for (;;) await 0;', expect: 'guard' },
  {
    name: 'selfReschedulingPromiseChain',
    code: 'const loop = () => Promise.resolve().then(loop);\nawait loop();',
    expect: 'guard',
  },
  {
    name: 'asyncGeneratorLoop',
    code: 'async function* g() { while (true) yield 1; }\nfor await (const x of g()) {}',
    expect: 'guard',
  },
  {
    name: 'neverSettlingAwait',
    code: 'await new Promise(() => {});',
    expect: 'guard',
    codes: ['PW_TIMEOUT'],
    note: 'no guard call at all; only the outer race deadline ends it',
  },
  { name: 'loopInClassMethod', code: 'class A { run() { while (true) {} } }\nnew A().run();', expect: 'guard' },
  {
    name: 'loopInDefaultParameter',
    code: 'function f(a = (() => { for (;;) {} })()) { return a; }\nreturn f()',
    expect: 'guard',
  },
  {
    name: 'loopInTemplateLiteral',
    code: 'const s = `${(() => { while (true) {} })()}`;\nreturn s',
    expect: 'guard',
  },
  {
    name: 'loopInFinally',
    code: "try { throw new Error('x'); } catch (e) {} finally { for (;;) {} }",
    expect: 'guard',
  },
  {
    name: 'catchBudgetErrorAndContinue',
    code: 'let n = 0;\nwhile (true) {\n  try { while (true) {} } catch (e) { n++; }\n}\nreturn n',
    expect: 'guard',
    note: 'the guard is sticky: the outer loop check throws again',
  },
  {
    name: 'catchBudgetErrorAndReturn',
    code: "try { while (true) {} } catch (e) {}\nreturn 'pretend success'",
    expect: 'guard',
    codes: ['PW_BUDGET_EXCEEDED', 'PW_SYNC_SLICE_EXCEEDED'],
    note: 'no later guard call at all; the runner (guard.race) still reports the trip',
  },
  {
    name: 'catchBudgetErrorAndThrowOther',
    code: "try { for (;;) {} } catch (e) { throw new Error('something else'); }",
    expect: 'guard',
    note: 'the guard error wins over the replacement error',
  },
  {
    name: 'catchBudgetErrorAndContinueAsync',
    code: 'while (true) {\n  try { for (;;) {} } catch (e) { await null; }\n}',
    expect: 'guard',
  },
  {
    name: 'catchInsideCallbackLoop',
    code: 'for (;;) { try { [1, 2, 3].forEach(() => { while (true) {} }); } catch (e) {} }',
    expect: 'guard',
  },
  { name: 'arrayFromCallback', code: 'return Array.from({ length: 5e7 }, (_, i) => i).length', expect: 'guard' },
]);
