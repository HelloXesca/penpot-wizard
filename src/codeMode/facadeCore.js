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
//   parseToolArgs(tool, fn, args)          -> validated data (undefined args = {}); ApiError with
//                                          issues when the input schema rejects them. Empty fields
//                                          (null, undefined) are left out first, see dropEmpty
//   NULL_FIELDS                            the fields where a tool takes null: left as they are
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

// SRS-34 FR-6.1: what api.getShape returns has empty fields that the modify tools refuse. In these
// fields null is a value (no size limit, a track without a size, no rotation centre, a token value).
export const NULL_FIELDS = Object.freeze(['maxWidth', 'maxHeight', 'minWidth', 'minHeight', 'value', 'center']);

const isRecord = (v) => {
  if (v === null || typeof v !== 'object') return false;
  const proto = Object.getPrototypeOf(v);
  return proto === null || Object.getPrototypeOf(proto) === null; // an object literal of any realm
};

/** `args` without its empty fields, at any depth. The script's own objects are not changed. */
function dropEmpty(args, depth = 0) {
  if (depth > 20) return args; // a cycle: the schema decides
  if (Array.isArray(args)) return args.map((v) => dropEmpty(v, depth + 1));
  if (!isRecord(args)) return args;
  return Object.fromEntries(Object.entries(args).flatMap(([key, value]) => {
    if (NULL_FIELDS.includes(key)) return [[key, value]];
    return value === null || value === undefined ? [] : [[key, dropEmpty(value, depth + 1)]];
  }));
}

export function parseToolArgs(tool, fn, args) {
  const parsed = tool.inputSchema.safeParse(args === undefined ? {} : dropEmpty(args));
  if (!parsed.success) {
    const issues = formatIssues(parsed.error);
    const detail = issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message)).join('; ');
    throw apiError(`api.${fn}: invalid arguments (${detail})`, { fn, toolId: tool.id, issues });
  }
  return parsed.data;
}

export async function invokeTool(tool, fn, data) {
  let response;
  try {
    response = await tool.function(data);
  } catch (err) {
    throw apiError(`api.${fn}: ${err instanceof Error ? err.message : String(err)}`, { fn, toolId: tool.id });
  }

  if (!response || response.success === false) {
    throw apiError(`api.${fn}: ${(response && response.message) || 'tool failed'}`, {
      fn,
      toolId: tool.id,
      payload: jsonClone(response && response.payload),
    });
  }

  return jsonClone(response.payload);
}

export function collectCreatedIds(tool, payload) {
  const keys = tool.createsShapes ?? CREATED_KEYS_DEFAULT[tool.id];
  if (!keys || !payload || typeof payload !== 'object') return [];
  const ids = [];
  for (const key of keys) {
    const entry = payload[key];
    const list = Array.isArray(entry) ? entry : [entry];
    for (const item of list) {
      if (item && typeof item === 'object' && typeof item.id === 'string') ids.push(item.id);
    }
  }
  return ids;
}
