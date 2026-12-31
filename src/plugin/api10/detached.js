// SRS-26 FR-1.9: the instances an agent detached, kept in memory until the plugin is reloaded. The user's own detaches
// never pass here.
import { connectedLibraries, pp } from './common';

const MAX = 200;
const notes = new Map(); // shape id -> record

/** Called before the detach. An unreadable component leaves no note. */
export function noteDetach(shape) {
  try {
    const c = shape.component();
    const { id } = shape;
    const lib = c.libraryId === pp().library.local.id ? null : connectedLibraries().find((l) => l.id === c.libraryId);
    notes.delete(id);
    notes.set(id, {
      id, pageId: pp().currentPage.id, componentId: c.id, libraryId: c.libraryId,
      libraryName: lib?.name ?? null, name: c.path ? `${c.path} / ${c.name}` : c.name,
    });
    if (notes.size > MAX) notes.delete(notes.keys().next().value);
  } catch {
    // no note
  }
}

export const forgetDetach = (id) => notes.delete(id);
export const detachedOn = (pageId) => [...notes.values()].filter((n) => n.pageId === pageId);
/** The notes for a check. A layer that is an instance again, as after an undo, loses its note. */
export function openDetaches(pageId) {
  return detachedOn(pageId).filter(({ id }) => {
    const back = pp().currentPage.getShapeById(id)?.isComponentInstance?.();
    if (back) notes.delete(id);
    return !back;
  });
}

export const __resetDetached = () => notes.clear();
