// Prototype: static pre-scan + loop/function budget instrumentation for SRS-3 Option B.
// SPIKE (SRS-3) throwaway copy of the scratch prototype. Must not contain the e-v-a-l-paren token.
// Insertion-only rewriting (no newlines inserted) so line numbers in the model's code are preserved.
import * as acorn from 'acorn';

const DENY_IDENTIFIERS = new Set([
  'eval', 'Function', 'globalThis', 'Compartment', 'lockdown', 'harden', 'fetch',
  'XMLHttpRequest', 'WebSocket', 'importScripts', 'Worker', 'setTimeout', 'setInterval',
  'queueMicrotask', 'Reflect', 'Proxy', 'WebAssembly', 'self', 'window', 'document',
]);
const DENY_PROPS = new Set(['constructor', '__proto__', '__defineGetter__', '__defineSetter__', '__lookupGetter__', 'prototype']);
export const CHK = '__pwChk';

export class ScriptRejected extends Error {
  constructor(msg, loc) {
    super(msg);
    this.name = 'ScriptRejected';
    this.loc = loc;
  }
}

export function instrument(code, { deny = true } = {}) {
  let ast;
  try {
    ast = acorn.parse(code, {
      ecmaVersion: 'latest',
      sourceType: 'script',
      allowAwaitOutsideFunction: true,
      allowReturnOutsideFunction: true,
      locations: true,
    });
  } catch (e) {
    throw new ScriptRejected(`SyntaxError: ${e.message}`, e.loc);
  }
  const inserts = []; // [pos, text]
  const violations = [];
  const v = (node, msg) => violations.push({ msg, line: node.loc.start.line, column: node.loc.start.column });

  const loopBody = (body) => {
    if (body.type === 'BlockStatement') inserts.push([body.start + 1, `${CHK}();`]);
    else {
      inserts.push([body.start, `{${CHK}();`]);
      inserts.push([body.end, `}`]);
    }
  };
  const fnBody = (fn) => {
    if (fn.body.type === 'BlockStatement') inserts.push([fn.body.start + 1, `${CHK}();`]);
    else {
      inserts.push([fn.body.start, `(${CHK}(),`]);
      inserts.push([fn.body.end, `)`]);
    }
  };

  const SKIP_KEYS = { MemberExpression: 'property', Property: 'key', MethodDefinition: 'key', PropertyDefinition: 'key' };
  const visit = (node, cb) => {
    if (!node || typeof node.type !== 'string') return;
    cb(node);
    for (const k of Object.keys(node)) {
      if (k === 'loc' || k === 'start' || k === 'end') continue;
      if (SKIP_KEYS[node.type] === k && !node.computed) continue;
      if (k === 'label' && /Statement$/.test(node.type)) continue;
      const val = node[k];
      if (Array.isArray(val)) val.forEach((c) => visit(c, cb));
      else if (val && typeof val === 'object') visit(val, cb);
    }
  };
  visit(ast, (node) => {
    switch (node.type) {
      case 'ForStatement':
      case 'WhileStatement':
      case 'DoWhileStatement':
      case 'ForInStatement':
      case 'ForOfStatement':
        loopBody(node.body);
        break;
      case 'FunctionDeclaration':
      case 'FunctionExpression':
      case 'ArrowFunctionExpression':
        fnBody(node);
        break;
      case 'ImportExpression':
        v(node, 'dynamic import is not allowed');
        break;
      case 'MetaProperty':
        v(node, `${node.meta.name}.${node.property.name} is not allowed`);
        break;
      case 'WithStatement':
        v(node, 'with is not allowed');
        break;
      case 'Identifier':
        if (node.name.startsWith('__pw')) v(node, `identifier ${node.name} is reserved`);
        else if (deny && DENY_IDENTIFIERS.has(node.name)) v(node, `identifier ${node.name} is not available in scripts`);
        break;
      case 'MemberExpression': {
        const p = node.property;
        const name = !node.computed ? p.name : p.type === 'Literal' ? String(p.value) : null;
        if (deny && name && DENY_PROPS.has(name)) v(node, `property .${name} is not allowed`);
        break;
      }
      default:
    }
  });
  if (violations.length) {
    const e = new ScriptRejected(violations.map((x) => `${x.line}:${x.column} ${x.msg}`).join('; '), violations[0]);
    e.violations = violations;
    throw e;
  }
  inserts.sort((a, b) => b[0] - a[0]);
  let out = code;
  for (const [pos, text] of inserts) out = out.slice(0, pos) + text + out.slice(pos);
  return { code: out, loopsAndFns: inserts.length };
}

// Budget checker factory (would live in plugin.js). Sticky: once tripped, always throws.
export function makeBudget({ maxIter = 1_000_000, deadlineMs = 10_000, now = Date.now } = {}) {
  const state = { count: 0, deadline: now() + deadlineMs, tripped: null };
  const chk = () => {
    if (state.tripped) throw state.tripped;
    state.count++;
    if (state.count > maxIter) {
      state.tripped = new Error(`PW_BUDGET_EXCEEDED: more than ${maxIter} loop iterations/function calls`);
    } else if ((state.count & 1023) === 0 && now() > state.deadline) {
      state.tripped = new Error(`PW_TIMEOUT: script exceeded ${deadlineMs} ms`);
    }
    if (state.tripped) {
      state.tripped.code = state.tripped.message.split(':')[0];
      throw state.tripped;
    }
  };
  const end = (reason = 'PW_RUN_ENDED: script run already finished') => {
    if (!state.tripped) {
      state.tripped = new Error(reason);
      state.tripped.code = 'PW_RUN_ENDED';
    }
  };
  return { chk, state, end };
}
