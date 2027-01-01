// Model-facing API docs generated from the tool registry's Zod schemas (SRS-3 FR-2.4, FR-3.1,
// FR-3.2, FR-8.2, AC-7). Pure: no store or plugin imports, so it is safe in any module graph.
//
// PUBLIC API
//   schemaToTs(zodSchema, { maxDepth? })     -> compact TypeScript type text
//   buildApiIndex(tools, { groups?, ui? })   -> grouped index, one line per function
//     ui: the agent has the `ui` helpers (SRS-34 FR-5.5): they are a group of their own, not on api
//   describeApi(tools, { names?, group?, allIds?, ui? }) -> { text, unknown: string[] }
//   scriptableFnNames(tools)                 -> Map<toolId, fnName>
// Descriptions are the tools' own text (they already embed positionAdvice/parentAdvice).

import { z } from 'zod';
import { buildFunctionNames } from './naming.js';
import { uiTexts } from './uiHelpers.js';

const DEFAULT_MAX_DEPTH = 3;
const MAX_DESC_CHARS = 110;

const jsonSchemaOf = (schema) => {
  try {
    return z.toJSONSchema(schema, { unrepresentable: 'any', io: 'input' });
  } catch {
    return {};
  }
};

const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const q = (k) => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k));

function tsType(node, depth, maxDepth) {
  if (!node || typeof node !== 'object') return 'any';
  if (Array.isArray(node.enum)) return node.enum.map((v) => JSON.stringify(v)).join(' | ');
  if ('const' in node) return JSON.stringify(node.const);
  const variants = node.anyOf || node.oneOf;
  if (Array.isArray(variants)) {
    const parts = [...new Set(variants.map((v) => tsType(v, depth, maxDepth)))];
    return parts.join(' | ');
  }
  if (Array.isArray(node.allOf)) return node.allOf.map((v) => tsType(v, depth, maxDepth)).join(' & ');
  const type = Array.isArray(node.type) ? node.type : [node.type];
  const out = type.map((t) => {
    switch (t) {
      case 'string': return 'string';
      case 'number':
      case 'integer': return 'number';
      case 'boolean': return 'boolean';
      case 'null': return 'null';
      case 'array': return `${wrap(tsType(node.items, depth + 1, maxDepth))}[]`;
      case 'object': return objectType(node, depth, maxDepth);
      default: return 'any';
    }
  });
  return [...new Set(out)].join(' | ');
}

const wrap = (t) => (/[|&]/.test(t) ? `(${t})` : t);

function objectType(node, depth, maxDepth) {
  const props = node.properties;
  if (!props || !Object.keys(props).length) {
    return node.additionalProperties && typeof node.additionalProperties === 'object'
      ? `Record<string, ${tsType(node.additionalProperties, depth + 1, maxDepth)}>`
      : 'object';
  }
  if (depth >= maxDepth) return 'object';
  const required = new Set(node.required || []);
  const fields = Object.entries(props).map(([k, v]) => `${q(k)}${required.has(k) ? '' : '?'}: ${tsType(v, depth + 1, maxDepth)}`);
  return `{ ${fields.join('; ')} }`;
}

/** Compact TypeScript for a Zod schema (nesting beyond maxDepth becomes `object`). */
export function schemaToTs(schema, { maxDepth = DEFAULT_MAX_DEPTH } = {}) {
  const js = jsonSchemaOf(schema);
  return tsType(js, 0, maxDepth);
}

// Field-level doc lines for the top-level properties that carry a description.
function paramDocs(schema) {
  const js = jsonSchemaOf(schema);
  const out = [];
  for (const [k, v] of Object.entries(js.properties || {})) {
    if (v && typeof v.description === 'string') out.push(`@param ${k} ${oneLine(v.description)}`);
  }
  return out;
}

export function scriptableFnNames(tools) {
  return buildFunctionNames(tools.map((t) => t.id));
}

const firstSentence = (description) => {
  const lines = String(description ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  let text = lines.find((l) => !/^(IMPORTANT|REMEMBER)/i.test(l)) || lines[0] || '';
  text = oneLine(text);
  return text.length > MAX_DESC_CHARS ? `${text.slice(0, MAX_DESC_CHARS - 1)}…` : text;
};

const groupOf = (t) => t.group || 'other';

/**
 * Grouped index for the prompt and for describe-api with no arguments.
 * `names` come from the FULL tool list so they match the plugin's facade names.
 */
export function buildApiIndex(tools, { groups, allIds, ui = false } = {}) {
  const names = buildFunctionNames(allIds || tools.map((t) => t.id));
  const order = [];
  const byGroup = new Map();
  for (const t of tools) {
    const g = groupOf(t);
    if (groups && !groups.includes(g)) continue;
    if (!byGroup.has(g)) { byGroup.set(g, []); order.push(g); }
    byGroup.get(g).push(t);
  }
  return order
    .map((g) => `${g}:\n${byGroup.get(g).map((t) => `  api.${names.get(t.id)} - ${firstSentence(t.description)}`).join('\n')}`)
    .concat(ui ? [uiTexts().index] : [])
    .join('\n');
}

/** Full signatures for selected functions (by fn name or tool id) or a whole group. */
export function describeApi(tools, { names, group, allIds, ui = false } = {}) {
  const fn = buildFunctionNames(allIds || tools.map((t) => t.id));
  const byName = new Map(tools.map((t) => [fn.get(t.id), t]));
  const byId = new Map(tools.map((t) => [t.id, t]));
  let selected = [];
  const unknown = [];
  const isUi = (key) => ui && /^ui(\.\w+)?$/.test(key);
  let docs = false;
  if (Array.isArray(names) && names.length) {
    for (const n of names) {
      const key = String(n).replace(/^api\./, '');
      if (isUi(key)) {
        docs = true;
        continue;
      }
      const t = byName.get(key) || byId.get(key);
      if (t) selected.push(t);
      else unknown.push(String(n));
    }
  } else if (group && isUi(group)) {
    docs = true;
  } else if (group) {
    selected = tools.filter((t) => groupOf(t) === group);
    if (!selected.length) unknown.push(String(group));
  }
  selected = [...new Set(selected)];
  const text = selected.map((t) => {
    const doc = [oneLine(t.description), ...paramDocs(t.inputSchema)].map((l) => ` * ${l}`).join('\n');
    return `/**\n${doc}\n */\napi.${fn.get(t.id)}(args: ${schemaToTs(t.inputSchema)}): Promise<any>; // payload of the tool`;
  });
  return { text: (docs ? [uiTexts().docs, ...text] : text).join('\n\n'), unknown };
}
