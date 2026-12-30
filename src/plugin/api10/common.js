// Shared helpers for SRS-10 plugin handlers. Plugin realm (SES): no forbidden tokens, no
// performance.*, Date.now() only.

export const errorText = (err) => (err instanceof Error ? err.message : String(err));

/** FR-1.1 result shape. */
export const ok = (message, payload = {}) => ({ success: true, message, payload });

export const fail = (message, payload = {}) => ({
  success: false,
  message,
  payload: { error: message, ...payload },
});

/** FR-1.8: the read-back did not match what the tool wrote. */
export const notApplied = (what, payload = {}) =>
  fail(`Penpot did not apply ${what}.`, { readBack: true, ...payload });

export const pp = () => globalThis.penpot;

/** SRS-10 FR-3.2: connected libraries without the open file, which Penpot can list too. */
export const connectedLibraries = () => {
  const lib = pp()?.library;
  const own = lib?.local?.id;
  return Array.from(lib?.connected ?? []).filter((l) => l && l.id !== own);
};

/**
 * SRS-10 FR-3.7, FR-4.6: the refusal for a name that is empty, blank or ends in "/", or null.
 * Penpot cannot save a file with such a name.
 */
export const nameProblem = (name, what) => (typeof name === 'string' && name.split('/').pop().trim()
  ? null
  : `${what}: a name is required. Give a name that is not empty, for example "Button / Primary".`);

export const pagesOf = () => {
  const file = pp()?.currentFile;
  return Array.from(file?.pages ?? []);
};

export const pageById = (pageId) => pagesOf().find((p) => p.id === pageId) ?? null;

/**
 * FR-2.7: find a shape on any page, current page first. Returns { shape, page } or null.
 * Reads of shapes on other pages work (Spike S-2).
 */
export function findShapeAnywhere(shapeId) {
  if (!shapeId) return null;
  const current = pp()?.currentPage;
  const here = current?.getShapeById(shapeId);
  if (here) return { shape: here, page: current };
  for (const page of pagesOf()) {
    if (current && page.id === current.id) continue;
    const shape = page.getShapeById?.(shapeId);
    if (shape) return { shape, page };
  }
  return null;
}

/** A shape on the current page, or an error message naming where it is. */
export function shapeOnCurrentPage(shapeId) {
  const current = pp()?.currentPage;
  const shape = current?.getShapeById(shapeId);
  if (shape) return { shape };
  const found = findShapeAnywhere(shapeId);
  if (found) {
    return {
      error: `Shape "${found.shape.name}" is on page "${found.page.name}". Call open-page first, or ask the user to open it.`,
      elsewhere: found.page,
    };
  }
  return { error: `Shape ${shapeId} not found.`, notFound: true };
}

/** FR-1.4: cap a read list; returns { items, truncated, total }. */
export function capList(list, limit = 200) {
  const arr = Array.from(list ?? []);
  const n = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 200;
  return arr.length > n
    ? { items: arr.slice(0, n), truncated: true, total: arr.length }
    : { items: arr, truncated: false, total: arr.length };
}

export const brief = (shape) => (shape ? { id: shape.id, name: shape.name, type: shape.type } : null);

/** Case-insensitive close matches for "not found" messages (FR-1.6). */
export function closeMatches(name, candidates, max = 5) {
  const q = String(name ?? '').toLowerCase().trim();
  if (!q) return [];
  const words = q.split(/\s+/);
  const scored = [];
  for (const c of new Set(candidates)) {
    const l = String(c).toLowerCase();
    let score = 0;
    if (l === q) score = 100;
    else if (l.startsWith(q) || q.startsWith(l)) score = 50;
    else if (l.includes(q) || q.includes(l)) score = 30;
    else score = words.filter((w) => w && l.includes(w)).length * 10;
    if (score > 0) scored.push([score, c]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, max).map(([, c]) => c);
}

/** Hex colour check and normalisation (#RGB, #RRGGBB) to upper-case #RRGGBB. */
export function normalizeHex(value) {
  const s = String(value ?? '').trim();
  const m3 = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(s);
  if (m3) return ('#' + m3[1] + m3[1] + m3[2] + m3[2] + m3[3] + m3[3]).toUpperCase();
  const m6 = /^#?([0-9a-f]{6})$/i.exec(s);
  return m6 ? ('#' + m6[1]).toUpperCase() : null;
}

/** "a / b / c" path helpers: Penpot stores path and name separately. */
export const joinPath = (...parts) => parts.map((p) => String(p ?? '').trim()).filter(Boolean).join(' / ');
