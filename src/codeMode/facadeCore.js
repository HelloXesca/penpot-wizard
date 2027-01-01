// Pure parts of the `api.*` tool facade, shared by both engines (SRS-3 FR-2.1..2.3, FR-4.4, C-6):
//   - src/plugin/script/apiFacade.js   (engine B, bundled into plugin.js)
//   - src/codeMode/engines/quickjsEngine.js (engine A, UI side)
//
// Dependency-free and bundled into plugin.js (SES compartment): no SES-rejected token
// classes in this file (direct-eval call, dynamic-import call, HTML comment open/close),
// not even in comments or strings. No UI-only imports.
//
// PUBLIC API
//   ApiError                               error thrown for every failed api call
//                                          { name: 'ApiError', fn, toolId, issues?, payload? }
//                                          Every ApiError THROWN here is registered as a host error
//                                          (src/plugin/script/hostErrors.js): the engines classify api
//                                          errors by identity, never by `name` (a script can construct
//                                          an ApiError through a caught one; that copy is not registered).
//   jsonClone(value)                       JSON round trip; ApiError when not serialisable
//   formatIssues(zodError)                 -> [{ path: 'a.b', message }]
//   parseToolArgs(tool, fn, args, { dropEmpty? }) -> validated data (undefined args = {}); ApiError
//                                          with issues when the input schema rejects them. dropEmpty:
//                                          see dropEmptyFields
//   invokeTool(tool, fn, data)             -> JSON clone of the tool payload; ApiError when the tool
//                                          throws or answers success: false
//   collectCreatedIds(tool, payload)       -> ids of newly created shapes (tool.createsShapes keys)

import { registerHostError } from '@/plugin/script/hostErrors';

const CREATED_KEYS_DEFAULT = {};

export class ApiError extends Error {
  constructor(message, { fn, toolId, issues, payload } = {}) {
    super(message);
    // defined, not assigned: a frozen Error.prototype (hardenRealm) must not turn this into a TypeError
    Object.defineProperty(this, 'name', { value: 'ApiError', writable: true, enumerable: false, configurable: true });
    this.fn = fn;
    this.toolId = toolId;
    if (issues) this.issues = issues;
    if (payload !== undefined) this.payload = payload;
  }
}

/** A registered (host-originated) ApiError. Use this for every error the facade throws. */
export function apiError(message, opts = {}) {
  const err = new ApiError(message, opts);
  return registerHostError(err, { name: 'ApiError', fn: opts.fn, toolId: opts.toolId, issues: opts.issues });
}

