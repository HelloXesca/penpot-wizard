/**
 * SRS-23 FR-1.10: the part of project search that runs inside Penpot. Reads the reusable assets of
 * the open file and sends them to the panel in one message. Read only (FR-1.2). Plugin realm (SES):
 * no forbidden tokens, no timers, Date.now() only.
 */
export const MAX_ITEMS_PER_PART = 20000;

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
function everyComponent(lib) {
  const out = new Map();
  for (const c of need(lib?.components, 'components')) {
    if (out.size > MAX_ITEMS_PER_PART) break;
    if (isVariant(c)) for (const v of need(c.variants?.variantComponents(), 'variants')) if (!out.has(v.id)) out.set(v.id, v);
    if (!out.has(c.id)) out.set(c.id, c);
  }
  return [...out.values()];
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

const typographyOf = (t) => ({ id: t.id, path: text(t.path), name: text(t.name), fontFamily: text(t.fontFamily), fontSize: text(t.fontSize) });

function allTokens(lib) {
  const out = [];
  for (const set of need(lib?.tokens?.sets, 'token sets')) {
    const setName = text(set.name);
    for (const t of need(set.tokens, 'tokens')) {
      if (out.length > MAX_ITEMS_PER_PART) return out;
      const value = t.value;
      out.push({ set: setName, id: t.id, name: text(t.name), type: text(t.type), value: typeof value === 'string' ? value : JSON.stringify(value) });
    }
  }
  return out;
}

const READERS = {
  components: (lib) => everyComponent(lib).map(componentOf),
  colors: (lib) => need(lib?.colors, 'colors').slice(0, MAX_ITEMS_PER_PART + 1).map(colorOf),
  typographies: (lib) => need(lib?.typographies, 'typographies').slice(0, MAX_ITEMS_PER_PART + 1).map(typographyOf),
  tokens: allTokens,
};

export function handleReadProjectAssets(_payload, pp = globalThis.penpot) {
  const started = Date.now();
  const file = pp?.currentFile;
  const parts = {};
  const truncated = [];
  // Read before the content, so a change made meanwhile shows as a newer number (FR-2.9).
  const info = file ? { id: file.id, name: text(file.name), revn: file.revn } : { id: '', name: '', revn: null };
  for (const [part, read] of Object.entries(READERS)) {
    try {
      const items = file ? read(pp.library.local) : [];
      if (items.length > MAX_ITEMS_PER_PART) {
        items.length = MAX_ITEMS_PER_PART;
        truncated.push(part);
      }
      parts[part] = { items };
    } catch (e) {
      parts[part] = { error: errText(e) };
    }
  }
  return { success: true, message: 'Project assets read', payload: { file: info, parts, truncated, ms: Date.now() - started } };
}
