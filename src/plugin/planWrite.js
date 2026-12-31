// SRS-34 FR-9.5, FR-9.6: the write of a plan (PLAN_WRITE) and its end (PLAN_SETTLE), in one undo block held open in
// between. Only codes and ids go back. There is no timer or other macrotask between a compare and its write.
import { ClientQueryType } from '../types/types';
import { ok, pp } from './api10/common';
import { waitForLayout } from './layoutWait';

let deps; // { begin, end, busy, open }: the undo session, injected by plugin.js
let kept = null; // { runId, pageId, writes, expects, after }

export function configurePlanWrite(next) {
  deps = next;
  kept = null;
}

// A write and an expectation are { id, and Penpot property names }: x, y, width, height (always both), fill (the first
// fill's colour), fontSize and fontWeight (strings), borderRadius, growType, and the gap and padding names of a flex or
// grid layout. Numbers are numbers, strings are lower case: the panel builds them (src/utils/fixRun.js).
const LAYOUT_KEY = /Gap|Padding/;
const holder = (shape, k) => (LAYOUT_KEY.test(k) ? shape.flex || shape.grid : shape);
const get = (shape, k) => (k === 'fill' ? shape.fills[0].fillColor : holder(shape, k)[k]);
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

const isLocked = (w, shape = at(w)) => shape && (shape.blocked || shape.hidden || shape.isComponentInstance() ||
  Object.keys(shape.tokens || 0)[0] || ((w.fontSize || w.fontWeight) && shape.typographyRefId) ||
  (w.fill && shape.fills?.[0].fillColorRefId));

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
  const locked = writes.filter((w) => isLocked(w)).map(idOf);
  if (changed.length || locked.length) return reply('refused', { changed, locked });
  if (!deps.begin({ runId, watchdogMs: 8000 }).undoGrouped) return reply('failed');
  // the block stays open for PLAN_SETTLE; only a failure ends it here
  try {
    // no compare per shape: a write of a parent moves its children, which would now look changed
    writes.forEach((w) => write(at(w), w));
    // x, y and the size belong to the layout: the panel checks them on the real page (FR-9.6)
    if (!writes.every(({ x, y, width, height, ...rest }) => matches(at(rest), rest))) throw 0;
    await waitForLayout(1000);
    // what Penpot shows now, but the written position and styles, so an edit made during the wait is seen
    const after = writes.map(({ width, height, ...own }, i) => keyed(expects[i], (k) => own[k] ?? (at(own) && get(at(own), k))));
    kept = { runId, pageId: pp().currentPage.id, writes, expects, after };
    return reply('written', { changedShapeIds: writes.map(idOf) });
  } catch {
    putBack(writes, expects);
    deps.end({ runId });
    return reply('failed');
  }
}

async function planSettle({ runId, keep }) {
  const run = kept;
  // unknown, or closed by the watchdog or by another session: the write stays
  if (run?.runId !== runId || !deps.open(runId)) return reply('gone');
  kept = null;
  try {
    if (keep) return reply('kept');
    if (pp().currentPage.id !== run.pageId || changedOf(run.after).length) return reply('user');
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
