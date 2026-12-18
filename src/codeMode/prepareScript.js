// prepareScript: parse, reject, sanitise and instrument model-written scripts
// (SRS-3 FR-1.2, FR-1.4, FR-4.8, FR-4.9, FR-4.10; plan v2 section 3.1).
//
// UI-ONLY. This module imports acorn, whose source contains token classes
// that SES rejects. It must never be imported from code bundled into
// plugin.js. The plugin receives only `prepared.source` plus the guard from
// ./guard.js (dependency-free, safe to bundle).
//
// This file itself must stay free of the SES token classes (direct-eval call,
// dynamic-import call, HTML comment open/close) even in comments, so every
// such pattern below is assembled by concatenation.
//
// PUBLIC API
//   prepareScript(code, options?) -> PreparedScript
//     options.mode            'instrument' (default, engine B) | 'lint' (engine A:
//                             syntax + import rules only, code left untouched)
//     options.maxCodeBytes    default 64 KiB (UTF-8)
//     options.awaitHook       default false. When true every `await X` becomes
//                             `await __pwAwait(await X)` (guard.awaitHook).
//     options.trustGuardCalls default false. Accepts existing `__pwChk()` calls
//                             (used to prove idempotence on instrumented output).
//   PreparedScript = {
//     mode, source,           // source: the script body to put inside the wrapper
//     lineOffset,             // FUNCTION_WRAPPER_LINE_OFFSET (2): stack line - 2 = model line
//     usesPenpot, usesApi,    // free use of `penpot` / `api` anywhere in the script
//     edits,                  // [{ start, end, text }] in original offsets (for mapping)
//     originalLineStarts,     // line start offsets of the original code (for mapping)
//     guardParams,            // parameter names the evaluator must bind
//   }
//   Throws PrepareScriptError { type: 'SyntaxError' | 'ScriptRejected', message,
//     line (1-based), column (1-based), rule?, hint?, violations? }.
//
//   wrapForFunction(source) -> string   the one-line `new Function` body:
//     '"use strict"; return (async () => {' + source + '\n})()'
//     Model line L appears as stack line L + 2 in V8 (S22); on model line 1
//     columns are shifted by WRAPPER_PREFIX.length.
//   mapRuntimePosition(prepared, { line, column }, { lineOffset? }) -> { line, column } | null
//     Maps a position from a runtime stack (1-based, wrapped + instrumented)
//     back to the model's original code, removing inserted text.
//   positionFromStack(stack) -> { line, column } | null   first `<anonymous>:L:C` frame
//   mapRuntimeError(prepared, error, { lineOffset? }) -> { line, column } | null
//   findSesForbiddenTokens(text) -> [{ token, index }]
//   RULES: rule id -> { message, hint }
//
// Typical use (UI side, WP-1.7):
//   const prepared = prepareScript(code);           // may throw PrepareScriptError
//   send prepared.source + prepared.guardParams to the plugin; there:
//   const fn = new Function('penpot', 'api', 'utils', 'console', ...guardParams,
//                           wrapForFunction(source));
//   await guard.race(fn(penpot, api, utils, console, guard.check));
//   on error: mapRuntimeError(prepared, err) -> model line/column.
//
// KNOWN LIMITS (engine B, documented in SRS-3 S17 / FR-4.14):
// - Native calls cannot be interrupted: `'x'.repeat(2 ** 26)`, a huge
//   `Array(n).fill()`, `JSON.stringify` of a big graph, a catastrophic regex.
//   Only code we instrument (loop bodies, function bodies) is counted.
// - Memory is not limited at all.
// - Recursion is bounded by the call counter and the engine's own stack limit
//   (RangeError). Recursion inside default-parameter initialisers runs before
//   the body's check and therefore relies on the stack limit alone.
// - The time cap is checked every 1024 guard calls; when each iteration calls
//   a slow host API the overshoot can be large (the guarded penpot proxy should
//   call guard.checkNow() per operation).
// - The pre-scan is defence in depth, not a sandbox: computed access such as
//   `x['con' + 'structor']` passes it. The realm (deleted globals, shadowed
//   parameters, strict mode) is the boundary.
// - String values 'constructor' and '__proto__' are rejected anywhere, also
//   in harmless places such as a log message.
// - Sanitising rewrites one character of a literal as an escape: the cooked
//   value is unchanged, but String.raw / tagged templates see the escape.
//
// Design notes / deviations from plan v2 section 3.1 (agreed with the spike
// results, SRS S16-S23):
// - Guard is a bare function parameter `__pwChk` (not `__wz.g`); the reserved
//   prefix is `__pw`.
// - Awaits are NOT instrumented by default; the runner covers never-settling
//   awaits with guard.race(). `awaitHook: true` enables the plan's y() hook.
// - Statement line markers are not implemented: S22 showed stacks are usable.
// - Recursion is bounded by counting function entries plus the engine's own
//   stack limit (RangeError); there is no depth counter (would need
//   try/finally in every function and breaks with suspended async frames).
// - Parsing is acorn `sourceType: 'script'` (FR-4.9) with a second strict-mode
//   validation parse, because the script runs as strict code.

