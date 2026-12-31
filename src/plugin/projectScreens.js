/**
 * SRS-23 step 4, package B (plan 3.2 B1): payload.part pages,screens of READ_PROJECT_ASSETS, the pages
 * of the open file and the layers on them. Read only. Every reply carries readHead() of
 * projectAssets.js: `file` and `writing`. Plugin realm (SES): no global timers, pause() between slices.
 */
import { readHead } from './projectAssets';
import { pause } from './lintPause';

export const SLICE_MS = 8;
export const MAX_NODES = 4000;
/** Layers in one reply, also inside one top-level layer: the cap of a whole file (plan 3.2 Q-8). */
export const MAX_LAYERS = 20000;
export const MAX_TEXT = 5000;

const CONTAINERS = new Set(['board', 'group', 'boolean']);
const ok = (payload) => ({ success: true, message: 'Project screens read', payload });

/** The top-level layers of a page. Throws when Penpot does not give them: never an empty page instead. */
function topOf(page) {
  const children = page?.root?.children;
  if (!Array.isArray(children)) throw new Error('the page is not available');
  return children;
}

function pageList(pp) {
  const pages = pp?.currentFile?.pages;
  if (!Array.isArray(pages)) throw new Error('Penpot returned no list of pages');
  return pages;
}

function listPages(pp) {
  return pageList(pp).map((page) => {
    const entry = { id: String(page.id), name: String(page.name ?? '') };
    try {
      entry.top = topOf(page).length;
    } catch {
      entry.error = 'the page could not be read';
    }
    return entry;
  });
}

/**
 * One layer and what it holds. A layer removed meanwhile gives no name or type: it is left out, and the
 * read is then "in part".
 */
function nodeOf(shape, depth, out) {
  const { name, type } = shape;
  if (typeof name !== 'string' || typeof type !== 'string') throw new Error('the layer is not available');
  const node = { name, type, depth };
  if (type === 'text') {
    const text = shape.characters;
    if (typeof text !== 'string') out.lost = true;
    else if (text.length > MAX_TEXT) {
      node.text = text.slice(0, MAX_TEXT);
      node.cut = text.length;
    } else node.text = text;
  }
  const children = shape.children;
  if (CONTAINERS.has(type) && !Array.isArray(children)) out.lost = true;
  return { node, children: Array.isArray(children) ? children : [] };
}

/**
 * Walks the top-level layers of a page from index `from`, parents before children, and stops after the
 * one that passes `maxNodes`. `limit` cuts inside a layer too (`capped`).
 */
async function readPage(pp, page, { from = 0, maxNodes = MAX_NODES, limit = MAX_LAYERS }, now) {
  const top = topOf(page);
  const started = now();
  let sliceStart = started;
  let maxSliceMs = 0;
  let workMs = 0;
  let count = 0;
  const out = { items: [], lost: false, capped: false };
  const endSlice = () => {
    const ms = now() - sliceStart;
    workMs += ms;
    maxSliceMs = Math.max(maxSliceMs, ms);
  };
  let index = from;
  while (index < top.length && count < maxNodes && !out.capped) {
    const item = { id: '', name: '', type: '', board: false, nodes: [] };
    const stack = [{ shape: top[index], depth: 0 }];
    index += 1;
    while (stack.length) {
      if (count >= limit) {
        out.capped = true;
        break;
      }
      if (now() - sliceStart >= SLICE_MS) {
        endSlice();
        await pause();
        sliceStart = now();
      }
      const { shape, depth } = stack.pop();
      try {
        const { node, children } = nodeOf(shape, depth, out);
        if (depth === 0) {
          const id = shape.id;
          if (!id) throw new Error('the layer is not available');
          Object.assign(item, { id: String(id), name: node.name, type: node.type, board: node.type === 'board' });
        }
        item.nodes.push(node);
        count += 1;
        for (let i = children.length - 1; i >= 0; i -= 1) stack.push({ shape: children[i], depth: depth + 1 });
      } catch {
        out.lost = true;
      }
    }
    if (item.id) out.items.push(item);
  }
  endSlice();
  return { ...out, next: index < top.length && !out.capped ? index : null, top: top.length, maxSliceMs, workMs };
}

export async function handleScreensRead(payload, pp = globalThis.penpot, now = Date.now) {
  // Read before the content, so a change made meanwhile shows as a newer number (FR-2.9).
  const head = readHead(pp);
  if (payload?.part === 'pages') return ok({ ...head, pages: listPages(pp) });
  const page = pageList(pp).find((p) => p.id === payload?.pageId);
  // Deleted since the list of pages was read.
  if (!page) return ok({ ...head, gone: true });
  let read;
  try {
    read = await readPage(pp, page, payload, now);
  } catch {
    return ok({ ...head, error: 'the page could not be read' });
  }
  // A write that began between two slices is running still, or has been announced to the panel.
  return ok({ ...head, writing: head.writing || readHead(pp).writing, ...read });
}
