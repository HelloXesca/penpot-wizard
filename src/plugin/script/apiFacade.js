// In-realm tool facade (SRS-3 FR-2.1..2.3, FR-4.4, C-6): turns the tool registry into
// `{ [fnName]: async (args) => payload }` for scripts. Only JSON values cross to the script.
import { buildFunctionNames } from '@/codeMode/naming';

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

function jsonClone(value) {
  if (value === undefined) return undefined;
  try {
    const text = JSON.stringify(value);
    return text === undefined ? undefined : JSON.parse(text);
  } catch (err) {
    throw new ApiError(`result is not JSON-serialisable: ${err instanceof Error ? err.message : String(err)}`);
  }
}

function formatIssues(error) {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
}

function collectCreatedIds(tool, payload) {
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

/**
 * @param {{ tools: Array, ledger: { add(id): void, countOp(ok: boolean): void },
 *           guard: { checkNow(): void }, penpot?: { flags?: object } }} deps
 */
export function createApiFacade({ tools, ledger, guard, penpot }) {
  const names = buildFunctionNames(tools.map((t) => t.id));
  const facade = {};

  for (const tool of tools) {
    const fn = names.get(tool.id);

    facade[fn] = async (args) => {
      guard.checkNow();

      const flags = penpot && penpot.flags;
      const hasFlag = !!flags && 'naturalChildOrdering' in flags;
      const previous = hasFlag ? flags.naturalChildOrdering : undefined;
      let ok = false;
      try {
        const parsed = tool.inputSchema.safeParse(args === undefined ? {} : args);
        if (!parsed.success) {
          const issues = formatIssues(parsed.error);
          const detail = issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message)).join('; ');
          throw new ApiError(`api.${fn}: invalid arguments (${detail})`, { fn, toolId: tool.id, issues });
        }

        if (hasFlag) flags.naturalChildOrdering = false;

        let response;
        try {
          response = await tool.function(parsed.data);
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

        const payload = jsonClone(response.payload);
        for (const id of collectCreatedIds(tool, payload)) ledger.add(id);
        ok = true;
        return payload;
      } finally {
        if (hasFlag) flags.naturalChildOrdering = previous;
        ledger.countOp(ok);
        if (ok) guard.checkNow();
      }
    };
  }

  return facade;
}
