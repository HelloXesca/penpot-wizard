/**
 * SRS-23 FR-1.10: the part of project search that runs inside Penpot. Reads the reusable assets of
 * the open file and sends them to the panel in one message. Read only (FR-1.2). Plugin realm (SES):
 * no forbidden tokens, no timers, Date.now() only.
 */
export const MAX_ITEMS_PER_PART = 20000;

// FR-2.3, FR-2.4: the panel is told of a write at once, before the save event. One message is enough
// until the next read of the index.
let notify = null;
let sent = false;
// Writes that have begun and not ended. A read made meanwhile says so (`writing`), and the panel then
// keeps the file out of date until the message at the end brings a new read. A write that never ends is
// not counted after its longest time, so it cannot leave the file out of date until a reload.
export const TOOL_WRITE_MAX_MS = 60000;
// The largest script limits and waits of scriptRunner.js: layout wait 60 s, the script 600 s, calls
// still in flight 2 s, second layout wait 3 s, save wait 120 s.
export const SCRIPT_WRITE_MAX_MS = 785000;
const running = new Set();
const isWriting = () => {
  const now = Date.now();
  for (const write of running) if (now - write.start >= write.maxMs) running.delete(write);
  return running.size > 0;
};

export function setWriteNotifier(fn) {
  notify = fn;
  sent = false;
  running.clear();
}

/** With `lists`, a library was connected: that message is always sent. It never throws. */
export function noteProjectWrite(lists = false) {
  if (!notify || (sent && !lists)) return;
  try {
    notify(lists);
    sent = true;
  } catch {
    // the panel cannot be told now: the next mark tries again
  }
}

/**
 * FR-2.10: a comment was written, or may have been. Every such message is sent: it marks the comments
 * only, and has no part in the one-message rule of the file. It never throws.
 */
export function noteCommentWrite() {
  try {
    notify?.(false, true);
  } catch {
    // the panel cannot be told now: the next turn reads the comments again
  }
}

/** @returns the write, to give to endProjectWrite */
export function beginProjectWrite(maxMs = TOOL_WRITE_MAX_MS) {
  const write = { start: Date.now(), maxMs };
  running.add(write);
  noteProjectWrite();
  return write;
}

/** Also marks when the write was no longer counted: a late end still makes the file out of date. */
export function endProjectWrite(write, lists = false) {
  running.delete(write);
  noteProjectWrite(lists);
}

/**
 * The script messages of plugin.js. SCRIPT_RUN holds the whole run of the plugin engine, raw API
 * writes included, so it counts as one running write, ended on every path. The QuickJS engine runs in
 * the panel and writes only through tool messages, each counted by the gate; SCRIPT_BEGIN and
 * SCRIPT_END only mark, so a lost SCRIPT_END cannot leave the file out of date for good.
 */
export async function markScriptWrite(type, handle) {
  const run = type === 'SCRIPT_RUN';
  const mark = type === 'SCRIPT_BEGIN' || type === 'SCRIPT_END';
  const write = run ? beginProjectWrite(SCRIPT_WRITE_MAX_MS) : null;
  if (mark) noteProjectWrite();
  try {
    return await handle();
  } finally {
    // No comment mark: scripts have no comment calls (guardedPenpot.js DEFAULT_DENIED).
    if (run) endProjectWrite(write);
    if (mark) noteProjectWrite();
  }
}

const errText = (e) => (e instanceof Error ? e.message : String(e));
const text = (v) => (v === null || v === undefined ? '' : String(v));

/** A list Penpot must give. Null or undefined is a failed read, not an empty list. */
function need(v, what) {
  if (v === null || v === undefined) throw new Error(`Penpot returned no list for ${what}`);
  return Array.from(v);
}

const isVariant = (c) => typeof c.isVariant === 'function' && !!c.isVariant();

/**
 * Every component, each once. library.components lists one per variant set, so the others come from
 * the set, in its order. mainInstance() is never called: it was 10 times slower (SRS-23 7.1).
 */
function everyComponent(lib, lost) {
  const out = new Map();
  const keep = (c) => { if (!out.has(c.id)) out.set(c.id, c); };
  for (const c of need(lib?.components, 'components')) {
    if (out.size > MAX_ITEMS_PER_PART) break;
    // A set that cannot be read still leaves the component Penpot listed.
    try {
      if (isVariant(c)) for (const v of need(c.variants?.variantComponents(), 'variants')) keep(v);
    } catch {
      lost.any = true;
    }
    try {
      keep(c);
    } catch {
      lost.any = true;
    }
  }
  return [...out.values()];
}

