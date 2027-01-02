// SRS-10 FR-4 (design-system composites) and FR-11.1 (get-colors). Quint guards G_PREFLIGHT,
// G_ROLLBACK, G_REPORT (runComposite) and G_READ_BACK.
import { asMade } from './ownShapes';
import { API10_QUERY_TYPES as Q } from './queryTypes';
import { capList, fail, findShapeAnywhere, normalizeHex, ok, pageById, pp } from './common';
import { runComposite } from './composite';
import { inSlices, tokenKeeper } from './recolourSteps';
import { mergePalette, proposeColorNames } from './colorMath';
import {
  colorProblems,
  colorSummary,
  duplicateProblems,
  findLibraryColor,
  joinPrefix,
  typographyProblems,
  typographySummary,
  upsertColor,
  upsertTypography,
} from './library';
import { API_TOKEN_TYPES, TOKEN_NAME_PATTERN } from '@/types/tokensTypes';

export const MAX_SCOPE_SHAPES = 2000;
export const DESTRUCTIVE_SHAPE_COUNT = 50;
const LIMITS = { colors: 100, typographies: 50, tokenSets: 20, tokensPerSet: 300, themes: 20 };

// ---------- scope (FR-4.5) ----------

export function walkShapes(shapes, fn) {
  const go = (s) => {
    fn(s);
    for (const c of Array.from(s.children ?? [])) go(c);
  };
  for (const s of shapes) go(s);
}

/**
 * Resolves { shapeIds } | { pageId } | { selection: true } to top-level shapes. Default: the open
 * page. For writes every shape must be on the open page (Penpot ignores other pages, S-2).
 * Returns { shapes, page, count, label } or { error }.
 */
export function resolveScope(scope, { write = false } = {}) {
  const { shapeIds, pageId, selection } = scope ?? {};
  // SRS-10 FR-4.5: a scope that is given and names nothing is refused, not read as "the whole page"
  if (scope != null) {
    const unknown = Object.keys(scope).filter((k) => !['shapeIds', 'pageId', 'selection'].includes(k));
    if (unknown.length) return { error: `Unknown scope key ${unknown.map((k) => `"${k}"`).join(', ')}: scope takes shapeIds, pageId or selection.` };
    if (!selection && !pageId && !shapeIds?.length) return { error: 'The scope names nothing. Give shapeIds, pageId or selection: true, or leave scope out for the open page.' };
  }
  const current = pp()?.currentPage;
  if (!current) return { error: 'No page is open.' };
  let shapes;
  let page = current;
  let label;
  if (selection) {
    shapes = Array.from(pp().selection ?? []);
    if (!shapes.length) return { error: 'Nothing is selected. Ask the user to select shapes, or pass shapeIds or pageId.' };
    label = `${shapes.length} selected shape(s)`;
  } else if (Array.isArray(shapeIds) && shapeIds.length) {
    shapes = [];
    const problems = [];
    for (const id of shapeIds) {
      const found = findShapeAnywhere(id);
      if (!found) problems.push(`Shape ${id} not found.`);
      else if (write && found.page.id !== current.id) {
        problems.push(`Shape "${found.shape.name}" is on page "${found.page.name}". Call open-page first, or ask the user to open it.`);
      } else shapes.push(found.shape);
    }
    if (problems.length) return { error: problems.join(' ') };
    label = `${shapes.length} shape(s)`;
  } else {
    if (pageId) {
      page = pageById(pageId);
      if (!page) return { error: `Page ${pageId} not found. Use get-pages to list pages.` };
      if (write && page.id !== current.id) return { error: `Page "${page.name}" is not open. Call open-page first, or ask the user to open it.` };
    }
    shapes = Array.from(page.root?.children ?? []);
    label = `page "${page.name}"`;
  }
  let count = 0;
  walkShapes(shapes, () => { count += 1; });
  if (count > MAX_SCOPE_SHAPES) return { error: `The scope has ${count} shapes; the limit is ${MAX_SCOPE_SHAPES}. Pass fewer shapeIds or a smaller page.` };
  return { shapes, page, count, label };
}

/** Colours in use (FR-11.1), from Penpot's shapesColors. */
function colorsInScope(shapes) {
  return Array.from(pp().shapesColors(shapes) ?? []).map((e) => ({
    color: e.color ? normalizeHex(e.color) ?? e.color : null,
    opacity: e.opacity ?? 1,
    gradient: e.gradient ?? null,
    libraryColorId: e.id ?? e.refId ?? null,
    libraryId: e.fileId ?? e.refFile ?? null,
    shapesInfo: Array.from(e.shapesInfo ?? []).map((i) => ({ property: i.property, index: i.index ?? 0, shapeId: i.shapeId })),
  }));
}

const uniqueShapeIds = (entries) => [...new Set(entries.flatMap((e) => e.shapesInfo.map((i) => i.shapeId)))];

// ---------- get-colors (FR-11.1) ----------

export function handleGetColors(payload) {
  const { scope, limit = 200 } = payload ?? {};
  const r = resolveScope(scope);
  if (r.error) return fail(r.error);
  const entries = colorsInScope(r.shapes).map((e) => {
    const ids = uniqueShapeIds([e]);
    return {
      ...(e.color ? { color: e.color } : {}),
      opacity: e.opacity,
      ...(e.gradient ? { gradient: true } : {}),
      ...(e.libraryColorId ? { libraryColorId: e.libraryColorId, libraryId: e.libraryId } : {}),
      uses: e.shapesInfo.length,
      shapeCount: ids.length,
      exampleShapeIds: ids.slice(0, 10),
      properties: [...new Set(e.shapesInfo.map((i) => i.property))],
    };
  }).sort((a, b) => b.uses - a.uses);
  const capped = capList(entries, limit);
  return ok(`Found ${capped.total} colour(s) in ${r.label}.`, {
    colors: capped.items,
    ...(capped.truncated ? { truncated: true, total: capped.total } : {}),
  });
}

// ---------- extract-design-system (FR-4.2) ----------

const countInto = (map, key, shapeId, extra) => {
  if (!map.has(key)) map.set(key, { ...extra, uses: 0, shapeIds: [] });
  const e = map.get(key);
  e.uses += 1;
  if (e.shapeIds.length < 10 && !e.shapeIds.includes(shapeId)) e.shapeIds.push(shapeId);
};

