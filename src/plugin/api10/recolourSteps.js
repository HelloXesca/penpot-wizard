// SRS-10 FR-4.4: what a large replace-color needs besides the colours. It gives way to Penpot between shapes, and it
// puts back the tokens that Penpot takes off when the fills or strokes of a shape are written.
import { pp } from './common';
import { pause } from '../lintPause';
import { waitUntil } from '../layoutWait';
import { keepUndoOpen } from '../undoKeep';

/** Well under the 2 s slice of a script. Not shorter: a hidden tab runs one timer a second. */
export const SLICE_MS = 500;
/** Tokens are waited for while more of them arrive: at most this long without one, and this long in all. */
export const TOKEN_STILL_MS = 3000;
export const TOKEN_WAIT_MS = 20000;

/**
 * `next()` before each shape: gives way when the slice is used up, and is false when the user has opened another
 * page (Penpot ignores writes to it). `end()` always.
 */
export function inSlices(page) {
  let since = Date.now();
  let block;
  let release;
  // Its own undo block, nested in the caller's: a script that stops or times out closes its block while this still
  // writes or waits for tokens, and the change has to stay one undo step. Open it before waiting for anything.
  const hold = () => {
    if (block !== undefined) return;
    const history = pp().history;
    block = history?.undoBlockBegin?.();
    if (block !== undefined) release = keepUndoOpen(history, block);
  };
  return {
    hold,
    async next() {
      if (Date.now() - since >= SLICE_MS) {
        hold();
        await pause();
        since = Date.now();
      }
      return pp().currentPage?.id === page.id;
    },
    end() {
      let finished = false;
      try {
        if (block !== undefined) pp().history.undoBlockFinish(block);
        finished = true;
      } finally {
        release?.(finished); // SRS-45 FR-3.2: the mark goes only with the block
      }
    },
  };
}

const SIDES = ['strokeWidthTop', 'strokeWidthRight', 'strokeWidthBottom', 'strokeWidthLeft'];

function activeTokens() {
  const byName = new Map();
  for (const set of Array.from(pp().library.local.tokens?.sets ?? [])) {
    if (set.active) for (const t of Array.from(set.tokens ?? [])) byName.set(t.name, t); // a later set wins
  }
  return byName;
}

/**
 * `keep(shape, before, wrote)` after a write: asks Penpot to put back each token that is gone. The colour token of a
 * written fill, stroke or shadow stays off and is counted. True when something was asked for; `settle()` then waits for it,
 * and `missing(shape)` names what did not come back.
 */
export function tokenKeeper() {
  const unlinked = new Map(); // colour token name -> number of shapes
  const asked = new Map(); // shape id -> { shape, want: [[property, token name]] }
  let byName;
  const gone = ({ shape, want }) => {
    const now = shape.tokens ?? {}; // of a deleted shape too: the caller looks whether it is still there
    return want.filter(([prop, name]) => now[prop] !== name);
  };
  return {
    keep(shape, before, wrote) {
      const want = gone({ shape, want: Object.entries(before) });
      const off = new Set();
      const back = want.filter(([prop, name]) => {
        const colour = (prop === 'fill' && wrote.fills) || (prop === 'strokeColor' && wrote.strokes)
          || (prop === 'shadow' && wrote.shadows); // its token would bring the old colour back
        if (colour) off.add(name);
        return !colour;
      });
      for (const name of off) unlinked.set(name, (unlinked.get(name) ?? 0) + 1);
      if (!back.length) return false;
      const entry = { shape, want: back, sent: false };
      asked.set(shape.id, entry);
      byName ??= activeTokens();
      // the width of all sides first: applied after a side's own token it would write over it
      const all = back.find(([p]) => p === 'strokeWidth')?.[1];
      for (const name of [...new Set(back.map(([, n]) => n))].sort((a, b) => (b === all) - (a === all))) {
        let props = back.filter(([, n]) => n === name).map(([p]) => p);
        if (props.includes('strokeWidth')) props = props.filter((p) => !SIDES.includes(p)); // the one sets all sides
        try {
          if (byName.has(name)) {
            shape.applyToken(byName.get(name), props);
            entry.sent = true;
          }
        } catch {
          // read back by the caller
        }
      }
      return true;
    },
    async settle() {
      let pending = [...asked.values()].filter((a) => a.sent);
      let moved = Date.now();
      await waitUntil(() => {
        const still = pending.filter((a) => gone(a).length);
        if (still.length < pending.length) moved = Date.now();
        pending = still;
        return !still.length || Date.now() - moved >= TOKEN_STILL_MS;
      }, TOKEN_WAIT_MS, 50);
    },
    missing(shapeId) {
      const a = asked.get(shapeId);
      return a ? gone(a).map(([prop]) => `${prop} token`) : [];
    },
    get unlinked() {
      return Object.fromEntries(unlinked);
    },
    sentences() {
      return [...unlinked].map(([name, n]) => `${n} ${n === 1 ? 'shape no longer follows' : 'shapes no longer follow'} the token ${name}.`);
    },
  };
}