import * as acorn from 'acorn';
import MagicString from 'magic-string';

export const GUARD_FN = '__pwChk';
export const AWAIT_HOOK_FN = '__pwAwait';
export const RESERVED_PREFIX = '__pw';
export const DEFAULT_MAX_CODE_BYTES = 64 * 1024;
export const WRAPPER_PREFIX = '"use strict"; return (async () => {';
export const SCRIPT_SOURCE_URL = 'pwscript';
export const WRAPPER_SUFFIX = '\n})()\n//# sourceURL=' + SCRIPT_SOURCE_URL;
/** Lines V8's `new Function(params, body)` header adds before the body (S22). */
export const FUNCTION_WRAPPER_LINE_OFFSET = 2;

const EV = 'ev' + 'al';
const IMP = 'imp' + 'ort';
const HTML_OPEN = '<' + '!--';
const HTML_CLOSE = '--' + '>';

export const DENIED_IDENTIFIERS = Object.freeze([
  EV, 'Function', 'globalThis', 'Compartment', 'lockdown', 'harden', 'fetch',
  'XMLHttpRequest', 'WebSocket', 'importScripts', 'Worker', 'setTimeout', 'setInterval',
  'setImmediate', 'queueMicrotask', 'Reflect', 'Proxy', 'WebAssembly', 'self', 'window', 'document',
]);
const DENIED_IDENTIFIER_SET = new Set(DENIED_IDENTIFIERS);

export const DENIED_PROPERTIES = Object.freeze([
  'constructor', '__proto__', 'prototype', '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__',
]);
const DENIED_PROPERTY_SET = new Set(DENIED_PROPERTIES);
// Bare string literals with these values are rejected anywhere
// (e.g. Object.getOwnPropertyDescriptor(fn, 'constructor')).
const DENIED_STRING_VALUES = new Set(['constructor', '__proto__']);

export const RULES = Object.freeze({
  'no-import': {
    message: (d) => '`' + d + '` is not allowed in scripts',
    hint: 'Scripts cannot load modules. Everything you need is already in scope: penpot, api, utils, console.',
  },
  'no-with': {
    message: () => '`with` statements are not allowed',
    hint: 'Use a local variable instead of `with`.',
  },
  'no-debugger': {
    message: () => '`debugger` statements are not allowed',
    hint: 'Remove the `debugger` statement; use console.log to inspect values.',
  },
  'no-forbidden-identifier': {
    message: (d) => 'identifier `' + d + '` is not available in scripts',
    hint: 'Only penpot, api, utils, console and standard built-ins (Math, JSON, Array, ...) are available. Use `await utils.sleep(ms)` instead of timers; there is no network access.',
  },
  'no-constructor-access': {
    message: (d) => 'access to `' + d + '` is not allowed',
    hint: 'Do not touch constructor, prototype or __proto__; create plain objects and arrays instead.',
  },
  'no-top-level-this': {
    message: () => '`this` is not allowed outside a function or class',
    hint: 'Refer to penpot, api or your own variables directly.',
  },
  'no-top-level-arguments': {
    message: () => '`arguments` is not allowed outside a function',
    hint: 'Use named parameters or rest parameters inside functions.',
  },
  'no-reserved-prefix': {
    message: (d) => 'identifier `' + d + '` uses the reserved prefix ' + RESERVED_PREFIX,
    hint: 'Rename the identifier; names starting with ' + RESERVED_PREFIX + ' are reserved for the runtime.',
  },
  'ses-forbidden-token': {
    message: (d) => 'the text `' + d + '` cannot be evaluated in the Penpot plugin realm',
    hint: 'Rename the property or use bracket access with a concatenated name.',
  },
  'code-too-large': {
    message: (d) => 'script is ' + d.bytes + ' bytes, the limit is ' + d.limit,
    hint: 'Split the work into several smaller scripts.',
  },
});