const sortedValues = (map, minUses) => [...map.values()].filter((e) => e.uses >= minUses).sort((a, b) => b.uses - a.uses);

export function handleExtractDesignSystem(payload) {
  const { scope, mergeDistance = 2, minUses = 1 } = payload ?? {};
  const r = resolveScope(scope);
  if (r.error) return fail(r.error);

  // palette: raw (unlinked) and linked solid colours, merged by ΔE2000
  const byHex = new Map();
  const linked = new Map();
  for (const e of colorsInScope(r.shapes)) {
    if (!e.color || e.gradient) continue;
    const ids = uniqueShapeIds([e]);
    if (!byHex.has(e.color)) byHex.set(e.color, { color: e.color, uses: 0, shapeIds: [] });
    const entry = byHex.get(e.color);
    entry.uses += e.shapesInfo.length;
    entry.shapeIds = [...new Set([...entry.shapeIds, ...ids])];
    if (e.libraryColorId) linked.set(e.color, e.libraryColorId);
  }
  const merged = mergePalette([...byHex.values()], mergeDistance).filter((c) => c.uses >= minUses);
  const names = proposeColorNames(merged.map((c) => c.color));
  const palette = merged.slice(0, 100).map((c, i) => ({
    color: c.color,
    uses: c.uses,
    exampleShapeIds: c.shapeIds.slice(0, 10),
    ...(c.merged.length ? { mergedFrom: c.merged } : {}),
    ...(linked.has(c.color) ? { libraryColorId: linked.get(c.color) } : {}),
    proposedName: names[i],
  }));

  const text = new Map();
  const spacing = new Map();
  const radii = new Map();
  walkShapes(r.shapes, (s) => {
    if (s.type === 'text') {
      const vals = [s.fontFamily, s.fontSize, s.fontWeight, s.lineHeight];
      if (!vals.includes('mixed') && s.fontFamily) {
        countInto(text, vals.join('|'), s.id, { fontFamily: s.fontFamily, fontSize: String(s.fontSize), fontWeight: String(s.fontWeight ?? ''), lineHeight: String(s.lineHeight ?? '') });
      }
    }
    for (const layout of [s.flex, s.grid]) {
      if (!layout) continue;
      for (const key of ['rowGap', 'columnGap', 'topPadding', 'rightPadding', 'bottomPadding', 'leftPadding']) {
        const v = Number(layout[key]);
        if (v > 0) countInto(spacing, String(v), s.id, { value: v });
      }
    }
    const rv = Number(s.borderRadius);
    if (rv > 0) countInto(radii, String(rv), s.id, { value: rv });
  });

  const textStyles = sortedValues(text, minUses).slice(0, 50).map(({ shapeIds, ...t }) => ({ ...t, exampleShapeIds: shapeIds, proposedName: `text.${t.fontSize}` }));
  const toScale = (map, prefix) => sortedValues(map, minUses).slice(0, 50)
    .map(({ shapeIds, ...v }) => ({ ...v, exampleShapeIds: shapeIds, proposedName: `${prefix}.${v.value}` }));

  return ok(`Extracted ${palette.length} colour(s), ${textStyles.length} text style(s) from ${r.label}.`, {
    palette,
    textStyles,
    spacing: toScale(spacing, 'space'),
    radii: toScale(radii, 'radius'),
    shapesScanned: r.count,
  });
}

// ---------- shared colour rewrites (FR-4.3, FR-4.4, Spike S-6) ----------

const FILL_COLOR_KEYS = ['fillColor', 'fillOpacity', 'fillColorRefId', 'fillColorRefFile'];
const STROKE_COLOR_KEYS = ['strokeColor', 'strokeOpacity', 'strokeColorRefId', 'strokeColorRefFile'];

const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj?.[k] !== undefined).map((k) => [k, obj[k]]));

function linkFill(old, libColor) {
  const { fillColorGradient: _g, fillColorRefId: _i, fillColorRefFile: _f, ...rest } = old ?? {};
  return { ...rest, ...pick(libColor.asFill(), FILL_COLOR_KEYS) };
}
function linkStroke(old, libColor) {
  const { strokeColorGradient: _g, strokeColorRefId: _i, strokeColorRefFile: _f, ...rest } = old ?? {};
  return { ...rest, ...pick(libColor.asStroke(), STROKE_COLOR_KEYS) };
}
function rawFill(old, hex) {
  const { fillColorGradient: _g, fillColorRefId: _i, fillColorRefFile: _f, ...rest } = old ?? {};
  return { ...rest, fillColor: hex, fillOpacity: old?.fillOpacity ?? 1 };
}
function rawStroke(old, hex) {
  const { strokeColorGradient: _g, strokeColorRefId: _i, strokeColorRefFile: _f, ...rest } = old ?? {};
  return { ...rest, strokeColor: hex, strokeOpacity: old?.strokeOpacity ?? 1 };
}

/** Whether the paint still is what the entry was read from: between two shapes the user may have changed it. */
function stillHolds(paint, property, entry) {
  const value = (k) => paint[`${property}${k}`];
  return (value('ColorRefId') ?? null) === entry.libraryColorId
    && Math.abs((value('Opacity') ?? 1) - entry.opacity) < 0.005
    && (entry.gradient ? !!value('ColorGradient') : !value('ColorGradient') && (!entry.color || normalizeHex(value('Color')) === entry.color));
}

/**
 * Whether the paint is one of the entry's that is linked to a library that is gone: Penpot lists it without its link,
 * as a raw colour.
 */
function orphaned(paint, property, entry) {
  const file = paint[`${property}ColorRefFile`];
  if (entry.libraryColorId || !file) return false;
  const { local, connected } = pp().library;
  return ![local, ...Array.from(connected ?? [])].some((l) => l?.id === file)
    && stillHolds({ ...paint, [`${property}ColorRefId`]: null }, property, entry);
}

/** How see-through a fill or stroke is: one value, or one for each stop of its gradient. */
function opacities(paint, property) {
  const all = paint[`${property}Opacity`] ?? 1;
  return paint[`${property}ColorGradient`]?.stops?.map((s) => (s.opacity ?? 1) * all) ?? [all];
}

