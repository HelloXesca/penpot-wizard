// SRS-15 FR-7.3, FR-8.1, NFR-8: what the beauty check keeps in the browser, per file. Only keys
// that start with "beautyLint:" are ever written or removed, so conversations are never pushed out.
//
// beautyLint:file:<fileId>  { v, at, ignored, dismissed, seen, counts, scores }  (arrays: oldest first)
// beautyLint:total          { v, counts }
// Sizes are counted in characters of the stored JSON, as SRS-8 does for skills.
const PREFIX = 'beautyLint:';
const fileKey = (id) => `${PREFIX}file:${id}`;
const TOTAL_KEY = `${PREFIX}total`;

export const CAPS = Object.freeze({ ignored: 500, dismissed: 500, seen: 1000, lints: 200, fileChars: 200_000, totalChars: 1_000_000 });

const store = (s) => s ?? globalThis.localStorage ?? null;

export const emptyFile = () => ({ v: 1, at: 0, ignored: [], dismissed: [], seen: [], counts: {}, scores: [] });

const arr = (x) => (Array.isArray(x) ? x : []);

export function loadFile(fileId, storage) {
  const st = store(storage);
  if (!st || !fileId) return emptyFile();
  try {
    const raw = st.getItem(fileKey(fileId));
    if (!raw) return emptyFile();
    const v = JSON.parse(raw);
    if (!v || typeof v !== 'object') return emptyFile();
    return {
      v: 1,
      at: Number(v.at) || 0,
      ignored: arr(v.ignored),
      dismissed: arr(v.dismissed),
      seen: arr(v.seen),
      counts: v.counts && typeof v.counts === 'object' ? v.counts : {},
      scores: arr(v.scores),
    };
  } catch {
    return emptyFile();
  }
}

const tail = (a, n) => (a.length > n ? a.slice(a.length - n) : a);
const size = (state) => JSON.stringify(state).length;

/** Trims a file's state to the per-file budget, in the stated order. Returns { state, dropped }. */
export function trimFile(state) {
  const dropped = { scores: 0, seen: 0, ignored: 0, dismissed: 0 };
  const s = { ...state };
  const cut = (k, n) => {
    if (s[k].length > n) { dropped[k] += s[k].length - n; s[k] = tail(s[k], n); }
  };
  cut('ignored', CAPS.ignored);
  cut('dismissed', CAPS.dismissed);
  cut('seen', CAPS.seen);
  cut('scores', CAPS.lints);
  for (const k of ['scores', 'seen', 'ignored', 'dismissed']) {
    while (size(s) > CAPS.fileChars && s[k].length) {
      const n = Math.max(1, Math.floor(s[k].length / 10));
      dropped[k] += n;
      s[k] = s[k].slice(n);
    }
  }
  return { state: s, dropped };
}

function beautyKeys(st) {
  const keys = [];
  for (let i = 0; i < (st.length ?? 0); i++) {
    const k = st.key(i);
    if (k && k.startsWith(PREFIX)) keys.push(k);
  }
  return keys;
}

/** The files this browser keeps, with their size in characters and last write time. */
export function storageUse(storage) {
  const st = store(storage);
  if (!st) return { files: [], total: 0 };
  const files = [];
  let total = 0;
  for (const k of beautyKeys(st)) {
    const raw = st.getItem(k) ?? '';
    total += raw.length;
    if (k.startsWith(`${PREFIX}file:`)) {
      let at = 0;
      try { at = JSON.parse(raw).at || 0; } catch { /* unreadable: oldest */ }
      files.push({ fileId: k.slice(`${PREFIX}file:`.length), chars: raw.length, at });
    }
  }
  return { files, total };
}

function enforceTotal(st, currentId) {
  let { files, total } = storageUse(st);
  if (total <= CAPS.totalChars) return;
  const others = files.filter((f) => f.fileId !== currentId).sort((a, b) => a.at - b.at);
  const rewrite = (id, fn) => {
    const s = loadFile(id, st);
    fn(s);
    try { st.setItem(fileKey(id), JSON.stringify(s)); } catch { /* keep going */ }
  };
  for (const stage of ['scores', 'seen', 'file']) {
    for (const f of others) {
      if (total <= CAPS.totalChars) return;
      if (stage === 'file') st.removeItem(fileKey(f.fileId));
      else rewrite(f.fileId, (s) => { s[stage] = []; });
      total = storageUse(st).total;
    }
  }
  // the current file goes last: its scores, then its oldest seen keys
  if (total > CAPS.totalChars) {
    const s = loadFile(currentId, st);
    s.scores = [];
    try { st.setItem(fileKey(currentId), JSON.stringify(s)); } catch { /* ignore */ }
  }
}

/** @returns {{ ok: boolean, dropped: object }} never throws */
export function saveFile(fileId, state, storage) {
  const st = store(storage);
  if (!st || !fileId) return { ok: true, dropped: {}, memoryOnly: true };
  const { state: trimmed, dropped } = trimFile({ ...emptyFile(), ...state });
  const write = (s) => st.setItem(fileKey(fileId), JSON.stringify({ ...s, v: 1, at: Date.now() }));
  try {
    write(trimmed);
  } catch {
    try {
      dropped.scores += trimmed.scores.length;
      write({ ...trimmed, scores: [] });
    } catch {
      return { ok: false, dropped };
    }
  }
  try { enforceTotal(st, fileId); } catch { /* the file itself was saved */ }
  return { ok: true, dropped };
}

export function loadTotals(storage) {
  const st = store(storage);
  if (!st) return {};
  try {
    const v = JSON.parse(st.getItem(TOTAL_KEY) ?? 'null');
    return v?.counts && typeof v.counts === 'object' ? v.counts : {};
  } catch {
    return {};
  }
}

export function saveTotals(counts, storage) {
  const st = store(storage);
  if (!st) return false;
  try {
    st.setItem(TOTAL_KEY, JSON.stringify({ v: 1, counts }));
    return true;
  } catch {
    return false;
  }
}

/** FR-8.2 Reset: counts, seen keys and scores of every file and the totals. Ignores and dismissals stay. */
export function clearLog(storage) {
  const st = store(storage);
  if (!st) return;
  for (const k of beautyKeys(st)) {
    if (k === TOTAL_KEY) { st.removeItem(k); continue; }
    if (!k.startsWith(`${PREFIX}file:`)) continue;
    const id = k.slice(`${PREFIX}file:`.length);
    const s = loadFile(id, st);
    s.counts = {}; s.seen = []; s.scores = [];
    try { st.setItem(k, JSON.stringify(s)); } catch { /* ignore */ }
  }
}
