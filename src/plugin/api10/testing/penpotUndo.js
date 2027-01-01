// The undo stack of Penpot 2.20.2 as read from frontend/src/app/main/data/workspace/undo.cljs (tests only):
// a begin cancels the timer of the begin before, and 20 s after the last one every block that old is committed.
// A change made while a block is open joins it, whoever made it.
export const FORCE_MS = 20000;

export function penpotUndo() {
  const pending = new Map(); // block -> when it was begun
  let items = [];
  let index = -1;
  let tx = null;
  let timer = null;
  const push = (changes) => {
    if (!changes.length) return; // add-undo-entry skips an empty one, and keeps the redo list
    items = [...items.slice(0, index + 1), changes].slice(-50);
    index = items.length - 1;
  };
  const commit = () => {
    if (tx && !pending.size) {
      push(tx);
      tx = null;
    }
  };
  const history = {
    forced: 0,
    record(change) {
      if (tx) tx.push(change);
      else push([change]);
    },
    undoBlockBegin() {
      const id = Symbol('block');
      tx ??= [];
      pending.set(id, Date.now());
      clearTimeout(timer);
      timer = setTimeout(() => {
        for (const [block, at] of [...pending]) {
          if (Date.now() - at >= FORCE_MS) {
            history.forced += 1;
            pending.delete(block);
            commit();
          }
        }
      }, FORCE_MS);
      return id;
    },
    undoBlockFinish(id) {
      pending.delete(id);
      commit();
    },
    /** One Ctrl+Z: the changes of the step it takes back. */
    undo: () => (index < 0 ? [] : items[index--]),
    get steps() { return items.slice(0, index + 1); },
    get redo() { return items.slice(index + 1); },
    get open() { return pending.size; },
  };
  return history;
}