// SRS-10 FR-4.4: the opacity of a fill, stroke or stop never changes silently. A link to a library colour brings the
// colour's own opacity, and Penpot sets it again when the colour is edited, so a paint with another one is left.
const sameOpacity = (before, after, property) => opacities(before, property)
  .every((a) => opacities(after, property).every((b) => Math.abs(a - b) < 0.005));

const OTHER_OPACITY = 'its opacity would change';
const CANNOT_CHANGE = 'this colour property cannot be changed by the tool';
const CHANGED_MEANWHILE = 'its colour was changed while the tool ran';
const ORPHANED = 'it is linked to a library that is not connected';
const opacitySentence = (skipped) => {
  const n = skipped.filter((s) => s.reason === OTHER_OPACITY).length;
  return n ? `${n} fill(s) or stroke(s) were not changed: their opacity is not that of the new colour, and it would change.` : '';
};

/**
 * SRS-10 FR-4.4: Penpot lists the fills of a text as "content", numbered inside one stretch of the text, so they are
 * found by their colour and not by that number. Writes each stretch that holds one of the entries and reads it back;
 * the other fills and stretches stay. Returns { written: entries, skipped: [[entry, reason]] }.
 */
function rewriteText(shape, entries, { fill, check }, reread) {
  const whole = shape.fills !== 'mixed';
  if (!whole && typeof shape.getRange !== 'function') return { written: [], skipped: entries.map((e) => [e, CANNOT_CHANGE]) };
  const found = new Set();
  const seeThrough = new Set();
  const orphans = new Set();
  const written = new Set();
  const writes = [];
  for (const run of whole ? [{ fills: shape.fills }] : textRuns(shape)) {
    const fills = Array.from(run.fills ?? []).map((f) => ({ ...f }));
    const here = [];
    for (const [index, paint] of fills.entries()) {
      // Penpot lists a fill without an opacity and one with opacity 1 apart, and a fill is both
      const matches = entries.filter((e) => stillHolds(paint, 'fill', e));
      const gone = matches.length ? [] : entries.filter((e) => orphaned(paint, 'fill', e));
      for (const e of [...matches, ...gone]) found.add(e);
      if (gone.length) orphans.add(gone[0]);
      const entry = matches[0];
      if (!entry) continue;
      const next = fill(paint, entry);
      if (!sameOpacity(paint, next, 'fill')) {
        seeThrough.add(entry);
        continue;
      }
      fills[index] = next;
      here.push({ index, entry });
      for (const e of matches) written.add(e);
    }
    if (!here.length) continue;
    if (whole) shape.fills = fills;
    else shape.getRange(run.start, run.end).fills = fills;
    writes.push({ run, here });
  }
  const after = writes.length ? reread() : null;
  for (const { run, here } of writes) {
    const now = whole ? after.fills : after.getRange(run.start, run.end).fills;
    if (!here.every(({ index, entry }) => now?.[index] && check(now[index], 'fill', entry))) {
      throw new Error(`Penpot did not apply the colour change to "${shape.name}"`);
    }
  }
  return {
    written: [...written],
    skipped: [
      ...entries.filter((e) => !found.has(e)).map((e) => [e, CHANGED_MEANWHILE]),
      ...[...orphans].map((e) => [e, ORPHANED]),
      ...[...seeThrough].map((e) => [e, OTHER_OPACITY]),
    ],
  };
}

/**
 * Rewrites the fills and strokes named by shapesColors entries (property, index), shape by shape,
 * and reads them back. `fill`, `stroke` and `check` also get the entry. Returns { changedShapeIds, written:
 * [{ shapeId, entry }], skipped, left }. Throws when Penpot did not apply it. `next` is
 * asked before each shape (false: stop, `left` counts the rest), `wrote` is told what was written.
 */
async function rewriteEntries(entries, { fill, stroke, check }, { next, wrote } = {}) {
  const page = pp().currentPage;
  const byShape = new Map();
  for (const e of entries) for (const i of e.shapesInfo) {
    if (!byShape.has(i.shapeId)) byShape.set(i.shapeId, []);
    // each place once: Penpot can list it more than once, as for two paragraphs of one colour. The index of a text's
    // fill counts inside one stretch, so two colours of a text can share it.
    const places = byShape.get(i.shapeId);
    const same = (p) => p.property === i.property && (i.property === 'content' ? p.entry === e : p.index === i.index);
    if (!places.some(same)) places.push({ ...i, entry: e });
  }
  const skipped = [];
  const changed = [];
  const done = [];
  let left = byShape.size;
  for (const [shapeId, infos] of byShape) {
    if (next && !(await next())) break;
    left -= 1;
    const shape = page.getShapeById(shapeId);
    if (!shape) {
      skipped.push({ shapeId, reason: 'not on the open page' });
      continue;
    }
    const fills = Array.isArray(shape.fills) ? Array.from(shape.fills).map((f) => ({ ...f })) : null;
    const strokes = Array.from(shape.strokes ?? []).map((s) => ({ ...s }));
    let touchedFills = false;
    let touchedStrokes = false;
    const tokens = wrote ? { ...(shape.tokens ?? {}) } : null;
    const written = [];
    const of = ({ color, opacity }) => (color ? { color, opacity } : {});
    const skip = (i, reason) => skipped.push({ shapeId, name: shape.name, property: i.property, ...of(i.entry), reason });
    for (const i of infos.filter((x) => x.property !== 'content')) {
      const paint = i.property === 'fill' ? fills?.[i.index] : i.property === 'stroke' ? strokes[i.index] : null;
      if (!paint) {
        skip(i, CANNOT_CHANGE);
        continue;
      }
      if (!stillHolds(paint, i.property, i.entry)) {
        skip(i, orphaned(paint, i.property, i.entry) ? ORPHANED : CHANGED_MEANWHILE);
        continue;
      }
      const next = (i.property === 'fill' ? fill : stroke)(paint, i.entry);
      if (!sameOpacity(paint, next, i.property)) {
        skip(i, OTHER_OPACITY);
        continue;
      }
      written.push(i);
      if (i.property === 'fill') {
        fills[i.index] = next;
        touchedFills = true;
      } else {
        strokes[i.index] = next;
        touchedStrokes = true;
      }
    }
    if (touchedFills) shape.fills = fills;
    if (touchedStrokes) shape.strokes = strokes;
    const content = infos.filter((x) => x.property === 'content').map((x) => x.entry);
    const text = content.length ? rewriteText(shape, content, { fill, check }, () => page.getShapeById(shapeId)) : null;
    for (const [entry, reason] of text?.skipped ?? []) skip({ property: 'fill', entry }, reason);
    const inText = text?.written ?? [];
    if (touchedFills || touchedStrokes || inText.length) {
      const after = page.getShapeById(shapeId);
      for (const i of written) {
        const item = i.property === 'fill' ? (Array.isArray(after.fills) ? after.fills[i.index] : null) : after.strokes?.[i.index];
        if (item !== undefined && !check(item, i.property, i.entry)) throw new Error(`Penpot did not apply the colour change to "${shape.name}"`);
      }
      changed.push(shapeId);
      done.push(...[...written.map((i) => i.entry), ...inText].map((entry) => ({ shapeId, entry })));
      wrote?.(after, tokens, { fills: touchedFills || inText.length > 0, strokes: touchedStrokes });
    }
  }
  return { changedShapeIds: changed, written: done, skipped, left };
}

