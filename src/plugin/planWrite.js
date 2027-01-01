// SRS-34 FR-9.5, FR-9.6: the write of a plan (PLAN_WRITE) and its end (PLAN_SETTLE), in one undo block held open in
// between. Only codes and ids go back. There is no timer or other macrotask between a compare and its write.
import { ClientQueryType } from '../types/types';
import { STYLE_KEYS, differing } from '../utils/textStyle';
import { connectedLibraries, ok, pp } from './api10/common';
import { waitForLayout } from './layoutWait';

let deps; // { begin, end, busy, open }: the undo session, injected by plugin.js
let kept = null; // { runId, pageId, writes, expects, after }

export function configurePlanWrite(next) {
  deps = next;
  kept = null;
}

// A write and an expectation are { id, and Penpot property names }: parentX, parentY (boardX, boardY for a child of a
// group, whose own origin moves with its children), x, y (expected only), width, height (always both), fill (the first
// fill's colour), fontSize and fontWeight (strings), borderRadius, growType, and the gap and padding names of a flex or
// grid layout. Numbers are numbers, strings are lower case: the panel builds them (src/utils/fixRun.js).
const LAYOUT_KEY = /Gap|Padding/;
const holder = (shape, k) => (LAYOUT_KEY.test(k) ? shape.flex || shape.grid : shape);
const WEIGHTS = { normal: '400', bold: '700' };
const get = (shape, k) => {
  if (k === 'fill') return shape.fills[0].fillColor;
  const v = holder(shape, k)[k];
  return k === 'fontWeight' ? WEIGHTS[v] ?? v : v;
};
const same = (now, want) => (typeof want === 'number' ? Math.abs(now - want) <= 0.5 : String(now).toLowerCase() === want);

const matches = (shape, { id, ...values }) => shape && Object.entries(values).every(([k, v]) => same(get(shape, k), v));

/** Resize first, then the rest in the order given; a fill keeps the other fills and its opacity. */
function write(shape, { id, width, height, ...rest }) {
  if (width) shape.resize(width, height);
  for (const [k, v] of Object.entries(rest)) {
    if (k === 'fill') shape.fills = shape.fills.map((f, i) => (i ? f : { ...f, fillColor: v }));
    else holder(shape, k)[k] = v;
  }
}

const at = (target) => pp().currentPage.getShapeById(target.id);
const idOf = (e) => e.id;
const changedOf = (list) => list.filter((e) => !matches(at(e), e)).map(idOf);
/** The keys of `like`, with the values `of` gives. */
const keyed = (like, of) => Object.fromEntries(Object.keys(like).map((k) => [k, of(k)]));

const some = (shape, fn) => {
  for (let s = shape; s; s = s.parent) if (fn(s)) return true;
  return false;
};
const CORNERS = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'];
// resize() turns a fill or fit-content size into a fixed one
const sizesItself = (s) => s && /fill|auto/.test(s.horizontalSizing + s.verticalSizing);

// FR-9.3: Penpot does not name the text style of a text, so a text with the values of one is left alone
const textValues = (s) => ({ ...Object.fromEntries(STYLE_KEYS.map((k) => [k, s[k]])), textTransform: s.textTransform || 'none' });
const textStyles = () => [pp().library.local, ...connectedLibraries()].flatMap((l) => Array.from(l.typographies ?? [], textValues));
// 'mixed' cannot be told apart from the value of a style, so it counts as equal to it
const styled = (shape, styles) => {
  const now = textValues(shape);
  return styles.some((s) => differing(now, s).every((k) => now[k] === 'mixed'));
};

const isLocked = (w, styles, shape = at(w)) => shape && (some(shape, (s) => s.blocked || s.hidden) ||
  shape.isComponentInstance() || Object.keys(shape.tokens || 0)[0] ||
  ((w.fontSize || w.fontWeight) && styled(shape, styles())) || (w.fill && shape.fills?.[0].fillColorRefId) ||
  (w.borderRadius !== undefined && new Set(CORNERS.map((c) => shape[`borderRadius${c}`])).size > 1) ||
  (w.width && (sizesItself(shape.layoutChild) || sizesItself(shape.flex || shape.grid))));

