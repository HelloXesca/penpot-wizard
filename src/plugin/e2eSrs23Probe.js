// E2E-only (SRS-23 research). Plugin side of the measurement checks: change signals, timed reads,
// marker lookup and cleanup. Production builds drop this whole module, so it has no imports and no
// top-level side effects. Everything is read-only except CLEANUP, which removes marker items only.

export const SRS23_PROBE = Object.freeze({
  SIGNALS: 'E2E_SRS23_SIGNALS', READ: 'E2E_SRS23_READ', MARKERS: 'E2E_SRS23_MARKERS', CLEANUP: 'E2E_SRS23_CLEANUP',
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
    const page = pp.currentPage;
    const threads = list(await page.findCommentThreads({ onlyYours: false, showResolved: true }));
    const fresh = [];
    for (const t of threads) {
      if (known.includes(t.seqNumber)) continue;
      const first = list(await t.findComments())[0];
      fresh.push({ seq: t.seqNumber, marked: marked(first?.content), mine: !!t.owner && t.owner.id === pp.currentUser?.id });
    }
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
  return { success: false, message: `unknown signals op ${payload.op}` };
}

// ---------------------------------------------------------------------------
// reads

const isVariant = (c) => typeof c.isVariant === 'function' && !!c.isVariant();

/** Every component, variants of a set included (library.components lists one per set). */
function everyComponent(lib) {
  const out = new Map();
  for (const c of list(lib?.components)) {
    out.set(c.id, c);
    if (isVariant(c) && c.variants) for (const v of list(c.variants.variantComponents())) out.set(v.id, v);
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
      const count = list(lib.components).length;
      col.field(count);
      return { count };
    }
    const all = everyComponent(lib);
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
    const all = list(lib.colors);
    for (const c of all) col.add({ id: c.id, path: c.path, name: c.name, color: c.color ?? null, opacity: c.opacity ?? 1, gradient: gradientText(c) });
    return { count: all.length };
  },
  typographies(lib, col) {
    const all = list(lib.typographies);
    for (const t of all) col.add({ id: t.id, path: t.path, name: t.name, fontFamily: t.fontFamily, fontSize: t.fontSize });
    return { count: all.length };
  },
  tokens(lib, col) {
    let count = 0;
    for (const set of list(lib.tokens?.sets)) {
      const setName = set.name;
      for (const t of list(set.tokens)) {
        const value = t.value;
        col.add({ set: setName, id: t.id, name: t.name, type: t.type, value: typeof value === 'string' ? value : JSON.stringify(value) });
        count += 1;
      }
    }
    return { count };
  },
};

async function readComments(pp, col) {
  let count = 0;
  let total = 0;
  for (const page of pagesOf(pp)) {
    for (const thread of list(await page.findCommentThreads({ onlyYours: false, showResolved: true }))) {
      const comments = list(await thread.findComments()).map((c) => ({ author: c.user?.name ?? null, content: c.content }));
      col.add({ page: page.id, seq: thread.seqNumber, resolved: !!thread.resolved, comments });
      count += 1;
      total += comments.length;
    }
  }
  return { count, extra: { comments: total } };
}

/** The connected list is read first, so it survives a failing availableLibraries. */
async function readLists(pp, col) {
  const connected = list(pp.library.connected).map((l) => ({ id: l.id, name: l.name }));
  let available = [];
  let error;
  try {
    available = list(await pp.library.availableLibraries()).map((l) => ({ id: l.id, name: l.name }));
  } catch (e) {
    error = errText(e);
  }
  for (const l of connected) col.field(l);
  col.field('|');
  for (const l of available) col.field(l);
  return { count: connected.length, extra: { available: available.length }, value: { connected, available }, ...(error ? { error } : {}) };
}

/** One page, parents before children; stops at the node or time budget. */
function readScreens(pp, col, { pageId, maxNodes = 20000, budgetMs = 30000 }, now) {
  const page = pageById(pp, pageId);
  if (!page) throw new Error('page not found');
  const start = now();
  let count = 0;
  let truncated;
  const stack = list(page.root?.children).reverse().map((shape) => ({ shape, depth: 0 }));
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
      r = { source, part, count: 0, ms: now() - t0, hash: '', error: errText(e) };
    }
    rows.push(r);
  };
  for (const source of sources) {
    for (const part of parts) {
      await row(source, part, (col) => {
        const lib = source === 'local' ? pp.library.local : list(pp.library.connected).find((l) => l.id === source);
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
  const libs = where === 'connected' ? list(pp.library.connected) : [pp.library.local];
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

async function findThread(pp, pageId, seq) {
  const page = pageById(pp, pageId);
  if (!page) return {};
  const threads = list(await page.findCommentThreads({ onlyYours: false, showResolved: true }));
  return { page, thread: threads.find((t) => t.seqNumber === seq) };
}

async function cleanup(pp, payload, now) {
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
  for (const { pageId, seq } of threads) {
    await step(async () => {
      const { page, thread } = await findThread(pp, pageId, seq);
      if (!thread) return;
      const first = list(await thread.findComments())[0];
      if (ownThread(pp, thread, first?.content)) await page.removeCommentThread(thread);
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
  for (const { pageId, seq } of threads) {
    await step(async () => {
      const { thread } = await findThread(pp, pageId, seq);
      if (!thread) return;
      const first = list(await thread.findComments())[0];
      stays('comment thread', seq, ownThread(pp, thread, first?.content) ? undefined : 'not ours');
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

/** Never throws: an unknown type or a thrown error becomes { success:false, message }. */
export async function handleSrs23Probe(type, payload, pp, now = Date.now) {
  try {
    const input = payload ?? {};
    if (type === SRS23_PROBE.SIGNALS) return await signals(pp, input, now);
    if (type === SRS23_PROBE.READ) return await read(pp, input, now);
    if (type === SRS23_PROBE.MARKERS) return markers(pp, input, now);
    if (type === SRS23_PROBE.CLEANUP) return await cleanup(pp, input, now);
    return { success: false, message: `unknown command: ${type}` };
  } catch (e) {
    return { success: false, message: errText(e) };
  }
}