const linkCheck = (libColor) => (item, prop) => (prop === 'fill' ? item.fillColorRefId : item.strokeColorRefId) === libColor.id;
const rawCheck = (hex) => (item, prop) => normalizeHex(prop === 'fill' ? item.fillColor : item.strokeColor) === hex
  && !(prop === 'fill' ? item.fillColorRefId : item.strokeColorRefId);

async function checkpointIfMany(ctx, count, operation) {
  if (count <= DESTRUCTIVE_SHAPE_COUNT) return null;
  const ck = await ctx?.ensureCheckpoint?.(operation);
  if (ck && !ck.ok) return fail(ck.message, { checkpointFailed: true });
  return null;
}

/** { hex } or { libraryColorId, libraryId? } -> { hex } | { libColor } | { error } */
function colorRef(ref, label) {
  if (!ref || typeof ref !== 'object') return { error: `${label} is required.` };
  if (ref.libraryColorId) {
    const libColor = findLibraryColor(ref.libraryColorId, ref.libraryId);
    return libColor ? { libColor } : { error: `${label}: library colour ${ref.libraryColorId} not found. Use get-library to list colours.` };
  }
  const hex = normalizeHex(ref.hex);
  return hex ? { hex } : { error: `${label}: "${ref.hex ?? ''}" is not a hex colour such as #1E66F5.` };
}

const entriesMatching = (entries, from) => entries.filter((e) => (from.libColor
  ? e.libraryColorId === from.libColor.id
  : !e.libraryColorId && !e.gradient && e.color === from.hex));

// ---------- hex to hex ----------
// Written here and not with penpot.replaceColor: that also turns a stroke's unset alignment into "inner" and its
// style into "solid" (a dashed line moves half a width inwards), and misses a fill without an opacity (SRS-37 U-5).
// Only the colour changes; every other value stays as it was, also an unset one.

/** The paints with `from` written as `to`, or null when none holds it. Colours linked to the library are left. */
function recoloured(paints, from, to) {
  const is = (color) => !!color && normalizeHex(color) === from;
  const stops = (gradient) => (gradient?.stops?.some((s) => is(s.color))
    ? { ...gradient, stops: gradient.stops.map((s) => (is(s.color) ? { ...s, color: to } : s)) }
    : null);
  const solidOrGradient = (paint, color, gradient) => {
    if (is(paint[color])) return { ...paint, [color]: to };
    const next = stops(paint[gradient]);
    return next ? { ...paint, [gradient]: next } : paint;
  };
  const one = {
    fills: (f) => (f.fillColorRefId ? f : solidOrGradient(f, 'fillColor', 'fillColorGradient')),
    strokes: (s) => (s.strokeColorRefId ? s : solidOrGradient(s, 'strokeColor', 'strokeColorGradient')),
    shadows: (s) => {
      // Penpot hands out a new object at each read: read once, and compare with that one
      const { color } = s;
      if (!color || color.id || color.refId) return s;
      const next = solidOrGradient(color, 'color', 'gradient');
      return next === color ? s : { ...s, color: next };
    },
  };
  const list = Array.from(paints.items);
  const next = list.map(one[paints.kind]);
  return next.some((p, i) => p !== list[i]) ? next : null;
}

/** The stretches of a text with the same fills: [{ start, end, fills }]. */
function textRuns(shape) {
  const runs = [];
  const length = String(shape.characters ?? '').length;
  for (let i = 0; i < length; i += 1) {
    const fills = shape.getRange(i, i + 1).fills;
    const key = JSON.stringify(fills);
    const last = runs[runs.length - 1];
    if (last && last.key === key) last.end = i + 1;
    else runs.push({ start: i, end: i + 1, fills, key });
  }
  return runs;
}

const COLOUR_KEYS = ['fillColor', 'strokeColor', 'fillColorGradient', 'strokeColorGradient'];

/**
 * The names of the values that the paint had and that are not as they were (image, width of a side ...).
 * The whole list is written back, so a paint that was not recoloured also keeps its colour and gradient.
 */
const lostValues = (before, after, recolouredOne) => Object.entries(before)
  .filter(([k, v]) => v !== null && v !== undefined && !(recolouredOne && COLOUR_KEYS.includes(k))
    && JSON.stringify(after?.[k]) !== JSON.stringify(v))
  .map(([k]) => k);

const gradients = (p) => JSON.stringify([p.fillColorGradient, p.strokeColorGradient, p.color?.gradient]);
const inGradient = (a, b) => gradients(a) !== gradients(b);

/**
 * Null when the shape does not hold the raw colour `from`; with `to`, writes it there. Else { gradient: it is in a
 * gradient stop, wrote: { fills, strokes }, tokens: those the shape had, lost(fresh shape): the names of other
 * values of the written fills and strokes that are gone }.
 * The stretches of a text with several fills are read only with `stretches`: they are read one character at a time.
 */