export function jsonClone(value) {
  if (value === undefined) return undefined;
  try {
    const text = JSON.stringify(value);
    return text === undefined ? undefined : JSON.parse(text);
  } catch (err) {
    throw apiError(`result is not JSON-serialisable: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export function formatIssues(error) {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
}

// SRS-34 FR-6.1: the fills, strokes and shadows that api.getShape returns have empty fields that the
// modify tools refuse. They are left out in those items only, and only for an agent that works by
// scripts alone (`dropEmpty`). Everywhere else empty stays a wrong value: dropped from `scope`, an id
// or a whole list, it would widen what a call does.
// One rule: leaving a field out never lets an item pass that lost what it is about. An item without its
// colour stays as written, and a stroke's width and a shadow's measures are never left out: the schema
// refuses it. (A gradient and its stops need no such care: the schema requires what they are about.)
const isRecord = (v) => {
  if (v === null || typeof v !== 'object') return false;
  const proto = Object.getPrototypeOf(v);
  return proto === null || Object.getPrototypeOf(proto) === null; // an object literal of any realm
};
const isEmpty = (v) => v === null || v === undefined;
const withoutEmpty = (v, keep = []) => Object.fromEntries(Object.entries(v).filter(([key, value]) => !isEmpty(value) || keep.includes(key)));
const listOf = (v, clean) => (Array.isArray(v) ? v.map((item) => (isRecord(item) ? clean(item) : item)) : v);
const has = (v, keys) => keys.some((key) => !isEmpty(v[key]));

function cleanGradient(gradient) {
  if (!isRecord(gradient)) return gradient;
  const out = withoutEmpty(gradient);
  if (out.stops) out.stops = listOf(out.stops, (stop) => withoutEmpty(stop));
  return out;
}

/** A fill or a stroke. */
const cleanPaint = (gradientKey, paintKeys, keep) => (item) => {
  const out = withoutEmpty(item, keep);
  if (out[gradientKey]) out[gradientKey] = cleanGradient(out[gradientKey]);
  return has(out, paintKeys) ? out : item;
};

const SHADOW_MEASURES = ['offset-x', 'offset-y', 'blur', 'spread'];
const SHADOW_PAINT = ['color', 'gradient', 'image', 'libraryColorId'];

/** A shadow is about its colour, which is one level down. */
function cleanShadow(item) {
  if (!isRecord(item.color)) return item;
  const color = withoutEmpty(item.color);
  if (color.gradient) color.gradient = cleanGradient(color.gradient);
  return has(color, SHADOW_PAINT) ? { ...withoutEmpty(item, SHADOW_MEASURES), color } : item;
}

const ITEM_CLEANERS = {
  fills: cleanPaint('fillColorGradient', ['fillColor', 'fillColorGradient', 'fillImage', 'libraryColorId']),
  strokes: cleanPaint('strokeColorGradient', ['strokeColor', 'strokeColorGradient', 'libraryColorId'], ['strokeWidth']),
  shadows: cleanShadow,
};

/** `args` with clean items under `propertiesToModify`. The script's own objects are not changed. */
function dropEmptyFields(args) {
  if (!isRecord(args) || !isRecord(args.propertiesToModify)) return args;
  const props = { ...args.propertiesToModify };
  for (const [key, clean] of Object.entries(ITEM_CLEANERS)) {
    if (Array.isArray(props[key])) props[key] = listOf(props[key], clean);
  }
  return { ...args, propertiesToModify: props };
}

// SRS-10 FR-1.11: `{ typographyId: style?.id }` with nothing found must not succeed with no style
const ASSET_IDS = ['libraryColorId', 'typographyId'];
function unsetAssetId(value, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 6) return null;
  for (const key of Object.keys(value)) {
    if (ASSET_IDS.includes(key) && value[key] === undefined) return key;
    const found = unsetAssetId(value[key], depth + 1);
    if (found) return found;
  }
  return null;
}

export function parseToolArgs(tool, fn, args, { dropEmpty = false } = {}) {
  let given = args === undefined ? {} : args;
  const unset = unsetAssetId(given);
  if (unset) {
    throw apiError(`api.${fn}: invalid arguments (${unset} is given and undefined; give the id or leave the key out)`, { fn, toolId: tool.id });
  }
  if (dropEmpty) given = dropEmptyFields(given);
  const parsed = tool.inputSchema.safeParse(given);
  if (!parsed.success) {
    const issues = formatIssues(parsed.error);
    const detail = issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message)).join('; ');
    throw apiError(`api.${fn}: invalid arguments (${detail})`, { fn, toolId: tool.id, issues });
  }
  // SRS-10 FR-13.2: scripts cannot open pages
  if (tool.id === 'create-page' && parsed.data.open) {
    throw apiError(`api.${fn}: a script cannot open a page. Leave out open; to draw on the page, call the open-page tool outside the script.`, { fn, toolId: tool.id });
  }
  // SRS-38 FR-3.1: only the card says yes. The schemas leave `approved` out already; this is the second lock
  if (parsed.data?.approved === undefined) return parsed.data;
  const { approved: _, ...data } = parsed.data;
  return data;
}

/** Keeps in the run's ledger the page a call opened: the last one, and the page open before the first. */
export const notePage = (ledger) => (payload) => {
  const page = payload?.openedPage;
  if (page) ledger.noteOpened?.(page);
};

/** SRS-38 FR-1.4: a payload without the ids that only the plugin's record of a run needs. */
export function withoutMade(payload) {
  if (!payload?.madeIds && !payload?.madeInside) return payload;
  const { madeIds: _made, madeInside: _inside, ...rest } = payload;
  return rest;
}

export async function invokeTool(tool, fn, data, onPayload) {
  let response;
  try {
    response = await tool.function(data);
  } catch (err) {
    throw apiError(`api.${fn}: ${err instanceof Error ? err.message : String(err)}`, { fn, toolId: tool.id });
  }

  onPayload?.(response?.payload);
  if (!response || response.success === false) {
    throw apiError(`api.${fn}: ${(response && response.message) || 'tool failed'}`, {
      fn,
      toolId: tool.id,
      payload: jsonClone(withoutMade(response && response.payload)),
    });
  }

  return jsonClone(withoutMade(response.payload));
}

export function collectCreatedIds(tool, payload) {
  const keys = tool.createsShapes ?? CREATED_KEYS_DEFAULT[tool.id];
  if (!keys || !payload || typeof payload !== 'object') return [];
  const ids = [];
  for (const key of keys) {
    const entry = payload[key];
    const list = Array.isArray(entry) ? entry : [entry];
    for (const item of list) {
      const id = typeof item === 'string' ? item : item?.id;
      if (typeof id === 'string') ids.push(id);
    }
  }
  return ids;
}
