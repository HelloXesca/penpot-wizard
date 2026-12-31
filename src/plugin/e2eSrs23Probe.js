// E2E-only (SRS-23 research). Plugin side of the measurement checks: change signals, timed reads,
// marker lookup and cleanup. Production builds drop this whole module, so it imports only what they
// already hold and has no top-level side effects. Read-only except CLEANUP (marker items only) and the
// SCALE make and remove ops, which change only a file whose name starts with "E2E".
// Comments are read once per file read: one findCommentThreads, then findComments a few at a time.

import { readLibraryParts } from './projectAssets.js';

export const SRS23_PROBE = Object.freeze({
  SIGNALS: 'E2E_SRS23_SIGNALS', READ: 'E2E_SRS23_READ', MARKERS: 'E2E_SRS23_MARKERS', CLEANUP: 'E2E_SRS23_CLEANUP', SCALE: 'E2E_SRS23_SCALE',
});
export const MARKER_PREFIX = 'E2E-srs23-';
export const FIXTURE_COLOUR = 'E2E-srs23-colour';
export const MARKER_SET = 'E2E-srs23-set';
export const isSrs23Probe = (type) => typeof type === 'string' && type.startsWith('E2E_SRS23_');

const EVENTS = ['contentsave', 'contentrollback'];
const LOG_CAP = 500;
const MAX_ERRORS = 5;

let watch = { ids: {}, log: [], dropped: 0, unsupported: {} };

const okReply = (payload) => ({ success: true, message: 'ok', payload });
const errText = (e) => (e instanceof Error ? e.message : String(e));
const list = (v) => Array.from(v ?? []);
const attempt = (f, fallback) => { try { return f(); } catch { return fallback; } };
const marked = (name) => String(name ?? '').startsWith(MARKER_PREFIX);
const ZERO_ID = '00000000-0000-0000-0000-000000000000';
const COMMENT_READS = 6; // findComments asks the backend: a few at a time
const ALL_THREADS = Object.freeze({ onlyYours: false, showResolved: true });
const REMOVE_WAIT_MS = 5000;
// plugin.js passes its private ones: hardening deletes the global timers. Looked up only when used.
const GLOBAL_TIMERS = Object.freeze({
  setTimeout: (f, ms) => globalThis.setTimeout(f, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id),
});

/** A list Penpot must give. Null or undefined is a failed read, not an empty list. */
function need(v, what) {
  if (v === null || v === undefined) throw new Error(`Penpot returned no list for ${what}`);
  return Array.from(v);
}