function recolourShape(shape, from, to, stretches) {
  let found = false;
  let gradient = false;
  const written = [];
  const wrote = {};
  const tokens = to ? { ...(shape.tokens ?? {}) } : {};
  const put = (kind, items, write, reread) => {
    if (!Array.isArray(items)) return;
    const list = Array.from(items);
    const next = recoloured({ kind, items: list }, from, to ?? from);
    if (!next) return;
    found = true;
    gradient ||= next.some((p, i) => p !== list[i] && inGradient(p, list[i]));
    if (!to) return;
    write(next);
    wrote[kind] = true;
    if (reread) written.push({ list, next, reread });
  };
  // a text with more than one fill says 'mixed': its stretches are read and written one by one
  if (shape.fills === 'mixed') {
    for (const run of stretches && typeof shape.getRange === 'function' ? textRuns(shape) : []) {
      put('fills', run.fills, (next) => { shape.getRange(run.start, run.end).fills = next; }, (s) => s.getRange(run.start, run.end).fills);
    }
  } else {
    put('fills', shape.fills, (next) => { shape.fills = next; }, (s) => s.fills);
  }
  put('strokes', shape.strokes, (next) => { shape.strokes = next; }, (s) => s.strokes);
  put('shadows', shape.shadows, (next) => { shape.shadows = next; });
  if (!found) return null;
  const lost = (fresh) => written.flatMap(({ list, next, reread }) => {
    const now = reread(fresh);
    return list.flatMap((p, i) => lostValues(p, now?.[i], next[i] !== p));
  });
  return { gradient, wrote, tokens, lost };
}

// ---------- replace-color (FR-4.4) ----------

export async function handleReplaceColor(payload, ctx) {
  const { scope, from: fromIn, to: toIn } = payload ?? {};
  const from = colorRef(fromIn, 'from');
  const to = colorRef(toIn, 'to');
  const problems = [from.error, to.error].filter(Boolean);
  if (problems.length) return fail(problems.join(' '), { problems });
  const r = resolveScope(scope, { write: true });
  if (r.error) return fail(r.error);

  const page = pp().currentPage;
  const colors = colorsInScope(r.shapes);
  const entries = entriesMatching(colors, from);
  const fromLabel = from.hex ?? `library colour "${from.libColor.name}"`;
  const toLabel = to.hex ?? `library colour "${to.libColor.name}"`;
  const steps = inSlices(page);
  const tokens = tokenKeeper();
  try {
    const hexToHex = !!(from.hex && to.hex);
    // hex to hex also changes gradient stops, which shapesColors lists as gradients and not by their colours
    const holders = [];
    // which texts with several fills are worth reading: those listed with the colour or with a gradient
    const listed = new Set(uniqueShapeIds([...entries, ...colors.filter((e) => e.gradient)]));
    if (hexToHex) {
      const all = [];
      walkShapes(r.shapes, (s) => all.push(s));
      // on another page the reading still works; the writing below stops
      for (const s of all) {
        await steps.next();
        if (recolourShape(s, from.hex, null, listed.has(s.id))) holders.push(s.id);
      }
    }
    const shapeIds = [...new Set([...holders, ...uniqueShapeIds(entries)])];
    if (!shapeIds.length) return ok(`No shape in ${r.label} uses ${fromLabel}. Nothing changed.`, { changedShapeIds: [], changed: 0 });

    const refused = await checkpointIfMany(ctx, shapeIds.length, 'replace-color');
    if (refused) return refused;

    const result = { changedShapeIds: [], skipped: [], gradientShapes: 0, left: 0 };
    const notApplied = [];
    const damaged = []; // the colour changed, but something else is gone
    const waiting = []; // shapes whose tokens are on the way back
    const judge = (shapeId, lost, gradient) => {
      if (lost.length) damaged.push({ shapeId, lost: [...new Set(lost)] });
      else {
        result.changedShapeIds.push(shapeId);
        if (gradient) result.gradientShapes += 1;
      }
    };
    if (hexToHex) {
      for (const [i, shapeId] of shapeIds.entries()) {
        if (!(await steps.next())) {
          result.left = shapeIds.length - i;
          break;
        }
        const shape = page.getShapeById(shapeId);
        if (!shape) {
          result.skipped.push({ shapeId, reason: 'not on the open page' });
          continue;
        }
        const done = recolourShape(shape, from.hex, to.hex, listed.has(shapeId));
        if (!done) {
          result.skipped.push({ shapeId, name: shape.name, reason: CANNOT_CHANGE });
          continue;
        }
        const fresh = page.getShapeById(shapeId);
        if (from.hex !== to.hex && recolourShape(fresh, from.hex, null, listed.has(shapeId))) notApplied.push(shapeId);
        else if (tokens.keep(fresh, done.tokens, done.wrote)) waiting.push({ shapeId, done });
        else judge(shapeId, done.lost(fresh), done.gradient);
      }
    } else {
      // replaceColor to a library colour does nothing (S-6): link each fill or stroke instead
      const ops = to.libColor
        ? { fill: (f) => linkFill(f, to.libColor), stroke: (s) => linkStroke(s, to.libColor), check: linkCheck(to.libColor) }
        : { fill: (f) => rawFill(f, to.hex), stroke: (s) => rawStroke(s, to.hex), check: rawCheck(to.hex) };
      const done = await rewriteEntries(entries, ops, {
        next: () => steps.next(),
        wrote: (shape, before, wrote) => {
          if (tokens.keep(shape, before, wrote)) waiting.push({ shapeId: shape.id });
          else judge(shape.id, [], false);
        },
      });
      result.skipped = done.skipped;
      result.left = done.left;
    }
    if (waiting.length) {
      steps.hold(); // the tokens arrive while nothing is written
      await tokens.settle();
      for (const { shapeId, done } of waiting) {
        await steps.next(); // reading only
        const now = page.getShapeById(shapeId);
        if (!now) result.skipped.push({ shapeId, reason: 'deleted while the tool ran' });
        else judge(shapeId, [...(done?.lost(now) ?? []), ...tokens.missing(shapeId)], done?.gradient);
      }
    }

    const changed = result.changedShapeIds.length;
    const unlinked = tokens.sentences();
    const extra = unlinked.length ? { unlinkedTokens: tokens.unlinked } : {};
    if (notApplied.length || damaged.length || result.left) {
      const names = [...new Set(damaged.flatMap((d) => d.lost))].join(', ');
      return fail([
        result.left && `The user opened another page, so replace-color stopped: ${result.left} shape(s) were not changed. Open page "${page.name}" and call it again.`,
        notApplied.length && `Penpot did not apply replacing ${fromLabel} on ${notApplied.length} shape(s).`,
        damaged.length && `The colour changed on ${damaged.length} shape(s), but another value was lost (${names}). Undo, or set it again.`,
        changed && `${changed} ${result.left ? '' : 'other '}shape(s) were changed.`,
        opacitySentence(result.skipped),
        ...unlinked,
      ].filter(Boolean).join(' '), {
        readBack: true,
        changed,
        changedShapeIds: result.changedShapeIds.slice(0, 200),
        shapeIds: [...notApplied, ...damaged.map((d) => d.shapeId)].slice(0, 200),
        ...(damaged.length ? { damaged: damaged.slice(0, 200) } : {}),
        ...(result.left ? { notChanged: result.left } : {}),
        ...extra,
        skipped: result.skipped,
      });
    }
    const gradients = result.gradientShapes;
    return ok([
      `Replaced ${fromLabel} with ${toLabel} on ${changed} shape(s) in ${r.label}.`,
      gradients && `${gradients} of them in a gradient.`,
      opacitySentence(result.skipped),
      result.skipped.some((s) => s.reason !== OTHER_OPACITY) && `${result.skipped.filter((s) => s.reason !== OTHER_OPACITY).length} skipped.`,
      ...unlinked,
    ].filter(Boolean).join(' '), {
      changed,
      changedShapeIds: result.changedShapeIds.slice(0, 200),
      ...(gradients ? { gradientShapes: gradients } : {}),
      ...extra,
      ...(result.skipped.length ? { skipped: result.skipped } : {}),
    });
  } finally {
    steps.end();
  }
}