export class PrepareScriptError extends Error {
  constructor({ type, message, line, column, rule, hint, violations }) {
    super(message);
    this.name = type;
    this.type = type;
    this.line = line;
    this.column = column;
    if (rule) this.rule = rule;
    if (hint) this.hint = hint;
    if (violations) this.violations = violations;
  }
}

// ---------------------------------------------------------------------------
// SES token scan (used as the final safety net on the produced source)

const SES_PATTERNS = [
  { token: EV + '(', re: new RegExp('\\b' + EV + '\\s*\\(', 'g') },
  { token: IMP + '(', re: new RegExp('\\b' + IMP + '\\s*(?:\\(|/[/*])', 'g') },
  { token: HTML_OPEN, re: new RegExp(HTML_OPEN, 'g') },
  { token: HTML_CLOSE, re: new RegExp(HTML_CLOSE, 'g') },
];

export function findSesForbiddenTokens(text) {
  const found = [];
  for (const { token, re } of SES_PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text)) !== null) found.push({ token, index: m.index });
  }
  return found.sort((a, b) => a.index - b.index);
}

// ---------------------------------------------------------------------------
// helpers

const utf8Length = (s) => {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s).length;
  return unescape(encodeURIComponent(s)).length;
};

const LINE_TERMINATOR = /[\n\r\u2028\u2029]/;

function lineStartsOf(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\r' && text[i + 1] === '\n') {
      starts.push(i + 2);
      i += 1;
    } else if (LINE_TERMINATOR.test(ch)) {
      starts.push(i + 1);
    }
  }
  return starts;
}

function positionOf(lineStarts, index) {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (lineStarts[mid] <= index) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, column: index - lineStarts[lo] + 1 };
}

const PARSE_OPTIONS = {
  ecmaVersion: 'latest',
  sourceType: 'script',
  allowAwaitOutsideFunction: true,
  allowReturnOutsideFunction: true,
  allowHashBang: false,
  locations: true,
};

const STRICT_PREFIX = '"use strict";';

function syntaxErrorFrom(err, { columnShiftOnLine1 = 0 } = {}) {
  const loc = err.loc || { line: 1, column: 0 };
  const column = loc.line === 1 ? loc.column - columnShiftOnLine1 : loc.column;
  const message = String(err.message || 'Syntax error').replace(/\s*\(\d+:\d+\)$/, '');
  return { line: loc.line, column: Math.max(0, column) + 1, message };
}

function parse(code) {
  const tokens = [];
  const comments = [];
  let ast;
  try {
    ast = acorn.parse(code, { ...PARSE_OPTIONS, onToken: tokens, onComment: comments });
  } catch (err) {
    const pos = syntaxErrorFrom(err);
    if (/'import' and 'export'|import\.meta/.test(pos.message)) {
      const rule = 'no-import';
      throw new PrepareScriptError({
        type: 'ScriptRejected', rule, line: pos.line, column: pos.column,
        message: RULES[rule].message(/import\.meta/.test(pos.message) ? IMP + '.meta' : IMP + '/export'),
        hint: RULES[rule].hint,
      });
    }
    throw new PrepareScriptError({ type: 'SyntaxError', ...pos });
  }
  return { ast, tokens, comments };
}

// The evaluator runs the script as strict code. Validate strictness separately
// so strict-only errors (octal literals, duplicate params, delete x, ...) get a
// position. `with` is reported by the reject pass instead, so skip that case.
function strictCheck(code, ast) {
  let hasWith = false;
  visit(ast, (node) => {
    if (node.type === 'WithStatement') hasWith = true;
  });
  if (hasWith) return;
  try {
    acorn.parse(STRICT_PREFIX + code, PARSE_OPTIONS);
  } catch (err) {
    throw new PrepareScriptError({ type: 'SyntaxError', ...syntaxErrorFrom(err, { columnShiftOnLine1: STRICT_PREFIX.length }) });
  }
}