/** Converts item by item: one that cannot be read is left out, and the part is then read in part. */
function each(items, convert, lost) {
  const out = [];
  for (const item of items) {
    if (out.length > MAX_ITEMS_PER_PART) break;
    try {
      out.push(convert(item));
    } catch {
      lost.any = true;
    }
  }
  return out;
}

const componentOf = (c) => {
  const variant = isVariant(c);
  return {
    id: c.id,
    path: text(c.path),
    name: text(c.name),
    note: c.annotation ?? null,
    set: variant ? c.variants?.id ?? null : null,
    props: variant ? { ...c.variantProps } : null,
  };
};

const gradientOf = (g) =>
  g ? { type: text(g.type), stops: Array.from(g.stops ?? [], (s) => ({ color: s.color, opacity: s.opacity ?? 1, offset: s.offset })) } : null;

const colorOf = (c) => ({
  id: c.id,
  path: text(c.path),
  name: text(c.name),
  color: c.color ?? null,
  opacity: c.opacity ?? 1,
  gradient: gradientOf(c.gradient),
  image: !!c.image,
});

export const typographyOf = (t) => ({
  id: t.id, path: text(t.path), name: text(t.name), fontFamily: text(t.fontFamily), fontSize: text(t.fontSize),
  fontWeight: text(t.fontWeight), fontStyle: text(t.fontStyle), lineHeight: text(t.lineHeight), letterSpacing: text(t.letterSpacing), textTransform: text(t.textTransform) || 'none',
});

function allTokens(lib, lost) {
  const out = [];
  for (const set of need(lib?.tokens?.sets, 'token sets')) {
    if (out.length > MAX_ITEMS_PER_PART) break;
    try {
      const setName = text(set.name);
      for (const t of each(need(set.tokens, 'tokens'), (token) => tokenOf(setName, token), lost)) out.push(t);
    } catch {
      lost.any = true;
    }
  }
  return out;
}

const tokenOf = (set, t) => {
  const value = t.value;
  return { set, id: t.id, name: text(t.name), type: text(t.type), value: typeof value === 'string' ? value : JSON.stringify(value) };
};

const READERS = {
  components: (lib, lost) => each(everyComponent(lib, lost), componentOf, lost),
  colors: (lib, lost) => each(need(lib?.colors, 'colors'), colorOf, lost),
  typographies: (lib, lost) => each(need(lib?.typographies, 'typographies'), typographyOf, lost),
  tokens: allTokens,
};

/**
 * What every reply of a content read carries: the file, its revision number (read before the content,
 * so a change made meanwhile shows as a newer number, FR-2.9) and whether a write is running. A write
 * after this is announced to the panel again.
 */
export function readHead(pp = globalThis.penpot) {
  sent = false;
  const file = pp?.currentFile;
  const info = file ? { id: file.id, name: text(file.name), revn: file.revn } : { id: '', name: '', revn: null };
  return { file: info, writing: isWriting() };
}

/** The four asset parts of one library object; with no library, four empty lists. A part that fails says why. */
export function readLibraryParts(lib) {
  const parts = {};
  const truncated = [];
  for (const [part, read] of Object.entries(READERS)) {
    try {
      const lost = { any: false };
      const items = lib ? read(lib, lost) : [];
      const over = items.length > MAX_ITEMS_PER_PART;
      if (over) items.length = MAX_ITEMS_PER_PART;
      if (over || lost.any) truncated.push(part);
      parts[part] = { items };
    } catch (e) {
      parts[part] = { error: errText(e) };
    }
  }
  return { parts, truncated };
}

/** With `only: 'revn'` it gives the file and its revision number, for the check before a search. */
export function handleReadProjectAssets(payload, pp = globalThis.penpot) {
  const started = Date.now();
  const file = pp?.currentFile;
  // A write after this read is announced again (the late-change rule of FR-2.5).
  if (payload?.only !== 'revn') sent = false;
  // Read before the content, so a change made meanwhile shows as a newer number (FR-2.9).
  const info = file ? { id: file.id, name: text(file.name), revn: file.revn } : { id: '', name: '', revn: null };
  const writing = isWriting();
  if (payload?.only === 'revn') return { success: true, message: 'Project revision read', payload: { file: info, writing } };
  const { parts, truncated } = readLibraryParts(file ? pp.library.local : null);
  return { success: true, message: 'Project assets read', payload: { file: info, writing, parts, truncated, ms: Date.now() - started } };
}