/**
 * What the put-back must find: the written styles, and the box as Penpot shows it after the wait, seen from the parent,
 * so a parent that moves takes nothing with it. A written position is kept as written where no layout can have moved the
 * shape, so that a change of the user during the wait is seen.
 */
function leftBy({ id, width, height, ...own }, writes) {
  const shape = at({ id });
  const from = shape.parent?.type === 'group' ? 'board' : 'parent';
  const moved = some(shape.parent, (p) => p.flex || p.grid || p.type === 'group' || writes.some((w) => w.width && w.id === p.id));
  const keys = [`${from}X`, `${from}Y`, 'width', 'height', ...Object.keys(own)];
  return { id, ...Object.fromEntries(keys.map((k) => [k, k in own && !(moved && /[XY]$/.test(k)) ? own[k] : get(shape, k)])) };
}

/** Null when the shape can no longer be read: it is gone, or another page is open. */
const readBack = (w, writes) => {
  try {
    return leftBy(w, writes);
  } catch {
    return null;
  }
};

/** Writes the old values, only of the keys the write names. */
const putBack = (writes, expects) => writes.forEach((w, i) => {
  try {
    write(at(w), keyed(w, (k) => expects[i][k]));
  } catch { /* the rest is still put back */ }
});

const reply = (status, rest) => ok('', { status, ...rest });

// `expects` starts with the old values of `writes`, in order; the entries after them are compared only (parents)
async function planWrite({ runId, writes, expects }) {
  if (deps.busy()) return reply('busy');
  // from this compare to the end of the writes nothing else can run
  const changed = changedOf(expects);
  let read; // once for the message, and only when a text size or weight is written
  const styles = () => (read ??= textStyles());
  const locked = writes.filter((w) => isLocked(w, styles)).map(idOf);
  if (changed.length || locked.length) return reply('refused', { changed, locked });
  if (!deps.begin({ runId, watchdogMs: 8000 }).undoGrouped) return reply('failed');
  // the user may open another page during the wait
  const pageId = pp().currentPage.id;
  // the block stays open for PLAN_SETTLE; only a failure of the writes ends it here
  try {
    // no compare per shape: a write of a parent moves its children, which would now look changed
    writes.forEach((w) => write(at(w), w));
    // the position and the size belong to the layout: the panel checks them on the real page (FR-9.6)
    if (!writes.every(({ parentX, parentY, boardX, boardY, width, height, ...rest }) => matches(at(rest), rest))) throw 0;
  } catch {
    putBack(writes, expects);
    await waitForLayout(1000);
    deps.end({ runId });
    return reply('failed');
  }
  // from here nothing is put back without the compare of planSettle: the user may have edited meanwhile
  await waitForLayout(1000);
  kept = { runId, pageId, writes, expects, after: writes.map((w) => readBack(w, writes)) };
  return reply('written', { changedShapeIds: writes.map(idOf) });
}

async function planSettle({ runId, keep }) {
  const run = kept;
  // unknown, or closed by the watchdog or by another session: the write stays
  if (run?.runId !== runId || !deps.open(runId)) return reply('gone');
  kept = null;
  try {
    if (keep) return reply('kept');
    if (pp().currentPage.id !== run.pageId || run.after.includes(null) || changedOf(run.after).length) return reply('user');
    putBack(run.writes, run.expects);
    await waitForLayout(1000);
    return reply('back');
  } finally {
    deps.end({ runId });
  }
}

export const planHandlers = {
  [ClientQueryType.PLAN_WRITE]: { run: planWrite, gate: { pageWrite: true } },
  [ClientQueryType.PLAN_SETTLE]: { run: planSettle, gate: {} },
};