// Generic pre-order visitor over every evaluated node. Skips non-evaluated
// identifier positions (non-computed member properties and keys, labels,
// meta-property parts) so `shape.document` or `{ window: 1 }` stay allowed.
const SKIP_IF_NOT_COMPUTED = {
  MemberExpression: 'property',
  Property: 'key',
  MethodDefinition: 'key',
  PropertyDefinition: 'key',
};
const META_KEYS = new Set(['type', 'start', 'end', 'loc', 'range', 'raw', 'regex', 'bigint']);

function visit(root, enter) {
  const ancestors = [];
  const walk = (node) => {
    enter(node, ancestors);
    ancestors.push(node);
    const skip = SKIP_IF_NOT_COMPUTED[node.type];
    for (const key of Object.keys(node)) {
      if (META_KEYS.has(key)) continue;
      if (skip === key && !node.computed) {
        // shorthand `{ a }`: key and value are the same node; value is walked.
        continue;
      }
      if (key === 'label') continue;
      if (node.type === 'MetaProperty') continue;
      const val = node[key];
      if (Array.isArray(val)) {
        for (const child of val) if (child && typeof child.type === 'string') walk(child);
      } else if (val && typeof val.type === 'string') {
        walk(val);
      }
    }
    ancestors.pop();
  };
  walk(root);
}

const providesThis = (n) =>
  n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression' || n.type === 'PropertyDefinition' || n.type === 'StaticBlock';

const isGuardCall = (n) =>
  !!n && n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === GUARD_FN && n.arguments.length === 0;

const isGuardStatement = (n) => !!n && n.type === 'ExpressionStatement' && isGuardCall(n.expression);

const isAwaitHookCall = (n) =>
  !!n && n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === AWAIT_HOOK_FN && n.arguments.length === 1;

function staticPropertyName(prop, computed) {
  if (!computed) return prop.type === 'Identifier' ? prop.name : null;
  if (prop.type === 'Literal' && typeof prop.value === 'string') return prop.value;
  if (prop.type === 'TemplateLiteral' && prop.expressions.length === 0) return prop.quasis[0].value.cooked;
  return null;
}

// ---------------------------------------------------------------------------
// reject pass

