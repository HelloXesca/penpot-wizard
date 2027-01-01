// In-realm tool facade (SRS-3 FR-2.1..2.3, FR-4.4, C-6): turns the tool registry into
// `{ [fnName]: async (args) => payload }` for scripts. Only JSON values cross to the script.
// The pure parts (argument validation, ApiError, JSON clone, created-id rules) live in
// src/codeMode/facadeCore.js, shared with the QuickJS engine (WP-2.1).
import { buildFunctionNames } from '@/codeMode/naming';
import { ApiError, parseToolArgs, invokeTool, collectCreatedIds } from '@/codeMode/facadeCore';

export { ApiError };

/**
 * @param {{ tools: Array, ledger: { add(id): void, beginOp?({ creates }): (ok: boolean) => void, countOp(ok: boolean): void },
 *           guard: { checkNow(): void }, penpot?: { flags?: object }, dropEmpty?: boolean }} deps
 */
export function createApiFacade({ tools, ledger, guard, penpot, dropEmpty = false }) {
  const names = buildFunctionNames(tools.map((t) => t.id));
  const facade = {};

  for (const tool of tools) {
    const fn = names.get(tool.id);

    facade[fn] = async (args) => {
      guard.checkNow();
      // The op is RESERVED here, synchronously at call time (an async function runs up to
      // its first await when called), so un-awaited calls count against maxOps at once.
      const done = typeof ledger.beginOp === 'function'
        ? ledger.beginOp({ creates: !!tool.createsShapes })
        : (ok) => ledger.countOp(ok);

      let ok = false;
      let flags;
      let hasFlag = false;
      let previous;
      try {
        flags = penpot && penpot.flags;
        hasFlag = !!flags && 'naturalChildOrdering' in flags;
        previous = hasFlag ? flags.naturalChildOrdering : undefined;
        const data = parseToolArgs(tool, fn, args, { dropEmpty });

        if (hasFlag) flags.naturalChildOrdering = false;

        const payload = await invokeTool(tool, fn, data);
        for (const id of collectCreatedIds(tool, payload)) ledger.add(id);
        ok = true;
        return payload;
      } finally {
        if (hasFlag) flags.naturalChildOrdering = previous;
        done(ok);
        if (ok) guard.checkNow();
      }
    };
  }

  return facade;
}
