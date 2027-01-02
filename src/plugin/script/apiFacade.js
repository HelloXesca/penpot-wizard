// In-realm tool facade (SRS-3 FR-2.1..2.3, FR-4.4, C-6): turns the tool registry into
// `{ [fnName]: async (args) => payload }` for scripts. Only JSON values cross to the script.
// The pure parts (argument validation, ApiError, JSON clone, created-id rules) live in
// src/codeMode/facadeCore.js, shared with the QuickJS engine (WP-2.1).
import { buildFunctionNames } from '@/codeMode/naming';
import { ApiError, parseToolArgs, invokeTool, collectCreatedIds, notePage } from '@/codeMode/facadeCore';
import { madeBy, wrappersOf } from '../api10/ownShapes';
import { addOwn, ownList } from './protected';

export { ApiError };

/**
 * @param {{ tools: Array, ledger: { add(id): void, beginOp?({ creates }): (ok: boolean) => void, countOp(ok: boolean): void },
 *           guard: { checkNow(): void }, penpot?: { flags?: object }, dropEmpty?: boolean }} deps
 */
export function createApiFacade({ tools, ledger, guard, penpot, dropEmpty = false }) {
  const names = buildFunctionNames(tools.map((t) => t.id));
  const facade = {};
  // Calls can overlap (no await, Promise.all): the script's child order is saved by the
  // first open call and restored by the last one.
  let openCalls = 0;
  let orderBefore;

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
      let counted = false;
      let mine;
      let answered;
      try {
        mine = ownList();
        flags = penpot && penpot.flags;
        const data = parseToolArgs(tool, fn, args, { dropEmpty });

        if (flags && 'naturalChildOrdering' in flags) {
          if (openCalls === 0) orderBefore = flags.naturalChildOrdering;
          openCalls += 1;
          counted = true;
          flags.naturalChildOrdering = false;
        }

        const note = notePage(ledger);
        const payload = await invokeTool(tool, fn, data, (p) => {
          answered = p;
          note?.(p);
        });
        for (const id of collectCreatedIds(tool, payload)) ledger.add(id);
        const type = tool.id.toUpperCase().replace(/-/g, '_');
        ledger.inside?.(madeBy(type, data, answered));
        for (const id of wrappersOf(type, data, answered)) {
          ledger.wrappers?.add(id);
          if (type === 'PLACE_COMPONENT') ledger.placed?.add(id);
        }
        ok = true;
        return payload;
      } finally {
        if (counted) {
          openCalls -= 1;
          if (openCalls === 0) flags.naturalChildOrdering = orderBefore;
        }
        // SRS-38 FR-1.4: also what a failed call left behind; nothing once the run is over
        addOwn(answered?.madeIds, mine);
        done(ok);
        if (ok) guard.checkNow();
      }
    };
  }

  return facade;
}
