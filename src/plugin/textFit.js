// SRS-40 FR-2, FR-3.2: does each text the agent changed still fit its own box? Reads after a layout wait, no model.
// A "seen" map is text id -> growType before the first write.
import { pp } from './api10/common';
import { outerUndoOpen } from './api10/undoDepth';
import { beginOwn, endOwn, takeRefused } from './script/protected';
import { waitForLayout } from './layoutWait';
import { linesBox } from './beautyRules/containers';
import { looseParts, short } from './looseParts';
import { covered } from './coverCheck';
import { beginMoves, beginPlaceTurn, endMoves, noteMove } from './offScreen';

const EPS = 0.05 + 1e-9; // SRS-17 FR-1.5
const MAX_TEXTS = 50;
const TOOL_WAIT_MS = 1000;
export const SCRIPT_WAIT_MS = 3000;
const GROWING = ['auto-width', 'auto-height'];
const ROOM = /^(characters|fontSize|fontFamily|fontId|fontVariantId|fontWeight|fontStyle|lineHeight|letterSpacing|textTransform|growType|width|height)$/;
const FONT_TOKENS = /^(font-size|font-family|font-weight|letter-spacing|typography)$/;

let run = null; // the texts of the script that is running
let turn = new Map(); // id -> the text as the agent left it
let turnKey = null;

const shapeOf = (id) => pp()?.currentPage?.getShapeById(id);
// the text and what gives it its room: one that was changed since is not the one the agent left
const STAMPED = ['characters', 'fontSize', 'fontId', 'fontFamily', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'textTransform', 'width', 'height', 'growType'];
const stamp = (s) => STAMPED.map((k) => s[k]).join('\n');
const NAMES = 5;

function hidden(shape) {
  for (let s = shape; s; s = s.parent) if (s.hidden) return true;
  return false;
}

function note(seen, shape) {
  if (shape?.type === 'text' && !seen.has(shape.id)) seen.set(shape.id, shape.growType);
}

/** FR-7.1 against the own box: the width unless it grows in width, the height only when fixed. */
function misfit(s) {
  const bounds = s.textBounds;
  if (s.rotation || !(bounds && bounds.width > 0 && bounds.height > 0)) return { notMeasured: true };
  const tb = linesBox(bounds, s.fontSize, s.lineHeight);
  const out = (a, al, b, bl) => {
    const over = Math.max(a - b, b + bl - (a + al));
    return over > EPS ? Math.ceil(over) : 0;
  };
  const overW = s.growType === 'auto-width' ? 0 : out(s.x, s.width, tb.x, tb.width);
  // by height alone: where the bounds start depends on the letters
  const overH = s.growType === 'fixed' && tb.height - s.height > EPS ? Math.ceil(tb.height - s.height - EPS) : 0;
  return overW || overH ? { ...(overW && { overW }), ...(overH && { overH }) } : null;
}

// the first few, and how many there are besides
const listed = (list, say1) => `${list.slice(0, NAMES).map(say1).join(', ')}${list.length > NAMES ? ` and ${list.length - NAMES} more` : ''}`;
const quoted = (list) => listed(list, (t) => `"${short(t.name)}"`);

function say(list, more) {
  const over = list.filter((t) => t.overW || t.overH);
  const parts = [];
  if (over.length) {
    const by = listed(over, (t) => `"${short(t.name)}" (${[t.overW && `${t.overW} px too wide`, t.overH && `${t.overH} px too tall`].filter(Boolean).join(', ')})`);
    parts.push(`The words do not fit the box of ${by}. Set growType "auto-height", make the box bigger, or make the words shorter or smaller.`);
  }
  const stopped = list.filter((t) => t.stoppedGrowing);
  if (stopped.length) parts.push(`No longer grows with its words: ${quoted(stopped)}. Set growType again unless you meant it.`);
  const unknown = list.filter((t) => t.notMeasured);
  if (unknown.length) parts.push(`Not measured: ${quoted(unknown)}.`);
  if (more) parts.push(`${more} more texts were not measured.`);
  return parts.join(' ');
}

/**
 * { textFit, textFitNote, textFitMore? }, or null when there is nothing to say.
 * waited: what waitForLayout said. made: ids the call created; they are not named for stopping to grow (FR-2.2).
 */
