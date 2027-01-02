// SRS-43: what a write of an agent left wholly outside a board that clips it. Reads only, never writes (FR-3.1).
// A "written" map is id -> the box before the write, or null for a part that is new in its parent.
import { pp } from './api10/common';
import { outerUndoOpen } from './api10/undoDepth';
import { collectIds } from './api10/touched';
import { foreignIn } from './api10/ownShapes';
import { hidden } from './looseParts';
import { short } from './textFit';

const NAMED = 5; // NFR-1
const JUDGED = 300; // NFR-3
const MOVED = /^(MODIFY_SHAPE|MODIFY_BOARD|ROTATE_SHAPE|ALIGN_SHAPES|DISTRIBUTE_SHAPES)$/;
const MADE = /^(DRAW_SHAPE|ADD_IMAGE|CREATE_SHAPE_FROM_SVG|IMPORT_SVG|CLONE_SHAPE|PLACE_COMPONENT)$/;
const MOVES = /^(x|y|parentX|parentY|boardX|boardY|rotation|rotate|resize)$/;

let run = null; // the written map of the script that is running
let turn = new Map(); // id -> where the agent left it: "x,y,boardId,screenId"
let turnKey = null;

const shapeOf = (id) => pp()?.currentPage?.getShapeById(id);
const round = (v) => Math.round(v * 10) / 10;
const shared = (a, al, b, bl) => Math.min(a + al, b + bl) - Math.max(a, b) > 0.5;
const meets = (a, b) => shared(a.x, a.width, b.x, b.width) && shared(a.y, a.height, b.y, b.height);
const near = (a, b) => Math.abs(a - b) <= 1;
const within = (a, b) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.width <= b.x + b.width + 1 && a.y + a.height <= b.y + b.height + 1;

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

/** `made`: the new layers, of which a group or board that holds an old one is quiet. */
function judge(written, made) {
  const off = [];
  const cache = new Map();
  let offMore = 0;
  let first;
  let judged = 0;
  for (const [id, before] of written) {
    try {
      const s = shapeOf(id);
      if (!s || ++judged > JUDGED) continue;
      const found = hiddenBy(s, cache);
      if (!found) continue;
      const { path } = found.chain;
      const { box, id: boardId } = found.board;
      const out = (node) => !meets(node.s.bounds, box);
      if (before) {
        if (!meets(before, box)) continue; // parked
      } else if ((made.has(id) && /group|board/.test(s.type) && foreignIn(s, made) !== null)
        || (path[0].id !== boardId && !written.has(path[0].id) && out(path[0]))) continue;
      // only the outermost part that was written
      if (path.slice(0, path.findIndex((a) => a.id === boardId)).some((a) => written.has(a.id) && out(a)) || inRow(found)) continue;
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

/** FR-1.3: the numbers were counted from the screen, and the tool takes them from the direct parent. */
function hintFor({ chain: { screen, path: [{ id, s }] }, at }, { parentX, parentY }) {
  const isX = typeof parentX === 'number';
  const isY = typeof parentY === 'number';
  if ((!isX && !isY) || !screen || id === screen.id) return null;
  const to = screen.box;
  const from = s.bounds;
  const x = from.x - to.x;
  const y = from.y - to.y;
  const askX = isX ? parentX : at.x - to.x;
  const askY = isY ? parentY : at.y - to.y;
  if (!within({ x: to.x + askX, y: to.y + askY, width: at.width, height: at.height }, to)) return null;
  return { type: s.type, name: short(s.name), x: round(x), y: round(y), askX: round(askX), askY: round(askY), useX: round(askX - x), useY: round(askY - y) };
}

// ---------------------------------------------------------------- tools (called by the gate)

/** Before the handler: what to judge after it, or null. Inside a script run the run judges at its end. */
export function beforeWrite(type, p) {
  try {
    const moved = MOVED.test(type);
    if (!p || p.fromPanel || !(moved || MADE.test(type))) return null;
    const inRun = !!run && outerUndoOpen();
    const written = inRun ? run : new Map();
    if (moved) {
      const anew = p.parentId ?? p.propertiesToModify?.parentId ?? p.params?.parentId;
      for (const id of p.shapeIds ?? [p.shapeId]) {
        const s = id && shapeOf(id);
        if (!s) continue;
        if (anew) written.set(id, null);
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
    if (MADE.test(type)) {
      for (const id of [...collectIds(result.payload), result.payload?.instanceId]) {
        if (id && id !== p.shapeId) written.set(id, null);
      }
    }
    // no rule for made groups here: no tool of MADE puts old layers into one
    const { off, offMore, first } = judge(written, new Set());
    if (!off.length) return result;
    const hint = off.length === 1 && hintFor(first, p.propertiesToModify ?? p.params ?? p);
    return { ...result, payload: { ...result.payload, place: { off, offMore, ...(hint && { hint }) } } };
  } catch {
    return result;
  }
}

// ---------------------------------------------------------------- scripts

export function beginMoves() {
  run = new Map();
}

/** guardedPenpot's onWrite info: a raw write, called before it happens. Never throws. */
export function noteMove({ owner, key, args } = {}) {
  if (!run) return;
  try {
    if (MOVES.test(key)) noteBox(run, owner?.type ? owner : owner?.shape);
    else if (/^(align|distribute)/.test(key)) for (const s of (args ?? []).flat()) noteBox(run, s);
    else if (key === 'appendChild' || key === 'insertChild') {
      for (const s of args ?? []) if (s?.id && s.type) run.set(s.id, null);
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
  try {
    for (const id of madeIds) written.set(id, null);
    const { off, offMore } = judge(written, new Set([...madeIds, ...inner]));
    return off.length ? { off, offMore } : {};
  } catch {
    return {};
  }
}

// ---------------------------------------------------------------- the turn (FR-1.4)

/** A review turn has the same key and keeps the record. */
export function beginPlaceTurn(key) {
  if (key != null && key === turnKey) return;
  turnKey = key ?? null;
  turn = new Map();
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
