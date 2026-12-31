/**
 * SRS-23 FR-1.9, package B (plan 3.2 B2): the screens of the open file, page by page.
 *
 * A read takes several messages, so the file may change between them. When the revision number, the
 * list of pages or the layers of a page differ, or a write is running, the result says `writing`, and
 * the index keeps the screens out of date. A change the user makes is seen here only once Penpot has
 * saved it (FR-2.3); the save then marks the screens again.
 *
 * @typedef {{ name: string, type: string, depth: number, text?: string, cut?: number }} Node
 * @typedef {{ id: string, name: string, boards: { id: string, name: string, nodes: Node[] }[], loose: Node[] }} Page
 */
export const BUILT = true;

/** Layers read per file (plan 3.2 Q-8): what is over it is said, as "read in part only". */
export const MAX_LAYERS = 20000;
export const PAGE_NODES = 4000;
/** Characters of names and texts, per reply (soft) and per file. */
export const REPLY_CHARS = 2000000;
export const MAX_CHARS = 20000000;
/** As LIMITS.screensReadMs of index.js: past it the index has given this read up. */
const READ_MS = 60000;

const listOf = (reply) => JSON.stringify(reply.pages.map((p) => [p.id, p.name, p.top ?? null, p.error ?? null]));

/**
 * @param {(payload: object) => Promise<object>} ask a read of the plugin: { part: 'pages' } or
 *   { part: 'screens', pageId, from, maxNodes, limit, maxChars, charLimit }; it gives the reply's payload or throws
 * @param {(p: { done: number, total?: number }) => void} [onProgress] pages read
 * @returns {Promise<{ id?: string, pages: Page[], revn?: number, truncated?: ['screens'], again?: true, writing?: true }>}
 */
export async function readScreens(ask, onProgress = () => {}) {
  const started = Date.now();
  const first = await ask({ part: 'pages' });
  const total = first.pages.length;
  const revn = first.file?.revn;
  let changed = false;
  // The id of another file, when one answered: the index then drops everything.
  let otherId;
  let inPart = false;
  // A page Penpot did not give: the next turn reads again.
  let again = false;
  let layers = 0;
  let chars = 0;
  // Ids of the earlier replies of the current page.
  let seen = new Set();
  const note = (reply) => {
    if (reply.file?.id !== first.file?.id) otherId = reply.file?.id;
    if (reply.writing || reply.file?.revn !== revn || reply.file?.id !== first.file?.id) changed = true;
  };
  note(first);

  const pages = [];
  for (const [done, { id, name, top, error }] of first.pages.entries()) {
    const page = { id, name, boards: [], loose: [] };
    pages.push(page);
    // Per page: a duplicated page may hold layers with the same ids.
    seen = new Set();
    onProgress({ done, total });
    if (error) {
      inPart = true;
      again = true;
      continue;
    }
    let from = 0;
    while (from !== null) {
      const limit = MAX_LAYERS - layers;
      const charLimit = MAX_CHARS - chars;
      if (limit <= 0 || charLimit <= 0) {
        if (top > from) inPart = true;
        break;
      }
      if (Date.now() - started > READ_MS) throw new Error('reading the screens took too long');
      const reply = await ask({
        part: 'screens',
        pageId: id,
        from,
        maxNodes: Math.min(PAGE_NODES, limit),
        limit,
        maxChars: Math.min(REPLY_CHARS, charLimit),
        charLimit,
      });
      note(reply);
      if (reply.gone) {
        changed = true;
        break;
      }
      if (reply.error) {
        inPart = true;
        again = true;
        break;
      }
      if (reply.top !== top) changed = true;
      if (reply.lost || reply.capped) inPart = true;
      chars += reply.chars;
      const earlier = seen;
      seen = new Set(earlier);
      for (const item of reply.items) {
        // A board that moved between two messages can come twice.
        if (earlier.has(item.id)) {
          changed = true;
          continue;
        }
        seen.add(item.id);
        layers += item.nodes.length;
        if (item.nodes.some((n) => n.cut)) inPart = true;
        if (item.board) page.boards.push({ id: item.id, name: item.name, nodes: item.nodes.slice(1) });
        else for (const node of item.nodes) page.loose.push(node);
      }
      if (reply.next !== null && !(reply.next > from)) throw new Error('the plugin did not move on');
      from = reply.next;
    }
  }
  if (total) onProgress({ done: total, total });

  const last = await ask({ part: 'pages' });
  note(last);
  if (listOf(last) !== listOf(first)) changed = true;
  return {
    id: otherId || first.file?.id,
    pages,
    ...(typeof revn === 'number' ? { revn } : {}),
    ...(inPart ? { truncated: ['screens'] } : {}),
    ...(again ? { again: true } : {}),
    ...(changed ? { writing: true } : {}),
  };
}
