// Tool id -> JS function name for the script-visible `api` facade (SRS-3 FR-2.1).
// Pure, no imports: used both in the plugin bundle and in the UI.

const RESERVED = new Set([
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do',
  'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'import', 'in',
  'instanceof', 'new', 'null', 'return', 'super', 'switch', 'this', 'throw', 'true', 'try',
  'typeof', 'var', 'void', 'while', 'with', 'yield', 'let', 'static', 'await', 'async',
  'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty',
]);

/** 'create-rectangle' -> 'createRectangle'. Non-alphanumerics act as word separators. */
export function toCamelCase(id) {
  const words = String(id).split(/[^A-Za-z0-9]+/).filter(Boolean);
  let out = words
    .map((w, i) => (i === 0 ? w.charAt(0).toLowerCase() + w.slice(1) : w.charAt(0).toUpperCase() + w.slice(1)))
    .join('');
  if (!out) out = 'tool';
  if (/^[0-9]/.test(out)) out = 'tool' + out.charAt(0).toUpperCase() + out.slice(1);
  if (RESERVED.has(out)) out += 'Tool';
  return out;
}

// FNV-1a, 32 bit, 4 hex chars: stable across runs and independent of registry order.
function shortHash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0').slice(-4);
}

/**
 * Maps every tool id to a unique JS identifier. A name that is unique stays plain
 * camelCase; ids whose camelCase collides ALL get a hash suffix of their own id, so the
 * result does not depend on registry order.
 * @param {string[]} ids
 * @returns {Map<string, string>}
 */
export function buildFunctionNames(ids) {
  const unique = [...new Set(ids)];
  const byBase = new Map();
  for (const id of unique) {
    const base = toCamelCase(id);
    if (!byBase.has(base)) byBase.set(base, []);
    byBase.get(base).push(id);
  }
  const used = new Set(byBase.keys());
  const result = new Map();
  for (const [base, group] of byBase) {
    if (group.length === 1) {
      result.set(group[0], base);
      continue;
    }
    for (const id of group) {
      let name = `${base}_${shortHash(id)}`;
      let n = 2;
      while (used.has(name)) name = `${base}_${shortHash(id)}${n++}`;
      used.add(name);
      result.set(id, name);
    }
  }
  return result;
}

export function toolFunctionName(id, allIds = [id]) {
  return buildFunctionNames(allIds.includes(id) ? allIds : [...allIds, id]).get(id);
}
