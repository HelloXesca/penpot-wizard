// Composite tool runner (SRS-10 FR-4.6, FR-4.7). Quint guards G_PREFLIGHT, G_ROLLBACK, G_REPORT.
//
// runComposite({ name, preflight, run }):
//   preflight() -> string[]   every problem with the input; any problem means nothing is written
//   run(ledger) -> result     does the writes; ledger.add(...) records each created element
// When run throws, everything recorded is removed newest first where the API can remove it;
// library colours and typographies cannot be removed and are reported (FR-4.7).
import { errorText, fail } from './common';

export function createLedger() {
  const items = [];
  return {
    /** @param {{kind:string, id:string, name?:string, remove?:() => void}} item  no remove = not removable */
    add(item) {
      items.push(item);
      return item;
    },
    items: () => items.map(({ kind, id, name }) => ({ kind, id, ...(name ? { name } : {}) })),
    rollback() {
      const removed = [];
      const couldNotRemove = [];
      for (const item of [...items].reverse()) {
        const entry = { kind: item.kind, id: item.id, ...(item.name ? { name: item.name } : {}) };
        if (typeof item.remove !== 'function') {
          couldNotRemove.push({ ...entry, reason: 'The Plugin API cannot delete it' });
          continue;
        }
        try {
          item.remove();
          removed.push(entry);
        } catch (err) {
          couldNotRemove.push({ ...entry, reason: errorText(err) });
        }
      }
      return { removed, couldNotRemove };
    },
  };
}

export async function runComposite({ name, preflight, run }) {
  const problems = preflight ? preflight() ?? [] : [];
  if (problems.length) {
    return fail(`${name}: nothing was changed. Fix ${problems.length === 1 ? 'this problem' : `these ${problems.length} problems`}: ${problems.join(' ')}`, {
      problems,
    });
  }
  const ledger = createLedger();
  try {
    return await run(ledger);
  } catch (err) {
    const created = ledger.items();
    const { removed, couldNotRemove } = ledger.rollback();
    const leftovers = couldNotRemove.length
      ? ` These could not be removed; delete them in the Assets panel: ${couldNotRemove.map((c) => `${c.kind} "${c.name ?? c.id}"`).join(', ')}.`
      : '';
    return fail(`${name} failed: ${errorText(err)}. Removed ${removed.length} of ${created.length} created elements.${leftovers}`, {
      created,
      removed,
      couldNotRemove,
    });
  }
}
