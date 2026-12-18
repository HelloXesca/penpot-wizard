// In-realm tool facade (SRS-3 FR-2.1..2.3, FR-4.4, C-6): turns the tool registry into
// `{ [fnName]: async (args) => payload }` for scripts. Only JSON values cross to the script.
// The pure parts (argument validation, ApiError, JSON clone, created-id rules) live in
// src/codeMode/facadeCore.js, shared with the QuickJS engine (WP-2.1).
import { buildFunctionNames } from '@/codeMode/naming';
import { ApiError, parseToolArgs, invokeTool, collectCreatedIds } from '@/codeMode/facadeCore';

export { ApiError };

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
        const data = parseToolArgs(tool, fn, args);

        if (hasFlag) flags.naturalChildOrdering = false;

        const payload = await invokeTool(tool, fn, data);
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
