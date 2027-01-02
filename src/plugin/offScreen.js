// SRS-43: what a write of an agent left wholly outside a board that clips it. Reads only, never writes (FR-3.1).
// A "written" map is id -> the box before the write, or null for a part that is new in its parent.
import { pp } from './api10/common';
import { outerUndoOpen } from './api10/undoDepth';
import { collectIds } from './api10/touched';
import { foreignIn } from './api10/ownShapes';
import { hidden, short } from './looseParts';
import { beginCoverTurn, covered } from './coverCheck';

const NAMED = 5; // NFR-1
const JUDGED = 300; // NFR-3
const MOVED = /^(MODIFY_(SHAPE|BOARD)|CREATE_GROUP|(ROTATE|ALIGN|DISTRIBUTE)_SHAPES?)$/;
const MADE = /^((DRAW|CLONE)_SHAPE|(CREATE_SHAPE_FROM|IMPORT)_SVG|PLACE_COMPONENT)$/;
const MOVES = /^(x|y|(parent|board)[XY]|rotat(e|ion)|resize)$/;

let run = null; // the written map of the script that is running
let turn = new Map(); // id -> where the agent left it: "x,y,boardId,screenId"
let turnKey = null;

const shapeOf = (id) => pp()?.currentPage?.getShapeById(id);
const round = (v) => Math.round(v * 10) / 10;
// More than half a pixel, but never more than half of the part: a line is 0.01 thick. One of no width may lie on the edge.
const shared = (a, al, b, bl) => {
  const both = Math.min(a + al, b + bl) - Math.max(a, b);
  return both > (al < 1 ? al / 2 : 0.5) || (!al && !both);
};
const meets = (a, b) => shared(a.x, a.width, b.x, b.width) && shared(a.y, a.height, b.y, b.height);
const near = (a, b) => Math.abs(a - b) <= 1;

const noteBox = (written, shape) => {
  if (shape?.id && !written.has(shape.id)) written.set(shape.id, shape.bounds);
};

/** What is above a direct parent, read once: the boards that clip (nearest first) and the board on the page. */
function chainOf(parent, cache) {
  let chain = cache.get(parent.id);
  if (!chain) {
    const root = pp().currentPage.root.id;
    chain = { parent, path: [], boards: [] };
    for (let s = parent; s && s.id !== root; s = s.parent) {
      const node = { s, id: s.id };
      chain.path.push(node);
      if (hidden(s)) chain.hidden = true;
      const board = s.type === 'board';
      if (board) node.box = s.bounds;
      chain.screen = board ? node : null;
      if (board && s.clipContent !== false) chain.boards.push(node);
    }
    cache.set(parent.id, chain);
  }
  return chain;
}

/** A part with the nearest board that hides all of it, or null. */
function hiddenBy(s, cache) {
  const chain = s.parent && chainOf(s.parent, cache);
  if (!chain || chain.hidden || !chain.boards.length || hidden(s)) return null;
  const at = s.bounds;
  const board = chain.boards.find((b) => !meets(at, b.box));
  return board && { s, chain, at, board };
}

const entryOf = ({ s, at, board: { s: b, box } }) => ({
  id: s.id,
  name: short(s.name),
  x: round(at.x - box.x),
  y: round(at.y - box.y),
  board: { name: short(b.name), width: round(box.width), height: round(box.height) },
});
const stampOf = (e, found) => `${e.x},${e.y},${found.board.id}`;

/** FR-2.3: a part that a flex or grid board places, or one of a row that runs out. */
function inRow({ s, chain, at, board }) {
  const { parent } = chain;
  if ((parent.flex || parent.grid) && !s.layoutChild?.absolute) return true;
  chain.row ??= Array.from(parent.children).slice(0, 200).map((o) => [o.id, o.bounds]);
  return chain.row.some(([id, b]) => id !== s.id && near(b.width, at.width) && near(b.height, at.height)
    && (near(b.x, at.x) || near(b.y, at.y)) && meets(b, board.box));
}

/** `made`: the new layers of a script; a group or board of them that holds an old one is no new part. */
function judge(written, made) {
  const off = [];
  const cache = new Map();
  let offMore = 0;
  let first;
  let judged = 0;
  // asked only of a layer that is off its screen, and walked once for each group
  const held = new Map();
  const wraps = (s, id) => made?.has(id) && /group|board/.test(s.type)
    && (held.get(id) ?? held.set(id, foreignIn(s, made) !== null).get(id));
  for (const [id, before] of written) {
    try {
      const s = shapeOf(id);
      if (!s || ++judged > JUDGED) continue;
      const found = hiddenBy(s, cache);
      if (!found) continue;
      const { path } = found.chain;
      const { box, id: boardId } = found.board;
      const out = (node) => !meets(node.s.bounds, box);
      const counts = (node) => written.has(node.id) && !wraps(node.s, node.id);
      if (before) {
        if (!meets(before, box)) continue; // parked
      } else if (wraps(s, id) || (path[0].id !== boardId && out(path[0]) && !counts(path[0]))) continue;
      // only the outermost part that was written
      if (path.slice(0, path.findIndex((a) => a.id === boardId)).some((a) => out(a) && counts(a)) || inRow(found)) continue;
      const entry = entryOf(found);
      turn.set(id, stampOf(entry, found));
      if (off.length < NAMED) {
        off.push(entry);
        first ??= found;
      } else offMore += 1;
    } catch {
      // a layer that cannot be read is not named
    }
  }
  return { off, offMore, first };
}

