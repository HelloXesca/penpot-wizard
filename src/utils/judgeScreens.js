// SRS-16 FR-5.1, FR-5.2, FR-5.3: which screen a judge run is about. Pure: no store, no network.
// A screen is a top-level board of the current page. Channel A (the tool) is given a shape and
// finds its screen from look-at's `inspect` answer; channel B (the review round) finds the screen
// that holds a shape the agent touched, from the page lint's tree.
import { safeName } from './selectionContext';
import { cleanLine, findingShapeIds } from './beautySuggestions';

const OTHER_PAGE = '" is on page "';
const OTHER_PAGE_END = '". Call open-page';

/**
 * From a LOOK_AT `inspect` answer for one shape (R-8). The other-page case is read from the text
 * of shapeOnCurrentPage in the plugin; judgeScreens.test.js pins it with the real function.
 * @returns {{ ok: true, screenId, screenName, pageId, pageName } | { ok: false, reason: 'other-page'|'not-found'|'not-an-id'|'not-a-screen'|'error', pageName?: string }}
 */
export function screenOfInspect(res) {
  if (!res || typeof res !== 'object') return { ok: false, reason: 'error' };
  if (res.success) {
    const shapes = res.payload?.shapes;
    const first = Array.isArray(shapes) ? shapes[0] : null;
    if (!first) return { ok: false, reason: 'error' };
    const top = (Array.isArray(first.ancestors) && first.ancestors.length ? first.ancestors[first.ancestors.length - 1] : null) ?? first;
    if (top.type !== 'board' || typeof top.id !== 'string' || top.id === '') return { ok: false, reason: 'not-a-screen' };
    return {
      ok: true, screenId: top.id, screenName: String(top.name ?? ''),
      pageId: res.payload?.page?.id ?? null, pageName: String(res.payload?.page?.name ?? ''),
    };
  }
  const message = typeof res.message === 'string' ? res.message : '';
  const at = message.lastIndexOf(OTHER_PAGE);
  if (at >= 0) {
    const from = at + OTHER_PAGE.length;
    const to = message.lastIndexOf(OTHER_PAGE_END);
    const raw = to >= from ? message.slice(from, to) : message.slice(from);
    return { ok: false, reason: 'other-page', pageName: cleanLine(safeName(raw)) };
  }
  if (/for uuid/.test(message)) return { ok: false, reason: 'not-an-id' }; // Penpot: "invalid string '<name>' for uuid"
  if (/not found\.?$/.test(message)) return { ok: false, reason: 'not-found' };
  if (message.includes('That is the page itself')) return { ok: false, reason: 'not-a-screen' };
  return { ok: false, reason: 'error' };
}

/** The top-level boards of a page lint tree, with every id below each. [] for a tree that is not a page. */
export function screensOfTree(tree) {
  if (!tree || typeof tree !== 'object' || tree.isPage !== true || !Array.isArray(tree.children)) return [];
  const out = [];
  for (const child of tree.children) {
    if (!child || typeof child !== 'object' || child.type !== 'board' || typeof child.id !== 'string') continue;
    const ids = new Set();
    const walk = (n) => {
      if (!n || typeof n !== 'object') return;
      if (typeof n.id === 'string') ids.add(n.id);
      for (const c of Array.isArray(n.children) ? n.children : []) walk(c);
    };
    walk(child);
    const area = (Number.isFinite(child.width) ? child.width : 0) * (Number.isFinite(child.height) ? child.height : 0);
    out.push({ id: child.id, name: String(child.name ?? ''), area, ids });
  }
  return out;
}

/**
 * FR-5.3: the screen channel B judges, or null. Only a screen that holds a shape the agent touched
 * or created is a candidate; `context.global` is never read. Null context fails closed.
 * Rank: more warnings first, then the larger area, then tree order.
 * @param {{ tree: object, findings: object[], context: object|null, exclude?: Set<string> }} a
 */
export function pickReviewScreen({ tree, findings, context, exclude } = {}) {
  if (!context || typeof context !== 'object') return null;
  const mine = new Set([...(context.touchedIds ?? []), ...(context.createdIds ?? [])]);
  if (!mine.size) return null;
  const skip = exclude instanceof Set ? exclude : new Set(exclude ?? []);
  const warnings = (Array.isArray(findings) ? findings : []).filter((f) => f && f.level === 'warning' && !f.stale);
  let best = null;
  for (const s of screensOfTree(tree)) {
    if (skip.has(s.id)) continue;
    let touched = false;
    for (const id of mine) if (s.ids.has(id)) { touched = true; break; }
    if (!touched) continue;
    const n = warnings.filter((f) => (f.owner?.id && s.ids.has(f.owner.id)) || findingShapeIds(f).some((id) => s.ids.has(id))).length;
    if (!best || n > best.n || (n === best.n && s.area > best.area)) best = { id: s.id, n, area: s.area };
  }
  return best ? best.id : null;
}