// ---------- promote-to-library (FR-4.3) ----------

function textsMatching(shapes, spec) {
  const out = [];
  walkShapes(shapes, (s) => {
    if (s.type !== 'text') return;
    if (String(s.fontFamily).toLowerCase() !== String(spec.fontFamily).toLowerCase()) return;
    if (String(s.fontSize) !== String(spec.fontSize)) return;
    if (spec.fontWeight !== undefined && String(s.fontWeight) !== String(spec.fontWeight)) return;
    out.push(s);
  });
  return out;
}

export async function handlePromoteToLibrary(payload, ctx) {
  const { scope, colors = [], typographies = [], link = true, replaceExisting = false } = payload ?? {};
  const r = resolveScope(scope, { write: link });
  if (r.error) return fail(r.error);

  const colorPlans = colors.map((spec) => ({ spec, hex: normalizeHex(spec.color) }));
  const allEntries = colorsInScope(r.shapes);
  for (const p of colorPlans) p.entries = p.hex ? entriesMatching(allEntries, { hex: p.hex }) : [];
  const textPlans = typographies.map((spec) => ({ spec, texts: textsMatching(r.shapes, spec) }));
  const page = pp().currentPage;
  const changed = new Set(link ? [...colorPlans.flatMap((p) => uniqueShapeIds(p.entries)), ...textPlans.flatMap((p) => p.texts.map((t) => t.id))] : []);

  return runComposite({
    name: 'promote-to-library',
    preflight: () => [
      ...(colors.length + typographies.length === 0 ? ['Give at least one colour or typography to promote.'] : []),
      ...(colors.length > LIMITS.colors ? [`At most ${LIMITS.colors} colours per call.`] : []),
      ...(typographies.length > LIMITS.typographies ? [`At most ${LIMITS.typographies} typographies per call.`] : []),
      ...colors.flatMap((c, i) => colorProblems(c, `Colour ${i + 1} ("${c?.name ?? ''}")`)),
      ...typographies.flatMap((t, i) => typographyProblems(t, `Typography ${i + 1} ("${t?.name ?? ''}")`)),
      ...duplicateProblems(colors, 'Colour'),
      ...duplicateProblems(typographies, 'Typography'),
    ],
    run: async (ledger) => {
      if (link) {
        const refused = await checkpointIfMany(ctx, changed.size, 'promote-to-library');
        if (refused) return refused;
      }
      const plans = colorPlans.map((p) => {
        const { color, status } = upsertColor(p.spec, { replaceExisting });
        if (status === 'created') ledger.add({ kind: 'library colour', id: color.id, name: p.spec.name });
        return { ...p, color, status };
      });
      const steps = inSlices(page);
      const tokens = tokenKeeper();
      const waiting = []; // shapes whose tokens are on the way back
      const touched = new Set();
      let left = 0;
      try {
        // all colours in one pass: a shape is written once, so its tokens are asked for once
        // two colours can share a hex: each paint goes to the one with its opacity
        const planFor = (hex, opacity) => {
          const same = plans.filter((p) => p.hex === hex);
          return same.find((p) => Math.abs((p.color.opacity ?? 1) - opacity) < 0.005) ?? same[0];
        };
        const colorFor = (e) => planFor(e.color, e.opacity).color;
        const linked = await rewriteEntries(link ? plans.flatMap((p) => p.entries) : [], {
          fill: (f, e) => linkFill(f, colorFor(e)),
          stroke: (s, e) => linkStroke(s, colorFor(e)),
          check: (item, prop, e) => linkCheck(colorFor(e))(item, prop),
        }, {
          next: () => steps.next(),
          wrote: (shape, before, wrote) => { if (tokens.keep(shape, before, wrote)) waiting.push(shape.id); },
        });
        left += linked.left;
        linked.changedShapeIds.forEach((id) => touched.add(id));
        const outColors = plans.map((p) => {
          const skipped = linked.skipped.filter((s) => s.color && planFor(s.color, s.opacity) === p);
          const shapes = new Set(linked.written.filter((w) => planFor(w.entry.color, w.entry.opacity) === p).map((w) => w.shapeId));
          return { ...colorSummary(p.color), status: p.status, linkedShapes: shapes.size, ...(skipped.length ? { skipped } : {}) };
        });
        const outTypos = [];
        for (const p of textPlans) {
          const { typography, status } = upsertTypography(p.spec, { replaceExisting });
          if (status === 'created') ledger.add({ kind: 'library typography', id: typography.id, name: p.spec.name });
          let applied = 0;
          for (const t of link ? p.texts : []) {
            if (!(await steps.next())) {
              left += 1;
              continue;
            }
            if (!page.getShapeById(t.id)) continue; // deleted while the tool ran
            typography.applyToText(t);
            const after = page.getShapeById(t.id);
            if (after.fontFamily !== typography.fontFamily || String(after.fontSize) !== String(typography.fontSize)) {
              throw new Error(`Penpot did not apply typography "${typography.name}" to "${t.name}"`);
            }
            applied += 1;
            touched.add(t.id);
          }
          outTypos.push({ ...typographySummary(typography), status, linkedTexts: applied });
        }
        const damaged = [];
        if (waiting.length) {
          steps.hold();
          await tokens.settle();
          for (const shapeId of waiting) {
            const lost = page.getShapeById(shapeId) ? tokens.missing(shapeId) : [];
            if (lost.length) damaged.push({ shapeId, lost });
          }
        }
        const unlinked = tokens.sentences();
        const message = [
          `Promoted ${outColors.length} colour(s) and ${outTypos.length} typography(ies) to the library${link ? `; ${touched.size} shape(s) now use them` : ''}.`,
          left && `The user opened another page, so linking stopped with ${left} layer(s) to go. Open page "${page.name}" and call it again.`,
          opacitySentence(linked.skipped),
          damaged.length && `Another value was lost on ${damaged.length} shape(s) (${[...new Set(damaged.flatMap((d) => d.lost))].join(', ')}). Undo, or set it again.`,
          ...unlinked,
        ].filter(Boolean).join(' ');
        const payload = {
          colors: outColors,
          typographies: outTypos,
          changedShapes: touched.size,
          ...(unlinked.length ? { unlinkedTokens: tokens.unlinked } : {}),
          ...(damaged.length ? { damaged: damaged.slice(0, 200) } : {}),
          ...(left ? { notChanged: left } : {}),
        };
        return left || damaged.length ? fail(message, payload) : ok(message, payload);
      } finally {
        steps.end();
      }
    },
  });
}