// not the box of Penpot itself, which may not survive the way to the panel
const plain = ({ x, y, width, height }) => ({ x, y, width, height });

/** FR-1.3: where the numbers were counted from, for the panel's hint; none when that is the screen. */
function from({ chain: { screen, path: [{ id, s }] }, at }) {
  if (!screen || id === screen.id) return null;
  return { type: s.type, name: short(s.name), parent: plain(s.bounds), part: plain(at), screen: plain(screen.box) };
}

// ---------------------------------------------------------------- tools (called by the gate)

/** Before the handler: what to judge after it, or null. Inside a script run the run judges at its end. */
export function beforeWrite(type, p) {
  try {
    const moved = MOVED.test(type);
    if (p.fromPanel || !(moved || MADE.test(type))) return null; // no payload: the catch
    const inRun = !!run && outerUndoOpen();
    const written = inRun ? run : new Map();
    if (moved) {
      // new only when it gets another parent; CREATE_GROUP has no shapeId, so its shapes keep their box before
      const parentId = p.shapeId && (p.propertiesToModify ?? p).parentId;
      for (const id of p.shapeIds ?? [p.shapeId]) {
        const s = id && shapeOf(id);
        if (!s) continue;
        if (parentId && s.parent?.id !== parentId) written.set(id, null);
        else noteBox(written, s);
      }
    }
    return inRun ? null : written;
  } catch {
    return null;
  }
}

export function afterWrite(written, type, p, result) {
  try {
    const made = MADE.test(type)
      ? [...collectIds(result.payload), result.payload?.instanceId].filter((id) => id && id !== p.shapeId) : [];
    for (const id of made) written.set(id, null);
    const { off, offMore, first } = judge(written);
    const cover = covered(made); // SRS-44 FR-2.1, FR-2.2
    if (!off.length && !cover.free) return result;
    const counted = off.length === 1 && from(first);
    return { ...result, payload: { ...result.payload, place: { ...cover, off, offMore, ...(counted && { from: counted }) } } };
  } catch {
    return result;
  }
}

// ---------------------------------------------------------------- scripts

export function beginMoves() {
  run = new Map();
}

/** guardedPenpot's onWrite info: a raw write, called before it happens. Never throws. */
export function noteMove({ owner, key, args }) {
  if (!run) return;
  try {
    if (MOVES.test(key)) noteBox(run, owner?.type ? owner : owner?.shape);
    else if (/^(align|distribute|group)/.test(key)) for (const s of (args ?? []).flat()) noteBox(run, s);
    else if (key === 'appendChild' || key === 'insertChild') {
      for (const s of args ?? []) {
        if (!s?.id || !s.type) continue;
        if (s.parent?.id === owner.id) noteBox(run, s);
        else run.set(s.id, null);
      }
    }
  } catch {
    // must never break a script
  }
}

/** { off, offMore } of the run, or {}. `inner`: layers made inside the parts that `madeIds` does not hold. */
export function endMoves(madeIds = [], inner = []) {
  const written = run;
  run = null;
  if (!written) return {};
  for (const id of madeIds) written.set(id, null);
  const { off, offMore } = judge(written, new Set([...madeIds, ...inner])); // judge catches per layer
  return off.length ? { off, offMore } : {};
}

// ---------------------------------------------------------------- the turn (FR-1.4)

/** A review turn has the same key and keeps the record. */
export function beginPlaceTurn(key) {
  if (key != null && key === turnKey) return;
  turnKey = key;
  turn = new Map();
  beginCoverTurn();
}

/** The parts the agent left hidden that are still exactly there, under `target` (null: anywhere). */
export function turnOff(target) {
  const out = [];
  const cache = new Map();
  for (const [id, left] of turn) {
    try {
      const s = shapeOf(id);
      const found = s && hiddenBy(s, cache);
      const entry = found && entryOf(found);
      if (entry && stampOf(entry, found) === left
        && (!target || id === target.id || found.chain.path.some((a) => a.id === target.id))) out.push(entry);
    } catch {
      // as above
    }
  }
  return out;
}