function collectViolations(ast, tokens, { mode, trustGuardCalls }) {
  const violations = [];
  const add = (rule, node, detail) => violations.push({ rule, start: node.start, detail });
  const instrumentMode = mode === 'instrument';
  let usesPenpot = false;
  let usesApi = false;

  visit(ast, (node, ancestors) => {
    const parent = ancestors[ancestors.length - 1];
    switch (node.type) {
      case 'ImportExpression':
        add('no-import', node, IMP + '()');
        break;
      case 'ImportDeclaration':
      case 'ExportNamedDeclaration':
      case 'ExportDefaultDeclaration':
      case 'ExportAllDeclaration':
        add('no-import', node, IMP + '/export');
        break;
      case 'MetaProperty':
        if (node.meta.name === IMP) add('no-import', node, IMP + '.meta');
        break;
      default:
    }
    if (!instrumentMode) {
      if (node.type === 'Identifier') {
        if (node.name === 'penpot') usesPenpot = true;
        if (node.name === 'api') usesApi = true;
      }
      return;
    }
    switch (node.type) {
      case 'WithStatement':
        add('no-with', node);
        break;
      case 'DebuggerStatement':
        add('no-debugger', node);
        break;
      case 'Identifier': {
        const { name } = node;
        if (name === 'penpot') usesPenpot = true;
        if (name === 'api') usesApi = true;
        if (name.startsWith(RESERVED_PREFIX)) {
          const trusted = trustGuardCalls && (
            (name === GUARD_FN && isGuardCall(parent) && parent.callee === node)
            || (name === AWAIT_HOOK_FN && isAwaitHookCall(parent) && parent.callee === node)
          );
          if (!trusted) add('no-reserved-prefix', node, name);
        } else if (DENIED_IDENTIFIER_SET.has(name)) {
          add('no-forbidden-identifier', node, name);
        } else if (name === 'arguments' && !ancestors.some((a) => a.type === 'FunctionDeclaration' || a.type === 'FunctionExpression')) {
          add('no-top-level-arguments', node);
        }
        break;
      }
      case 'ThisExpression':
        if (!ancestors.some(providesThis)) add('no-top-level-this', node);
        break;
      case 'MemberExpression': {
        const name = staticPropertyName(node.property, node.computed);
        if (name !== null && DENIED_PROPERTY_SET.has(name)) add('no-constructor-access', node.property, name);
        break;
      }
      case 'ObjectExpression':
        // `{ __proto__: x }` (non-computed key) sets the prototype.
        for (const prop of node.properties) {
          if (prop.type !== 'Property' || prop.computed) continue;
          const name = staticPropertyName(prop.key, true) ?? (prop.key.type === 'Identifier' ? prop.key.name : null);
          if (name === '__proto__') add('no-constructor-access', prop.key, name);
        }
        break;
      case 'ObjectPattern':
        for (const prop of node.properties) {
          if (prop.type !== 'Property') continue;
          const name = staticPropertyName(prop.key, prop.computed);
          if (name !== null && DENIED_PROPERTY_SET.has(name)) add('no-constructor-access', prop.key, name);
        }
        break;
      default:
    }
  });

  if (instrumentMode) {
    for (const tok of tokens) {
      if ((tok.type.label === 'string' || tok.type.label === 'template') && DENIED_STRING_VALUES.has(tok.value)) {
        violations.push({ rule: 'no-constructor-access', start: tok.start, detail: tok.value });
      }
    }
  }

  // one violation per position (shorthand nodes can be reached twice)
  const seen = new Set();
  const unique = violations.filter((v) => {
    const k = v.rule + ':' + v.start;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  unique.sort((a, b) => a.start - b.start);
  return { violations: unique, usesPenpot, usesApi };
}

// ---------------------------------------------------------------------------
// sanitise pass: SES rejects some token classes anywhere in source text

const LITERAL_TOKEN_LABELS = new Set(['string', 'template', 'invalidTemplate', 'regexp']);

// For each pattern, which character of the match to replace and with what.
// Every replacement evaluates to the same character inside strings, template
// cooked values and regular expressions (in and outside character classes).
const SANITISE_RULES = [
  { re: new RegExp('\\b' + EV + '\\s*\\(', 'g'), at: 2, text: '\\x61' }, // the "a"
  { re: new RegExp('\\b' + IMP + '\\s*(?:\\(|/[/*])', 'g'), at: 2, text: '\\x70' }, // the "p"
  { re: new RegExp(HTML_OPEN, 'g'), at: 1, text: '\\x21' }, // the "!"
  { re: new RegExp(HTML_CLOSE, 'g'), at: 2, text: '\\x3e' }, // the ">"
];

function sanitiseEdits(code, tokens, comments) {
  const edits = [];
  const masked = []; // [start, end) ranges that are not code

  for (const c of comments) {
    masked.push([c.start, c.end]);
    let blank = '';
    for (let i = c.start; i < c.end; i += 1) blank += LINE_TERMINATOR.test(code[i]) ? code[i] : ' ';
    edits.push({ start: c.start, end: c.end, text: blank, kind: 'overwrite' });
  }

  for (const tok of tokens) {
    if (!LITERAL_TOKEN_LABELS.has(tok.type.label)) continue;
    masked.push([tok.start, tok.end]);
    const raw = code.slice(tok.start, tok.end);
    const isRegex = tok.type.label === 'regexp';
    const byPos = new Map();
    for (const rule of SANITISE_RULES) {
      rule.re.lastIndex = 0;
      let m;
      while ((m = rule.re.exec(raw)) !== null) {
        let at = m.index + rule.at;
        let text = rule.text;
        // regex negative lookbehind (`(?<` + `!` + `--`): the "!" is syntax there, escape a "-" instead
        if (isRegex && rule.text === '\\x21' && raw.slice(m.index - 2, m.index) === '(?') {
          at = m.index + 3;
          text = '\\x2d';
        }
        byPos.set(at, text);
      }
    }
    for (const [at, text] of byPos) {
      edits.push({ start: tok.start + at, end: tok.start + at + 1, text, kind: 'overwrite' });
    }
  }

  // Code form: `a` + HTML_CLOSE + `b` (postfix decrement then greater-than)
  // becomes `a-- >b`. The open form cannot occur in code (it starts a comment).
  masked.sort((a, b) => a[0] - b[0]);
  const isMasked = (i) => masked.some(([s, e]) => i >= s && i < e);
  let idx = code.indexOf(HTML_CLOSE);
  while (idx !== -1) {
    if (!isMasked(idx)) edits.push({ start: idx + 2, end: idx + 2, text: ' ', kind: 'insert', order: 0, depth: 0 });
    idx = code.indexOf(HTML_CLOSE, idx + 1);
  }
  return edits;
}

// ---------------------------------------------------------------------------
// instrument pass

function instrumentEdits(ast, { awaitHook }) {
  const edits = [];
  const CHK = GUARD_FN + '();';
  // order: closings (0) before openings (1) at the same position; openings
  // outer-first (depth asc), closings inner-first (depth desc).
  const open = (pos, text, depth) => edits.push({ start: pos, end: pos, text, kind: 'insert', order: 1, depth });
  const close = (pos, text, depth) => edits.push({ start: pos, end: pos, text, kind: 'insert', order: 0, depth: -depth });

  const blockStart = (block, depth, prefix = CHK) => {
    if (isGuardStatement(block.body[0])) return;
    open(block.start + 1, prefix, depth);
  };

  visit(ast, (node, ancestors) => {
    const depth = ancestors.length;
    switch (node.type) {
      case 'WhileStatement':
      case 'DoWhileStatement':
      case 'ForStatement':
      case 'ForInStatement':
      case 'ForOfStatement': {
        const { body } = node;
        if (body.type === 'BlockStatement') blockStart(body, depth);
        else {
          open(body.start, '{' + CHK, depth);
          close(body.end, '}', depth);
        }
        break;
      }
      case 'FunctionDeclaration':
      case 'FunctionExpression':
      case 'ArrowFunctionExpression': {
        const { body } = node;
        if (body.type === 'BlockStatement') blockStart(body, depth);
        else if (!(body.type === 'SequenceExpression' && isGuardCall(body.expressions[0]))) {
          open(body.start, '(' + GUARD_FN + '(),', depth);
          close(body.end, ')', depth);
        }
        break;
      }
      case 'AwaitExpression': {
        if (!awaitHook) break;
        const parent = ancestors[ancestors.length - 1];
        if (isAwaitHookCall(node.argument)) break; // already hooked (outer)
        if (isAwaitHookCall(parent)) break; // already hooked (inner)
        open(node.start, 'await ' + AWAIT_HOOK_FN + '(', depth);
        close(node.end, ')', depth);
        break;
      }
      default:
    }
  });
  return edits;
}

function applyEdits(code, edits) {
  const ms = new MagicString(code);
  for (const e of edits) if (e.kind === 'overwrite') ms.overwrite(e.start, e.end, e.text);
  const inserts = edits
    .filter((e) => e.kind === 'insert')
    .sort((a, b) => a.start - b.start || a.order - b.order || a.depth - b.depth);
  for (const e of inserts) ms.appendLeft(e.start, e.text);
  const ordered = [
    ...inserts,
    ...edits.filter((e) => e.kind === 'overwrite'),
  ].sort((a, b) => a.start - b.start || (a.kind === 'insert' ? 0 : 1) - (b.kind === 'insert' ? 0 : 1));
  return { text: ms.toString(), edits: ordered.map(({ start, end, text }) => ({ start, end, text })) };
}

function throwViolation(code, v, all) {
  const { line, column } = positionOf(lineStartsOf(code), v.start);
  const rule = RULES[v.rule];
  const starts = lineStartsOf(code);
  throw new PrepareScriptError({
    type: 'ScriptRejected',
    rule: v.rule,
    message: rule.message(v.detail),
    hint: rule.hint,
    line,
    column,
    violations: all
      ? all.map((x) => ({ rule: x.rule, message: RULES[x.rule].message(x.detail), ...positionOf(starts, x.start) }))
      : undefined,
  });
}

// ---------------------------------------------------------------------------
// public API

/**
 * @param {string} code
 * @param {{ mode?: 'instrument' | 'lint', maxCodeBytes?: number, awaitHook?: boolean, trustGuardCalls?: boolean }} [options]
 */
export function prepareScript(code, options = {}) {
  const {
    mode = 'instrument',
    maxCodeBytes = DEFAULT_MAX_CODE_BYTES,
    awaitHook = false,
    trustGuardCalls = false,
  } = options;
  if (typeof code !== 'string') {
    throw new PrepareScriptError({ type: 'SyntaxError', message: 'script code must be a string', line: 1, column: 1 });
  }
  if (mode !== 'instrument' && mode !== 'lint') throw new TypeError('prepareScript: unknown mode ' + mode);

  const bytes = utf8Length(code);
  if (bytes > maxCodeBytes) {
    throw new PrepareScriptError({
      type: 'ScriptRejected', rule: 'code-too-large', line: 1, column: 1,
      message: RULES['code-too-large'].message({ bytes, limit: maxCodeBytes }),
      hint: RULES['code-too-large'].hint,
    });
  }

  const { ast, tokens, comments } = parse(code);
  const { violations, usesPenpot, usesApi } = collectViolations(ast, tokens, { mode, trustGuardCalls });
  if (violations.length) throwViolation(code, violations[0], violations);
  strictCheck(code, ast);

  const guardParams = mode === 'instrument' ? (awaitHook ? [GUARD_FN, AWAIT_HOOK_FN] : [GUARD_FN]) : [];
  const base = {
    mode, lineOffset: FUNCTION_WRAPPER_LINE_OFFSET, usesPenpot, usesApi, guardParams,
    originalLineStarts: lineStartsOf(code),
  };

  if (mode === 'lint') return { ...base, source: code, edits: [] };

  const edits = [...sanitiseEdits(code, tokens, comments), ...instrumentEdits(ast, { awaitHook })];
  const { text, edits: applied } = applyEdits(code, edits);

  const leftovers = findSesForbiddenTokens(text);
  if (leftovers.length) {
    // Only reachable for code-form tokens we do not rewrite (a member call such as x.eval or x.import).
    const origIndex = mapOffsetBack(applied, leftovers[0].index);
    throwViolation(code, { rule: 'ses-forbidden-token', start: origIndex, detail: leftovers[0].token });
  }
  return { ...base, source: text, edits: applied };
}

/** One-line `new Function` body for an instrumented source (S22: +2 lines in V8). */
export function wrapForFunction(source) {
  return WRAPPER_PREFIX + source + WRAPPER_SUFFIX;
}

// Maps an offset in the transformed text back to the original text.
function mapOffsetBack(edits, offset) {
  let delta = 0;
  for (const e of edits) {
    const tStart = e.start + delta;
    if (offset < tStart) break;
    const tEnd = tStart + e.text.length;
    if (offset < tEnd) return e.start;
    delta += e.text.length - (e.end - e.start);
  }
  return offset - delta;
}

/**
 * Map a runtime stack position (1-based line and column, as V8 prints them
 * for the `wrapForFunction` body evaluated by `new Function`) back to the
 * model's code. Returns null when the position is outside the script.
 */
export function mapRuntimePosition(prepared, { line, column }, { lineOffset = prepared.lineOffset } = {}) {
  const modelLine = line - lineOffset;
  if (!Number.isFinite(modelLine) || modelLine < 1) return null;
  const transformedStarts = lineStartsOf(prepared.source);
  if (modelLine > transformedStarts.length) return null;
  let col0 = (Number.isFinite(column) ? column : 1) - 1;
  if (modelLine === 1) col0 -= WRAPPER_PREFIX.length;
  if (col0 < 0) col0 = 0;
  const tOffset = transformedStarts[modelLine - 1] + col0;
  const original = mapOffsetBack(prepared.edits || [], tOffset);
  return positionOf(prepared.originalLineStarts || lineStartsOf(prepared.source), original);
}

// Prefer the frame tagged with the script's sourceURL: inside Penpot the plugin
// bundle itself is evaluated as anonymous code, so the first anonymous frame of an
// error thrown by the facade belongs to the bundle, not to the model's script.
const STACK_POSITION_RE = /<anonymous>:(\d+):(\d+)/;
const STACK_SCRIPT_RE = new RegExp(SCRIPT_SOURCE_URL + ':(\\d+):(\\d+)');

/**
 * First `<anonymous>:line:column` frame of a V8 stack (the `new Function`
 * body), or null. Frames of named files (guard.js, plugin.js) are skipped.
 */
export function positionFromStack(stack) {
  if (typeof stack !== 'string') return null;
  const m = STACK_SCRIPT_RE.exec(stack) || STACK_POSITION_RE.exec(stack);
  return m ? { line: Number(m[1]), column: Number(m[2]) } : null;
}

/**
 * Model-code position of a runtime error thrown by a script evaluated with
 * `new Function(...params, wrapForFunction(prepared.source))`, or null when the
 * stack has no frame inside the script (for example errors thrown by native
 * code called from a non-script frame).
 */
export function mapRuntimeError(prepared, error, options) {
  const pos = positionFromStack(error && error.stack);
  return pos ? mapRuntimePosition(prepared, pos, options) : null;
}