// ---------- create-design-system (FR-4.1) ----------

const tokenNameFor = (prefix, path, name) => [prefix, path, name]
  .flatMap((p) => String(p ?? '').split('/'))
  .map((p) => p.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9_$-]/g, ''))
  .filter(Boolean)
  .join('.');

const tokenValue = (v) => (typeof v === 'number' ? String(v) : v);

function tokenProblems(set, label) {
  const out = [];
  const seen = new Set();
  const tokens = set?.tokens ?? [];
  if (tokens.length > LIMITS.tokensPerSet) out.push(`${label}: at most ${LIMITS.tokensPerSet} tokens per set.`);
  tokens.forEach((t, i) => {
    const tl = `${label}, token ${i + 1} ("${t?.name ?? ''}")`;
    if (!API_TOKEN_TYPES.includes(t?.type)) out.push(`${tl}: type "${t?.type}" is not one of ${API_TOKEN_TYPES.join(', ')}.`);
    if (!TOKEN_NAME_PATTERN.test(String(t?.name ?? ''))) out.push(`${tl}: the name must use letters, digits, - and _ with dots between groups, such as brand.primary.`);
    if (t?.value === undefined || t?.value === null || t?.value === '') out.push(`${tl}: a value is required.`);
    if (seen.has(t?.name)) out.push(`${tl}: the name is used twice in the set.`);
    seen.add(t?.name);
  });
  return out;
}

