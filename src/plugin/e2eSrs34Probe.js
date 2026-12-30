// E2E-only (SRS-34 FR-1.1). Plugin side of the speed runs: when the first shape appears on the open
// page, and emptying a speed page. Production builds drop this whole module, so it has no imports and
// no top-level side effects. It replies with counts, a page name and whether the
// board of prompt A is there.
//
// Limit: while a script runs, the timer fires only when the script yields (every 50 ms by default, at
// most 5 s), so the time can be late by that much. Only top-level shapes are counted: a shape drawn
// inside a board that was already there is not seen.

export const SRS34_PROBE = Object.freeze({ WATCH: 'E2E_SRS34_WATCH', READ: 'E2E_SRS34_READ', CLEAR: 'E2E_SRS34_CLEAR' });
export const isSrs34Probe = (type) => typeof type === 'string' && type.startsWith('E2E_SRS34_');
// The same as SPEED_PAGE_PREFIX (src/e2e/speedPrompts.js): this module imports nothing.
export const CLEARABLE_PAGE = 'E2E-speed';
// The board prompt A asks for (speedPrompts.js): prompt C edits it.
export const BOARD_OF_A = '1 Dashboard';

let watch = null; // { page, base, startedAt, after, timer }

const shapesOf = (page) => Array.from(page.root.children ?? []);
const okReply = (payload) => ({ success: true, message: 'ok', payload });

function stop(timers) {
  if (watch && watch.timer !== null) timers.clearTimeout(watch.timer);
  if (watch) watch.timer = null;
}

function start({ everyMs = 50, maxMs = 900000 } = {}, pp, now, timers) {
  stop(timers);
  const page = pp.currentPage;
  const current = { page, base: shapesOf(page).length, startedAt: now(), after: null, timer: null };
  const tick = () => {
    current.timer = null;
    try {
      const elapsed = now() - current.startedAt;
      if (shapesOf(current.page).length > current.base) current.after = elapsed;
      else if (elapsed < maxMs) current.timer = timers.setTimeout(tick, everyMs);
    } catch {
      // the page is gone (closed file): the watch ends with no time
    }
  };
  watch = current;
  current.timer = timers.setTimeout(tick, everyMs);
  const hasBoardOfA = shapesOf(page).some((s) => s.type === 'board' && String(s.name ?? '').trim() === BOARD_OF_A);
  return okReply({ count: current.base, pageName: String(page.name ?? ''), hasBoardOfA });
}

/** `timers` are plugin.js's private ones: hardening deletes the global timers. Never throws. */
export async function handleSrs34Probe(type, payload, pp, now, timers) {
  try {
    if (type === SRS34_PROBE.WATCH) return start(payload ?? {}, pp, now, timers);
    if (type === SRS34_PROBE.READ) {
      const watching = !!watch && watch.timer !== null;
      stop(timers);
      const page = pp.currentPage;
      return okReply({ count: shapesOf(page).length, firstShapeAfterMs: watch?.after ?? null, watching, pageName: String(page.name ?? '') });
    }
    if (type === SRS34_PROBE.CLEAR) {
      const page = pp.currentPage;
      if (!String(page.name ?? '').startsWith(CLEARABLE_PAGE)) {
        return { success: false, message: `Only a page whose name starts with ${CLEARABLE_PAGE} is cleared.` };
      }
      const shapes = shapesOf(page);
      for (const shape of shapes) shape.remove();
      return okReply({ removed: shapes.length });
    }
    return { success: false, message: `Unknown probe ${type}` };
  } catch (e) {
    return { success: false, message: e instanceof Error ? e.message : String(e) };
  }
}
