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
//   jsonClone(value)                       JSON round trip; ApiError when not serialisable
//   formatIssues(zodError)                 -> [{ path: 'a.b', message }]
//   parseToolArgs(tool, fn, args)          -> validated data (undefined args = {}); ApiError with
//                                          issues when the input schema rejects them
//   invokeTool(tool, fn, data)             -> JSON clone of the tool payload; ApiError when the tool
//                                          throws or answers success: false
//   collectCreatedIds(tool, payload)       -> ids of newly created shapes (tool.createsShapes keys)

const CREATED_KEYS_DEFAULT = {};

export class ApiError extends Error {
  constructor(message, { fn, toolId, issues, payload } = {}) {
    super(message);
    this.name = 'ApiError';
    this.fn = fn;
    this.toolId = toolId;
    if (issues) this.issues = issues;
    if (payload !== undefined) this.payload = payload;
  }
}

export function jsonClone(value) {
  if (value === undefined) return undefined;
  try {
    const text = JSON.stringify(value);
    return text === undefined ? undefined : JSON.parse(text);
  } catch (err) {
    throw new ApiError(`result is not JSON-serialisable: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export function formatIssues(error) {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
}

export function parseToolArgs(tool, fn, args) {
  const parsed = tool.inputSchema.safeParse(args === undefined ? {} : args);
  if (!parsed.success) {
    const issues = formatIssues(parsed.error);
    const detail = issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message)).join('; ');
    throw new ApiError(`api.${fn}: invalid arguments (${detail})`, { fn, toolId: tool.id, issues });
  }
  return parsed.data;
}

export async function invokeTool(tool, fn, data) {
  let response;
  try {
    response = await tool.function(data);
  } catch (err) {
    throw new ApiError(`api.${fn}: ${err instanceof Error ? err.message : String(err)}`, { fn, toolId: tool.id });
  }

  if (!response || response.success === false) {
    throw new ApiError(`api.${fn}: ${(response && response.message) || 'tool failed'}`, {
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