export async function handleCreateDesignSystem(payload) {
  const { name, colors = [], typographies = [], tokenSets = [], themes = [], colorTokens = false, replaceExisting = false } = payload ?? {};
  const catalog = pp()?.library?.local?.tokens;
  const prefixed = (list) => list.map((x) => ({ ...x, path: joinPrefix(name, x.path) }));
  const colorSpecs = prefixed(colors);
  const typoSpecs = prefixed(typographies);

  const existingSetNames = new Set(Array.from(catalog?.sets ?? []).map((s) => s.name));
  const requestSetNames = new Set(tokenSets.map((s) => s?.name));
  const generatedColorTokens = colorTokens ? colorSpecs.map((c) => ({ type: 'color', name: tokenNameFor('', c.path, c.name), value: normalizeHex(c.color) ?? '' })) : [];

  const preflight = () => {
    const p = [];
    if (!name || !String(name).trim()) p.push('A design system name is required.');
    if (!colors.length && !typographies.length && !tokenSets.length && !themes.length) p.push('Give colours, typographies, token sets or themes.');
    if (colors.length > LIMITS.colors) p.push(`At most ${LIMITS.colors} colours.`);
    if (typographies.length > LIMITS.typographies) p.push(`At most ${LIMITS.typographies} typographies.`);
    if (tokenSets.length > LIMITS.tokenSets) p.push(`At most ${LIMITS.tokenSets} token sets.`);
    if (themes.length > LIMITS.themes) p.push(`At most ${LIMITS.themes} themes.`);
    p.push(...colorSpecs.flatMap((c, i) => colorProblems(c, `Colour ${i + 1} ("${c?.name ?? ''}")`)));
    p.push(...typoSpecs.flatMap((t, i) => typographyProblems(t, `Typography ${i + 1} ("${t?.name ?? ''}")`)));
    p.push(...duplicateProblems(colorSpecs, 'Colour'), ...duplicateProblems(typoSpecs, 'Typography'));
    if ((tokenSets.length || themes.length || colorTokens) && !catalog) p.push('Design tokens are not available in this Penpot.');
    if ((tokenSets.length || themes.length || colorTokens) && catalog && catalog.isEditableTokens === false) {
      p.push(`Tokens in this file come from the library "${pp().library.tokensSource?.name ?? 'another file'}". Edit them there.`);
    }
    const seenSets = new Set();
    tokenSets.forEach((s, i) => {
      const label = `Token set ${i + 1} ("${s?.name ?? ''}")`;
      if (!s?.name) p.push(`${label}: a name is required.`);
      else if (existingSetNames.has(s.name)) p.push(`${label}: a set with this name already exists. Use modify-tokens-set to change it.`);
      else if (seenSets.has(s.name)) p.push(`${label}: listed twice.`);
      seenSets.add(s?.name);
      p.push(...tokenProblems(s, label));
    });
    if (colorTokens) {
      const firstNames = new Set((tokenSets[0]?.tokens ?? []).map((t) => t.name));
      if (!tokenSets.length && existingSetNames.has(name)) p.push(`colorTokens: a token set named "${name}" already exists. Pass tokenSets to choose a new one.`);
      generatedColorTokens.forEach((t) => {
        if (!TOKEN_NAME_PATTERN.test(t.name)) p.push(`colorTokens: cannot make a token name from colour "${t.name}".`);
        else if (firstNames.has(t.name)) p.push(`colorTokens: token "${t.name}" is already in set "${tokenSets[0].name}".`);
      });
    }
    const seenThemes = new Set();
    const existingThemes = new Set(Array.from(catalog?.themes ?? []).map((t) => `${t.group}\u0000${t.name}`));
    themes.forEach((t, i) => {
      const label = `Theme ${i + 1} ("${t?.group ?? ''} / ${t?.name ?? ''}")`;
      const key = `${t?.group ?? ''}\u0000${t?.name ?? ''}`;
      if (!t?.name) p.push(`${label}: a name is required.`);
      if (existingThemes.has(key)) p.push(`${label}: a theme with this group and name already exists.`);
      if (seenThemes.has(key)) p.push(`${label}: listed twice.`);
      seenThemes.add(key);
      for (const s of t?.sets ?? []) if (!requestSetNames.has(s) && !existingSetNames.has(s)) p.push(`${label}: token set "${s}" does not exist and is not in tokenSets.`);
    });
    const activeByGroup = new Map();
    for (const t of themes) if (t?.active) activeByGroup.set(t.group ?? '', (activeByGroup.get(t.group ?? '') ?? 0) + 1);
    for (const [g, n] of activeByGroup) if (n > 1) p.push(`Only one theme per group can be active; group "${g}" has ${n}.`);
    return p;
  };

  return runComposite({
    name: 'create-design-system',
    preflight,
    run: async (ledger) => {
      const created = { colors: [], typographies: [], tokenSets: [], themes: [] };
      const colorObjs = [];
      for (const spec of colorSpecs) {
        const { color, status } = upsertColor(spec, { replaceExisting });
        if (status === 'created') ledger.add({ kind: 'library colour', id: color.id, name: `${spec.path} / ${spec.name}` });
        colorObjs.push(color);
        created.colors.push({ id: color.id, name: color.name, path: color.path, status });
      }
      for (const spec of typoSpecs) {
        const { typography, status } = upsertTypography(spec, { replaceExisting });
        if (status === 'created') ledger.add({ kind: 'library typography', id: typography.id, name: `${spec.path} / ${spec.name}` });
        created.typographies.push({ id: typography.id, name: typography.name, path: typography.path, status });
      }

      const made = []; // SRS-38: new under a name that was not there
      const setsByName = new Map(Array.from(catalog?.sets ?? []).map((s) => [s.name, s]));
      const addSet = (setName, active, tokens) => {
        const existed = setsByName.has(setName);
        const set = catalog.addSet({ name: setName, active });
        ledger.add({ kind: 'token set', id: set.id, name: setName, remove: () => set.remove() });
        for (const t of tokens) {
          const token = set.addToken({ type: t.type, name: t.name, value: tokenValue(t.value) });
          if (t.description) token.description = t.description;
        }
        const after = catalog.getSetById?.(set.id) ?? set;
        const names = new Set(Array.from(after.tokens ?? []).map((t) => t.name));
        const missing = tokens.filter((t) => !names.has(t.name));
        if (missing.length) throw new Error(`Penpot did not add ${missing.length} token(s) to set "${setName}", for example "${missing[0].name}"`);
        if (!existed) made.push(set.id, ...Array.from(after.tokens ?? [], (x) => x.id));
        setsByName.set(setName, set);
        created.tokenSets.push({ id: set.id, name: setName, tokens: tokens.length });
        return set;
      };
      tokenSets.forEach((s, i) => addSet(s.name, s.active !== false, [...s.tokens ?? [], ...(i === 0 ? generatedColorTokens : [])]));
      if (colorTokens && !tokenSets.length && generatedColorTokens.length) addSet(name, true, generatedColorTokens);

      for (const t of themes) {
        const existed = Array.from(catalog.themes ?? []).some((h) => h.group === (t.group ?? '') && h.name === t.name);
        const theme = catalog.addTheme({ group: t.group ?? '', name: t.name });
        if (!existed) made.push(theme.id);
        ledger.add({ kind: 'token theme', id: theme.id, name: `${t.group ?? ''} / ${t.name}`, remove: () => theme.remove() });
        const ids = (t.sets ?? []).map((n) => setsByName.get(n)?.id).filter(Boolean);
        for (const id of ids) theme.addSet(id);
        if (t.active) {
          // as Penpot's Tokens panel does: one active theme per group (FR-5.4)
          for (const other of Array.from(catalog.themes ?? [])) {
            if (other.id !== theme.id && other.group === (t.group ?? '') && other.active) other.active = false;
          }
          if (!theme.active) theme.active = true;
        }
        const after = catalog.getThemeById?.(theme.id) ?? theme;
        const activeIds = new Set(Array.from(after.activeSets ?? []).map((s) => s.id));
        if (ids.some((id) => !activeIds.has(id)) || (t.active && !after.active)) throw new Error(`Penpot did not apply theme "${t.name}"`);
        created.themes.push({ id: theme.id, group: t.group ?? '', name: t.name, active: !!after.active, setIds: ids });
      }

      const counts = Object.entries(created).filter(([, v]) => v.length).map(([k, v]) => `${v.length} ${k}`).join(', ');
      return ok(`Design system "${name}" built: ${counts}.`, { name, created, ...asMade(made) });
    },
  });
}

export const designSystemHandlers = {
  [Q.GET_COLORS]: { run: handleGetColors, gate: {} },
  [Q.EXTRACT_DESIGN_SYSTEM]: { run: handleExtractDesignSystem, gate: {} },
  [Q.REPLACE_COLOR]: { run: handleReplaceColor, gate: { undo: true, pageWrite: true } },
  [Q.PROMOTE_TO_LIBRARY]: { run: handlePromoteToLibrary, gate: { undo: true, pageWrite: true } },
  [Q.CREATE_DESIGN_SYSTEM]: { run: handleCreateDesignSystem, gate: { undo: true } },
};