/** 32-bit FNV-1a. */
export function fnv1a(text, seed = 0x811c9dc5) {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
export const hex8 = (n) => (n >>> 0).toString(16).padStart(8, '0');

/** Tests only: drops the listeners and the log. */
export function resetSrs23Probe() {
  watch = { ids: {}, log: [], dropped: 0, unsupported: {} };
}

// ---------------------------------------------------------------------------
// comments

/**
 * Every thread of the file, each once. findCommentThreads returns the whole file from any page
 * (thread.page is only the page it was asked on), so it is called once: each call costs about 1 s.
 */
async function fileThreads(pp) {
  const page = pp.currentPage ?? pagesOf(pp)[0];
  if (!page) throw new Error('no page to read the comments from');
  const bySeq = new Map();
  for (const t of need(await page.findCommentThreads(ALL_THREADS), 'comment threads')) {
    if (!Number.isFinite(t.seqNumber)) throw new Error('a comment thread has no number'); // they would merge into one
    if (!bySeq.has(t.seqNumber)) bySeq.set(t.seqNumber, t);
  }
  return { page, threads: [...bySeq.values()] };
}

/**
 * The comments of each thread, in the order of `threads`, COMMENT_READS at a time.
 * After a failure no new read starts; the running ones settle, then the first error is thrown.
 */
async function commentsOf(threads) {
  const out = new Array(threads.length);
  let next = 0;
  let failed = null; // an object: a rejection can be any value
  const worker = async () => {
    while (!failed && next < threads.length) {
      const i = next;
      next += 1;
      try {
        out[i] = need(await threads[i].findComments(), 'comments');
      } catch (e) {
        failed ??= { error: e };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(COMMENT_READS, threads.length) }, worker));
  if (failed) throw failed.error;
  return out;
}

/**
 * Where a thread is, as far as the calling page tells: the board id is real (on that page), empty
 * (another page or a deleted board) or all zeros (bare canvas, the same from any page).
 */
function placeOf(thread) {
  const id = attempt(() => thread.board?.id, undefined);
  if (typeof id !== 'string' || id === ZERO_ID) return 'unknown';
  return id === '' ? 'elsewhere' : 'here';
}

/** The real removeCommentThread promise has no reject: a failed removal may never settle. */
async function removeInTime(page, thread, timers) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = timers.setTimeout(() => reject(new Error(`the comment removal did not finish in ${REMOVE_WAIT_MS / 1000} s`)), REMOVE_WAIT_MS);
  });
  try {
    await Promise.race([page.removeCommentThread(thread), late]);
  } finally {
    timers.clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// signals

function push(entry) {
  watch.log.push(entry);
  if (watch.log.length > LOG_CAP) {
    watch.log.shift();
    watch.dropped += 1;
  }
}

function startListening(pp, now) {
  for (const ev of EVENTS) {
    if (watch.ids[ev] !== undefined) continue;
    try {
      watch.ids[ev] = pp.on(ev, () => push({ ev, t: now() }));
      delete watch.unsupported[ev];
    } catch (e) {
      watch.unsupported[ev] = errText(e);
    }
  }
  return { t: now(), listening: EVENTS.filter((ev) => watch.ids[ev] !== undefined), unsupported: { ...watch.unsupported } };
}

function stopListening(pp, now) {
  for (const ev of Object.keys(watch.ids)) attempt(() => pp.off(watch.ids[ev]));
  watch.ids = {};
  return { t: now(), total: watch.dropped + watch.log.length };
}

const pagesOf = (pp) => list(pp.currentFile?.pages);
const pageById = (pp, id) => pagesOf(pp).find((p) => p.id === id);

function shapeState(pp, id) {
  const current = pp.currentPage;
  const others = attempt(() => pagesOf(pp), []).filter((p) => p.id !== current?.id);
  for (const page of [current, ...others]) {
    const s = page && attempt(() => page.getShapeById(id), null);
    if (!s) continue;
    const selected = attempt(() => list(pp.selection).some((x) => x.id === id), false);
    return { found: true, x: s.x, y: s.y, name: s.name, pageId: page.id, selected };
  }
  return { found: false };
}

/** Sessions in the file, this one included. Session ids tell them apart whether or not Penpot lists this one. */
function userState(pp) {
  const users = list(pp.activeUsers);
  const me = pp.currentUser;
  const bySession = !!me?.sessionId && users.every((u) => u.sessionId);
  const sessions = bySession ? 1 + users.filter((u) => u.sessionId !== me.sessionId).length : users.length;
  return { sessions, others: users.filter((u) => u.id !== me?.id).length };
}

async function commentState(pp, known) {
  try {
    const { threads } = await fileThreads(pp);
    const unread = threads.filter((t) => !known.includes(t.seqNumber));
    const comments = await commentsOf(unread);
    const fresh = unread.map((t, i) => ({ seq: t.seqNumber, marked: marked(comments[i][0]?.content), mine: !!t.owner && t.owner.id === pp.currentUser?.id }));
    return { threads: threads.length, fresh };
  } catch (e) {
    const error = errText(e);
    return { error, permission: /permission/i.test(error) && /comment/i.test(error) };
  }
}

async function readSignalState(pp, { from = 0, shapeIds = [], comments } = {}, now) {
  const out = { t: now(), listening: watch.ids.contentsave !== undefined };
  const revn = attempt(() => pp.currentFile.revn, undefined);
  if (Number.isFinite(revn)) out.revn = revn;
  else {
    out.revn = null;
    out.revnError = 'currentFile.revn is not a number';
  }
  out.total = watch.dropped + watch.log.length;
  out.events = watch.log.slice(Math.max(0, from - watch.dropped)).map((e) => ({ ...e }));
  out.pageId = attempt(() => pp.currentPage?.id ?? null, null);
  out.center = attempt(() => ({ x: pp.viewport.center.x, y: pp.viewport.center.y }), null);
  out.users = attempt(() => userState(pp), null);
  out.shapes = {};
  for (const id of shapeIds) out.shapes[id] = attempt(() => shapeState(pp, id), { found: false });
  if (comments) out.comments = await commentState(pp, comments.known ?? []);
  return out;
}

async function signals(pp, payload, now) {
  if (payload.op === 'start') return okReply(startListening(pp, now));
  if (payload.op === 'stop') return okReply(stopListening(pp, now));
  if (payload.op === 'read') return okReply(await readSignalState(pp, payload, now));
  // A raw change that passes no gate, as a person's edit does: a marker rectangle drawn or removed.
  if (payload.op === 'touch') {
    const shape = pp.createRectangle();
    shape.name = `${MARKER_PREFIX}index`;
    return okReply({ shapeId: shape.id });
  }
  if (payload.op === 'untouch') {
    const shape = pp.currentPage.getShapeById(payload.shapeId);
    if (shape && marked(shape.name)) shape.remove();
    return okReply({ removed: !!shape });
  }
  // A note written with the raw API to a marker component, past our limit (SRS-23 AC-11). Penpot
  // counts in its own way; the reply holds what it kept, as a length.
  if (payload.op === 'note') {
    const comp = list(pp.library.local.components).find((c) => c.id === payload.componentId);
    if (!comp || !marked(comp.name)) return { success: false, message: 'not a marker component' };
    let threw = false;
    try {
      comp.annotation = payload.note;
    } catch {
      threw = true;
    }
    return okReply({ threw, stored: comp.annotation === payload.note, keptLength: (comp.annotation ?? '').length });
  }
  if (payload.op === 'keys') {
    const keysOf = (holder) => list(attempt(() => holder.getPluginDataKeys(), [])).sort();
    return okReply({ file: keysOf(pp.currentFile), library: keysOf(pp.library.local) });
  }
  return { success: false, message: `unknown signals op ${payload.op}` };
}

// ---------------------------------------------------------------------------
// reads

const isVariant = (c) => typeof c.isVariant === 'function' && !!c.isVariant();

/**
 * Every component, variants of a set included (library.components lists one per set). `strict` is for
 * the timed read; markers and cleanup pass over a set without variants, as their items are never variants.
 */
function everyComponent(lib, strict = false) {
  const out = new Map();
  for (const c of need(lib?.components, 'components')) {
    out.set(c.id, c);
    if (!isVariant(c)) continue;
    const variants = c.variants?.variantComponents();
    for (const v of strict ? need(variants, 'variants') : list(variants)) out.set(v.id, v);
  }
  return [...out.values()];
}

/** Hashes rows of fields as they are read; keeps the objects only when asked. */
function collector(keep) {
  let h = fnv1a('');
  const entries = keep ? [] : null;
  return {
    entries,
    field(v) { h = fnv1a(`${JSON.stringify(v ?? null)}\u0001`, h); },
    add(entry) {
      for (const v of Object.values(entry)) this.field(v);
      h = fnv1a('\u0002', h);
      entries?.push(entry);
    },
    hash: () => hex8(h),
  };
}

const gradientText = (c) => (c.gradient ? attempt(() => JSON.stringify(c.gradient), 'unreadable') : null);

const PARTS = {
  components(lib, col, fields) {
    if (fields === 'count') {
      const count = need(lib.components, 'components').length;
      col.field(count);
      return { count };
    }
    const all = everyComponent(lib, true);
    for (const c of all) {
      const variant = isVariant(c);
      const entry = {
        id: c.id, path: c.path, name: c.name, note: c.annotation ?? null,
        set: variant ? c.variants?.id ?? null : null,
        props: variant ? { ...c.variantProps } : null,
      };
      if (fields === 'index+main') entry.main = c.mainInstance()?.id ?? null;
      col.add(entry);
    }
    return { count: all.length };
  },
  colors(lib, col) {
    const all = need(lib.colors, 'colors');
    for (const c of all) col.add({ id: c.id, path: c.path, name: c.name, color: c.color ?? null, opacity: c.opacity ?? 1, gradient: gradientText(c) });
    return { count: all.length };
  },
  typographies(lib, col) {
    const all = need(lib.typographies, 'typographies');
    for (const t of all) col.add({ id: t.id, path: t.path, name: t.name, fontFamily: t.fontFamily, fontSize: t.fontSize });
    return { count: all.length };
  },
  tokens(lib, col) {
    let count = 0;
    for (const set of need(lib.tokens?.sets, 'token sets')) {
      const setName = set.name;
      for (const t of need(set.tokens, 'tokens')) {
        const value = t.value;
        col.add({ set: setName, id: t.id, name: t.name, type: t.type, value: typeof value === 'string' ? value : JSON.stringify(value) });
        count += 1;
      }
    }
    return { count };
  },
};

async function readComments(pp, col) {
  const { threads } = await fileThreads(pp);
  const all = await commentsOf(threads);
  const extra = { comments: 0, here: 0, elsewhere: 0, unknown: 0 };
  // no page in the entries: it depends on the open page, so it would move the hash
  const entries = threads.map((thread, i) => {
    extra.comments += all[i].length;
    extra[placeOf(thread)] += 1;
    return { seq: thread.seqNumber, resolved: !!thread.resolved, comments: all[i].map((c) => ({ author: c.user?.name ?? null, content: c.content })) };
  });
  entries.sort((a, b) => a.seq - b.seq); // the hash must not move with the order Penpot answers in
  for (const e of entries) col.add(e);
  return { count: entries.length, extra };
}

/** library.connected can list the open file itself (SRS-23 7.2): it is skipped. */
function connectedLibs(pp) {
  const all = need(pp.library.connected, 'connected libraries');
  const own = pp.library.local.id;
  if (own === null || own === undefined) throw new Error('the open file has no id: it cannot be told apart from the connected libraries');
  const libs = all.filter((l) => l.id !== own);
  return { libs, self: all.length - libs.length };
}

/** The connected list is read first, so it survives a failing availableLibraries. */
async function readLists(pp, col) {
  const { libs, self } = connectedLibs(pp);
  const connected = libs.map((l) => ({ id: l.id, name: l.name }));
  let available = null;
  let error;
  try {
    available = need(await pp.library.availableLibraries(), 'connectable libraries').map((l) => ({ id: l.id, name: l.name }));
  } catch (e) {
    error = errText(e);
  }
  for (const l of connected) col.field(l);
  col.field('|');
  for (const l of available ?? []) col.field(l);
  return { count: connected.length, extra: { available: available ? available.length : null, self }, value: { connected, available }, ...(error ? { error } : {}) };
}

/** One page, parents before children; stops at the node or time budget. */
function readScreens(pp, col, { pageId, maxNodes = 20000, budgetMs = 30000 }, now) {
  const page = pageById(pp, pageId);
  if (!page) throw new Error('page not found');
  const start = now();
  let count = 0;
  let truncated;
  const stack = need(page.root?.children, 'screens').reverse().map((shape) => ({ shape, depth: 0 }));
  while (stack.length) {
    if (count >= maxNodes) { truncated = 'maxNodes'; break; }
    if (now() - start > budgetMs) { truncated = 'time'; break; }
    const { shape, depth } = stack.pop();
    const entry = { id: shape.id, name: shape.name, type: shape.type, depth };
    if (shape.type === 'text') entry.text = shape.characters;
    col.add(entry);
    count += 1;
    const children = list(shape.children);
    for (let i = children.length - 1; i >= 0; i -= 1) stack.push({ shape: children[i], depth: depth + 1 });
  }
  return { count, ...(truncated ? { truncated } : {}) };
}

async function read(pp, payload, now) {
  const { sources = [], parts = [], fields = 'index', comments = false, lists = false, screens, entries = false } = payload;
  const started = now();
  const rows = [];
  const out = {};
  const row = async (source, part, f) => {
    const t0 = now();
    const col = collector(entries);
    let r;
    try {
      const res = await f(col);
      const { value, ...rest } = res;
      r = { source, part, ...rest, ms: now() - t0, hash: res.error ? '' : col.hash() };
      if (entries) {
        out[source] ??= {};
        out[source][part] = value ?? col.entries;
      }
    } catch (e) {
      r = { source, part, count: null, ms: now() - t0, hash: '', error: errText(e) };
    }
    rows.push(r);
  };
  for (const source of sources) {
    for (const part of parts) {
      await row(source, part, (col) => {
        const lib = source === 'local' ? pp.library.local : connectedLibs(pp).libs.find((l) => l.id === source);
        if (!lib) throw new Error('not connected');
        return PARTS[part](lib, col, fields);
      });
    }
  }
  if (comments) await row('file', 'comments', (col) => readComments(pp, col));
  if (lists) await row('file', 'lists', (col) => readLists(pp, col));
  if (screens) await row('file', 'screens', (col) => readScreens(pp, col, screens, now));
  const payloadOut = { t: now(), ms: 0, rows, hash: hex8(fnv1a(rows.map((r) => r.hash).join('|'))) };
  if (entries) payloadOut.entries = out;
  payloadOut.ms = now() - started;
  return okReply(payloadOut);
}

// ---------------------------------------------------------------------------
// markers and cleanup

/** Only the items the checks use, never other assets. */
function markers(pp, { where = 'local' } = {}, now) {
  const libs = where === 'connected' ? connectedLibs(pp).libs : [pp.library.local];
  const out = { t: now(), components: [], colors: [], tokenSets: [], shapes: [], pages: [] };
  if (where !== 'connected') {
    // marker shapes of the open page and marker pages, to spot leftovers of a crashed run
    out.shapes = list(pp.currentPage?.findShapes?.()).filter((s) => marked(s.name)).map((s) => ({ id: s.id, name: s.name, type: s.type }));
    out.pages = pagesOf(pp).filter((p) => marked(p.name)).map((p) => ({ id: p.id, name: p.name }));
  }
  for (const lib of libs) {
    for (const c of everyComponent(lib)) {
      if (marked(c.name)) out.components.push({ lib: lib.id, id: c.id, name: c.name, path: c.path, note: c.annotation ?? null });
    }
    for (const c of list(lib.colors)) {
      if (c.name !== FIXTURE_COLOUR) continue;
      out.colors.push({ lib: lib.id, id: c.id, color: c.color ?? null, opacity: c.opacity ?? 1, plain: !!c.color && !c.gradient && !c.image });
    }
    for (const set of list(lib.tokens?.sets)) {
      if (set.name !== MARKER_SET) continue;
      const tokens = list(set.tokens).map((t) => ({ name: t.name, value: typeof t.value === 'string' ? t.value : JSON.stringify(t.value) }));
      out.tokenSets.push({ lib: lib.id, id: set.id, tokens });
    }
  }
  return okReply(out);
}

const ownThread = (pp, thread, firstContent) => !!thread.owner && thread.owner.id === pp.currentUser?.id && marked(firstContent);

async function cleanup(pp, payload, now, timers) {
  const { components = [], shapes = [], tokenSets = [], threads = [], pages = [], sweep = false, openPage } = payload;
  const errors = [];
  const step = async (f) => {
    try {
      await f();
    } catch (e) {
      if (errors.length < MAX_ERRORS) errors.push(errText(e));
    }
  };
  const component = (id) => everyComponent(pp.library.local).find((c) => c.id === id);
  const open = async (page) => { if (pp.currentPage?.id !== page.id) await pp.openPage(page); };
  const seqs = [...new Set(threads.map((t) => t.seq))]; // the recorded page is not used: threads are file-wide
  const firstComment = async (thread) => need(await thread.findComments(), 'comments')[0];

  for (const id of components) {
    await step(() => {
      const c = component(id);
      if (!c || !marked(c.name)) return;
      const main = attempt(() => c.mainInstance(), null);
      if (main) attempt(() => pp.currentPage.getShapeById(main.id)?.remove());
      c.remove();
    });
  }
  for (const { id, pageId } of shapes) {
    await step(async () => {
      let s = pp.currentPage.getShapeById(id);
      const page = !s && pageId ? pageById(pp, pageId) : null;
      if (page) {
        await open(page);
        s = pp.currentPage.getShapeById(id);
      }
      if (s && marked(s.name)) s.remove();
    });
  }
  let swept = 0;
  if (sweep) {
    await step(async () => {
      for (const s of list(pp.currentPage.findShapes()).filter((x) => marked(x.name))) {
        await step(() => {
          if (!pp.currentPage.getShapeById(s.id)) return; // went with its parent
          s.remove();
          swept += 1;
        });
      }
    });
  }
  for (const id of tokenSets) {
    await step(() => {
      const set = pp.library.local.tokens.getSetById(id);
      if (set && marked(set.name)) set.remove();
    });
  }
  if (seqs.length) {
    await step(async () => {
      const { page, threads: all } = await fileThreads(pp);
      for (const thread of all.filter((t) => seqs.includes(t.seqNumber))) {
        await step(async () => {
          const first = await firstComment(thread);
          if (ownThread(pp, thread, first?.content)) await removeInTime(page, thread, timers); // by thread, whatever the page
        });
      }
    });
  }
  for (const id of pages) {
    await step(async () => {
      const page = pageById(pp, id);
      if (!page || !marked(page.name)) return;
      if (pp.currentPage?.id === id) {
        const next = (openPage && openPage !== id && pageById(pp, openPage)) || pagesOf(pp).find((p) => p.id !== id);
        if (next) await pp.openPage(next);
      }
      page.remove();
    });
  }
  if (openPage) {
    await step(async () => {
      const page = pageById(pp, openPage);
      if (page) await open(page);
    });
  }

  // read back: what was asked for and is still there
  const left = [];
  const stays = (kind, id, why) => left.push({ kind, id, ...(why ? { why } : {}) });
  for (const id of components) {
    await step(() => {
      const c = component(id);
      if (c) stays('component', id, marked(c.name) ? undefined : 'name was changed');
    });
  }
  for (const { id } of shapes) {
    await step(() => {
      const s = shapeState(pp, id);
      if (s.found) stays('shape', id, marked(s.name) ? undefined : 'name was changed');
    });
  }
  for (const id of tokenSets) {
    await step(() => {
      const set = pp.library.local.tokens.getSetById(id);
      if (set) stays('token set', id, marked(set.name) ? undefined : 'name was changed');
    });
  }
  if (seqs.length) {
    await step(async () => {
      const unread = (seq) => stays('comment thread', seq, 'not read'); // unknown is not "gone"
      let all;
      try {
        ({ threads: all } = await fileThreads(pp));
      } catch (e) {
        seqs.forEach(unread);
        throw e;
      }
      for (const seq of seqs) {
        const thread = all.find((t) => t.seqNumber === seq);
        if (!thread) continue;
        await step(async () => {
          let first;
          try {
            first = await firstComment(thread);
          } catch (e) {
            unread(seq);
            throw e;
          }
          stays('comment thread', seq, ownThread(pp, thread, first?.content) ? undefined : 'not ours');
        });
      }
    });
  }
  for (const id of pages) {
    await step(() => {
      const page = pageById(pp, id);
      if (page) stays('page', id, marked(page.name) ? undefined : 'name was changed');
    });
  }
  return okReply({ t: now(), left, errors, swept, pageId: attempt(() => pp.currentPage?.id ?? null, null) });
}

// ---------------------------------------------------------------------------
// scale measurements (SRS-23 step 4, package M): counts and times only

const SCALE_MARK = `${MARKER_PREFIX}scale`;
const SCALE_PAGES = 4;
const BOARD_LAYERS = 100; // the board, three nested groups and 96 leaves
const LEAVES = BOARD_LAYERS - 4;
const LONG_TEXT = 20000;
const SHORT_TEXT = 40;
const SLICE_MS = 8;
const READ_BUDGET_MS = 300000;
const AT_ONCE = 4;

let kept = []; // thread objects of the first list call

const turn = (timers) => new Promise((resolve) => { timers.setTimeout(resolve, 0); });

function runMadeFile(pp) {
  if (!String(pp.currentFile?.name ?? '').startsWith('E2E')) throw new Error('not a file made by a run: its name must start with E2E');
}

/** Runs f(item, index), `n` at a time. */
async function pool(items, n, f) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next;
      next += 1;
      await f(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
}

/** Error texts, at most three different ones, with a flag for what looks like a rate limit. */
function errorLog() {
  const log = { errors: 0, errorTexts: [], rateLimit: false };
  log.add = (e) => {
    const text = errText(e).slice(0, 200);
    log.errors += 1;
    if (/429|rate.?limit|too many|throttl/i.test(text)) log.rateLimit = true;
    if (log.errorTexts.length < 3 && !log.errorTexts.includes(text)) log.errorTexts.push(text);
  };
  return log;
}
const logged = ({ errors, errorTexts, rateLimit }) => ({ errors, errorTexts, rateLimit });

async function makeThreads(pp, { from = 0, n = 20 }, now) {
  runMadeFile(pp);
  const page = pp.currentPage;
  const log = errorLog();
  let made = 0;
  let replies = 0;
  const started = now();
  await pool(Array.from({ length: n }, (_, k) => from + k), AT_ONCE, async (i) => {
    try {
      const thread = await page.addCommentThread(`${SCALE_MARK} comment ${i}`, { x: 6000 + (i % 20) * 60, y: Math.floor(i / 20) * 60 });
      made += 1;
      if (i % 10 === 0) {
        await thread.reply(`${SCALE_MARK} reply ${i}`);
        replies += 1;
      }
    } catch (e) {
      log.add(e);
    }
  });
  return { made, replies, ms: now() - started, ...logged(log) };
}

async function listThreads(pp, { runs = 5, keep = false }, now) {
  const times = [];
  let count = 0;
  for (let i = 0; i < runs; i += 1) {
    const t0 = now();
    const { threads } = await fileThreads(pp);
    times.push(now() - t0);
    count = threads.length;
    if (i === 0 && keep) kept = threads;
  }
  return { times, count };
}

/** findComments over the threads, `at` at a time. No new read starts after the time budget. */
async function readScale(pp, { at = 6, first, useKept = false }, now) {
  let threads = useKept ? kept : (await fileThreads(pp)).threads;
  if (first) threads = threads.slice(0, first);
  const log = errorLog();
  let read = 0;
  let comments = 0;
  let sum = 0;
  let slowest = 0;
  const started = now();
  await pool(threads, at, async (thread) => {
    if (now() - started > READ_BUDGET_MS) return;
    const t0 = now();
    try {
      // Counted first: `+= await` would add to the sum as it was before the other reads ended.
      const count = need(await thread.findComments(), 'comments').length;
      comments += count;
      read += 1;
    } catch (e) {
      log.add(e);
    }
    const ms = now() - t0;
    sum += ms;
    slowest = Math.max(slowest, ms);
  });
  const calls = read + log.errors;
  return { at, threads: threads.length, read, comments, ms: now() - started, callMs: calls ? Math.round(sum / calls) : 0, slowestMs: slowest, ...logged(log) };
}

/** Replies to one of its own marker threads and asks the kept object of it again. */
async function keptReply(pp) {
  runMadeFile(pp);
  const fresh = (await fileThreads(pp)).threads;
  for (const old of kept.slice(0, 20)) {
    if (!old.owner || old.owner.id !== pp.currentUser?.id) continue;
    const before = need(await old.findComments(), 'comments');
    if (!marked(before[0]?.content)) continue;
    const thread = fresh.find((t) => t.seqNumber === old.seqNumber);
    if (!thread) continue;
    await thread.reply(`${SCALE_MARK} late reply`);
    const after = need(await old.findComments(), 'comments').length;
    return { tried: true, before: before.length, after };
  }
  return { tried: false };
}

async function removeThreads(pp, { n = 20, skip = [] }, now, timers) {
  runMadeFile(pp);
  const { page, threads } = await fileThreads(pp);
  const candidates = threads.filter((t) => !skip.includes(t.seqNumber) && !!t.owner && t.owner.id === pp.currentUser?.id);
  const log = errorLog();
  const notOurs = [];
  let removed = 0;
  const started = now();
  await pool(candidates.slice(0, n), AT_ONCE, async (thread) => {
    try {
      const first = need(await thread.findComments(), 'comments')[0];
      if (!ownThread(pp, thread, first?.content)) {
        notOurs.push(thread.seqNumber);
        return;
      }
      await removeInTime(page, thread, timers);
      removed += 1;
    } catch (e) {
      log.add(e);
    }
  });
  return { removed, notOurs, left: Math.max(0, candidates.length - n), ms: now() - started, ...logged(log) };
}

async function openAndWait(pp, pageId, now, timers) {
  if (pp.currentPage?.id === pageId) return;
  const page = pageById(pp, pageId);
  if (!page) throw new Error('page not found');
  await pp.openPage(page);
  const started = now();
  while (pp.currentPage?.id !== pageId) {
    if (now() - started > 10000) throw new Error('the page did not open');
    await turn(timers);
  }
}

const scaleBoards = (page) => list(page.root?.children).filter((s) => String(s.name).startsWith(`${SCALE_MARK}-board`)).length;

/** One board of BOARD_LAYERS layers: groups three deep, every fifth leaf a text. */
function makeBoard(pp, index, place) {
  const x = (place % 10) * 500;
  const y = Math.floor(place / 10) * 500;
  const board = pp.createBoard();
  board.name = `${SCALE_MARK}-board ${index}`;
  board.x = x;
  board.y = y;
  board.resize(420, 420);
  const leaves = [];
  for (let j = 0; j < LEAVES; j += 1) {
    let shape;
    if (j % 5 === 0) {
      const size = index === 0 && j === 0 ? LONG_TEXT : SHORT_TEXT;
      shape = pp.createText('e2e scale word '.repeat(Math.ceil(size / 15)).slice(0, size));
    } else shape = pp.createRectangle();
    if (!shape) throw new Error('Penpot made no shape');
    shape.name = `${SCALE_MARK} layer ${index}-${j}`;
    shape.x = x + (j % 10) * 40;
    shape.y = y + Math.floor(j / 10) * 40;
    board.appendChild(shape);
    leaves.push(shape);
  }
  const third = Math.ceil(LEAVES / 3);
  let inner = null;
  for (let k = 0; k < 3; k += 1) {
    const members = leaves.slice(k * third, (k + 1) * third);
    inner = pp.group(inner ? [inner, ...members] : members);
    if (!inner) throw new Error('Penpot made no group');
    inner.name = `${SCALE_MARK} group ${index}-${k}`;
  }
}

/** A slice: up to `maxBoards` boards on the first of the four pages that is short of its share. */
async function makeScreens(pp, { target = 2000, maxBoards = 2 }, now, timers) {
  runMadeFile(pp);
  const total = Math.ceil(target / BOARD_LAYERS);
  const share = Math.ceil(total / SCALE_PAGES);
  const started = now();
  const pages = [];
  for (let p = 0; p < SCALE_PAGES; p += 1) {
    const name = `${SCALE_MARK} page ${p + 1}`;
    let page = pagesOf(pp).find((x) => x.name === name);
    if (!page) {
      page = pp.createPage();
      page.name = name;
      await turn(timers);
    }
    pages.push(page.id);
  }
  let boards = 0;
  let made = 0;
  for (let p = 0; p < SCALE_PAGES; p += 1) {
    const quota = Math.max(0, Math.min(share, total - p * share));
    let have = scaleBoards(pageById(pp, pages[p]));
    if (have < quota && made === 0) {
      await openAndWait(pp, pages[p], now, timers);
      while (have < quota && made < maxBoards) {
        makeBoard(pp, p * share + have, have);
        have += 1;
        made += 1;
        await turn(timers);
      }
    }
    boards += have;
  }
  return { made, boards, total, layers: boards * BOARD_LAYERS, done: boards >= total, ms: now() - started };
}

/**
 * The walk planned for the product (plan 3.2 B1): top-level children from `from`, depth first, a pause
 * when a slice passes SLICE_MS, a stop after the child that passes maxNodes.
 */
async function walkScreens(pp, { pageId, from = 0, maxNodes = 4000 }, now, timers) {
  const page = pageById(pp, pageId);
  if (!page) throw new Error('page not found');
  const started = now();
  const top = need(page.root?.children, 'screens');
  const items = [];
  let nodes = 0;
  let slices = 1;
  let maxSliceMs = 0;
  let workMs = 0;
  let sliceStart = now();
  let lost = false;
  let i = from;
  const endSlice = () => {
    const ms = now() - sliceStart;
    workMs += ms;
    maxSliceMs = Math.max(maxSliceMs, ms);
  };
  for (; i < top.length && nodes < maxNodes; i += 1) {
    const stack = [{ shape: top[i], depth: 0 }];
    let item = null;
    while (stack.length) {
      if (now() - sliceStart > SLICE_MS) {
        endSlice();
        await turn(timers);
        slices += 1;
        sliceStart = now();
      }
      const { shape, depth } = stack.pop();
      try {
        const type = shape.type;
        const node = { name: shape.name, type, depth };
        if (type === 'text') node.text = String(shape.characters ?? '').slice(0, 5000);
        if (depth === 0) item = { id: shape.id, name: node.name, type, board: type === 'board', nodes: [] };
        item.nodes.push(node);
        nodes += 1;
        const children = list(shape.children);
        for (let c = children.length - 1; c >= 0; c -= 1) stack.push({ shape: children[c], depth: depth + 1 });
      } catch {
        lost = true;
        if (!item) break;
      }
    }
    if (item) items.push(item);
  }
  endSlice();
  return { items, nodes, next: i < top.length ? i : null, top: top.length, lost, slices, maxSliceMs, workMs, wallMs: now() - started };
}

/** What the turn-start check would do: the connected list, then each library read and hashed. */
function libraryCheck(pp, { runs = 5 }, now) {
  const connected = [];
  const out = [];
  for (let r = 0; r < runs; r += 1) {
    let t0 = now();
    const { libs } = connectedLibs(pp);
    const names = libs.map((l) => ({ id: l.id, name: l.name }));
    connected.push(now() - t0);
    libs.forEach((lib, i) => {
      t0 = now();
      const { parts, truncated } = readLibraryParts(lib);
      const readMs = now() - t0;
      t0 = now();
      const content = JSON.stringify({ name: names[i].name, parts, truncated });
      fnv1a(content);
      fnv1a(content, 0x01000193);
      const hashMs = now() - t0;
      out[i] ??= { read: [], hash: [], chars: 0, items: 0 };
      out[i].read.push(readMs);
      out[i].hash.push(hashMs);
      out[i].chars = content.length;
      out[i].items = Object.values(parts).reduce((sum, p) => sum + (p.items?.length ?? 0), 0);
    });
  }
  return { connected, libraries: out };
}

async function scale(pp, payload, now, timers) {
  const { op } = payload;
  if (op === 'comments-count') return okReply({ count: (await fileThreads(pp)).threads.length });
  if (op === 'comments-make') return okReply(await makeThreads(pp, payload, now));
  if (op === 'threads-list') return okReply(await listThreads(pp, payload, now));
  if (op === 'comments-read') return okReply(await readScale(pp, payload, now));
  if (op === 'kept-reply') return okReply(await keptReply(pp));
  if (op === 'comments-remove') return okReply(await removeThreads(pp, payload, now, timers));
  if (op === 'open') {
    await openAndWait(pp, payload.pageId, now, timers);
    return okReply({});
  }
  if (op === 'screens-pages') {
    return okReply({ current: pp.currentPage?.id ?? null, pages: pagesOf(pp).map((p) => ({ id: p.id, top: attempt(() => list(p.root.children).length, null) })) });
  }
  if (op === 'screens-make') return okReply(await makeScreens(pp, payload, now, timers));
  if (op === 'screens-read') return okReply(await walkScreens(pp, payload, now, timers));
  if (op === 'library-check') return okReply(libraryCheck(pp, payload, now));
  return { success: false, message: `unknown scale op ${op}` };
}

/** Never throws: an unknown type or a thrown error becomes { success:false, message }. */
export async function handleSrs23Probe(type, payload, pp, now = Date.now, timers = GLOBAL_TIMERS) {
  try {
    const input = payload ?? {};
    if (type === SRS23_PROBE.SIGNALS) return await signals(pp, input, now);
    if (type === SRS23_PROBE.SCALE) return await scale(pp, input, now, timers);
    if (type === SRS23_PROBE.READ) return await read(pp, input, now);
    if (type === SRS23_PROBE.MARKERS) return markers(pp, input, now);
    if (type === SRS23_PROBE.CLEANUP) return await cleanup(pp, input, now, timers);
    return { success: false, message: `unknown command: ${type}` };
  } catch (e) {
    return { success: false, message: errText(e) };
  }
}
