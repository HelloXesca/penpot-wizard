// SRS-3 FR-5.4: a run can open other pages (create-variant-set does). Each page it opens is listed
// as it is opened, before the run draws there. A layer that cannot be told new is the user's.
// Bundled into plugin.js (SES).
import { pp } from './common';

const watching = new Set();

export async function openPage(page) {
  await pp().openPage(page);
  for (const list of watching) list(page);
}

/** { made(known) } the ids that are new on the listed pages; stop() ends the listing. */
export function watchPages(penpot) {
  const pages = new Map(); // page id -> [page, ids before]
  const idsOf = (page) => page.findShapes().map((s) => s.id);
  const list = (page) => {
    try {
      if (!pages.has(page.id)) pages.set(page.id, [page, new Set(idsOf(page))]);
    } catch {
      // not listed: nothing on it counts as new
    }
  };
  list(penpot.currentPage);
  watching.add(list);
  return {
    made(known) {
      const out = [];
      for (const [page, before] of pages.values()) {
        try {
          for (const id of idsOf(page)) if (!before.has(id) && !known.has(id)) out.push(id);
        } catch {
          // the run deleted the page
        }
      }
      return out;
    },
    stop: () => watching.delete(list),
  };
}

function foreignIn(shape, own) {
  const queue = [shape];
  for (let i = 0; i < queue.length && i < 10000; i += 1) {
    let kids;
    try {
      if (i && !own.has(queue[i].id)) return queue[i].id;
      kids = queue[i].children;
    } catch {
      kids = null;
    }
    if (kids) for (const k of kids) queue.push(k);
  }
  return null;
}

/**
 * Rollback of one created shape, on whatever page it is. It is not deleted when it holds a layer
 * that is not in `own`: a group is ungrouped, anything else is kept. Returns true when it is gone;
 * note(text, id) says why not.
 */
export function removeOwn(penpot, own, note, ungrouped) {
  return (id) => {
    let page = penpot.currentPage;
    let shape = page.getShapeById(id);
    if (!shape) {
      for (const other of penpot.currentFile?.pages ?? []) {
        shape = other.getShapeById(id);
        if (shape) {
          page = other;
          break;
        }
      }
    }
    if (!shape) return true; // already gone
    const foreign = foreignIn(shape, own);
    if (!foreign) {
      shape.remove();
      if (!page.getShapeById(id)) return true;
      // Penpot ignores a removal on a page that is not open (SRS-10 S-2)
      if (page.id !== penpot.currentPage.id) note('rollback kept ' + id + ' (it is on page "' + page.name + '", which is not open)', id);
      return false;
    }
    const why = '(it contains ' + foreign + ', which the script did not create)';
    // ungroup works on the open page only
    if (shape.type === 'group' && page.id === penpot.currentPage.id && typeof penpot.ungroup === 'function') {
      penpot.ungroup(shape);
      if (page.getShapeById(id)) return false;
      ungrouped.push(id);
      note('rollback ungrouped ' + id + ' instead of deleting it ' + why, id);
      return true;
    }
    note('rollback kept ' + id + ' ' + why, id);
    return false;
  };
}