function measure(seen, { waited, made = new Set(), script = false }) {
  const list = [];
  let count = 0;
  let more = 0;
  for (const [id, before] of seen) {
    const s = shapeOf(id);
    if (s?.type !== 'text' || hidden(s)) continue;
    if (++count > MAX_TEXTS) { more += 1; continue; }
    const found = waited === 'ok' ? misfit(s) : { notMeasured: true };
    turn.set(id, stamp(s));
    const stopped = script && !made.has(id) && GROWING.includes(before) && s.growType === 'fixed';
    if (found || stopped) list.push({ id, name: short(s.name), ...found, ...(stopped && { stoppedGrowing: true }) });
  }
  if (!list.length && !more) return null;
  return { textFit: list, textFitNote: say(list, more), ...(more && { textFitMore: more }) };
}

// ---------------------------------------------------------------- tools (called by the gate)

function toolTexts(type, p) {
  const room = (o) => Object.keys(o ?? {}).some((k) => ROOM.test(k));
  if (type === 'MODIFY_SHAPE') return room(p.propertiesToModify) ? [p.shapeId] : [];
  if (type === 'MODIFY_TEXT_RANGE') return room(p.props) ? [p.shapeId] : [];
  if (type === 'APPLY_TYPOGRAPHY') return [...(p.shapeIds ?? []), ...(p.ranges ?? []).map((r) => r.shapeId)];
  if (type === 'APPLY_TOKENS') return p.assignments?.some((a) => FONT_TOKENS.test(a.attr)) ? p.shapeIds ?? [] : [];
  return [];
}

/** Before the handler: what to measure after it, or null. Inside a script run the run measures at its end. */
export function beforeTool(type, payload) {
  try {
    const ids = payload && !payload.fromPanel ? toolTexts(type, payload) : [];
    const seen = outerUndoOpen() && run ? run : new Map();
    for (const id of ids) note(seen, shapeOf(id));
    return seen === run || !seen.size ? null : seen;
  } catch {
    return null;
  }
}

export async function afterTool(seen, result) {
  const found = measure(seen, { waited: await waitForLayout(TOOL_WAIT_MS, pp()) });
  if (!found) return result;
  const { textFitNote, ...rest } = found;
  return { ...result, message: `${result.message ?? ''} ${textFitNote}`.trim(), payload: { ...(result.payload ?? {}), ...rest } };
}

// ---------------------------------------------------------------- scripts

export function beginRun() {
  run = new Map();
  takeRefused();
  beginOwn();
  beginMoves(); // SRS-43
}

/** guardedPenpot's onWrite info: a raw write, called before it happens. Never throws. */
export function noteRunWrite({ owner, key, args } = {}) {
  noteMove({ owner, key, args });
  if (!run) return;
  try {
    const applies = /^apply/.test(key);
    if (applies || key === 'resize' || ROOM.test(key)) note(run, owner?.type ? owner : owner?.shape);
    if (applies) for (const a of (args ?? []).flat()) note(run, a?.type ? a : a?.shape);
  } catch {
    // must never break a script
  }
}

/**
 * The report of the run, with its refused deletions (SRS-38 FR-2.2) and what it left over a screen (SRS-42).
 * Wait for the layout first, and give what the wait said.
 */
export function endRun(madeIds = [], waited = 'ok', board, inner) {
  const seen = run;
  run = null;
  const refused = takeRefused();
  endOwn();
  let out = refused.length ? { refusedDeletions: refused } : {};
  try {
    for (const id of madeIds) if (seen && !seen.has(id)) note(seen, shapeOf(id));
    if (seen?.size) out = { ...measure(seen, { waited, made: new Set(madeIds), script: true }), ...out };
  } catch {
    // the refusals stay
  }
  // SRS-42 FR-1.1: what the script left on the page over a screen
  const loose = looseParts(pp(), new Set(madeIds), board, undefined, inner);
  // SRS-43 FR-1.1, SRS-44 FR-2
  const place = { ...endMoves(madeIds, inner), ...covered(madeIds, inner) };
  return { ...out, ...(loose.length && { loose: loose.slice(0, 5), looseMore: Math.max(0, loose.length - 5) }), ...((place.off || place.free) && { place }) };
}

// ---------------------------------------------------------------- the turn (FR-3.2)

/** A review turn has the same key and keeps the record. */
export function beginFitTurn(key) {
  beginPlaceTurn(key);
  if (key != null && key === turnKey) return;
  turnKey = key ?? null;
  turn = new Map();
}

/** The texts the agent left that do not fit. One that was changed since is not meant. */
export function turnMisfits() {
  const names = [];
  for (const [id, left] of turn) {
    const s = shapeOf(id);
    if (s?.type !== 'text' || hidden(s) || stamp(s) !== left) continue;
    const found = misfit(s);
    if (found && !found.notMeasured) names.push(s.name);
  }
  return names.length ? { names: names.slice(0, NAMES).map(short), more: Math.max(0, names.length - NAMES) } : {};
}
