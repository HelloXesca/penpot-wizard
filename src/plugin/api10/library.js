// SRS-10 FR-3.2, FR-3.3, FR-3.5, FR-3.6: connected libraries, library colours and typographies,
// applying typographies. Library colours and typographies cannot be deleted through the API
// (R-1), so every input is checked first (FR-4.6) and equal items are reused (FR-4.8).
import { API10_QUERY_TYPES as Q } from './queryTypes';
import { closeMatches, connectedLibraries, errorText, fail, nameProblem, normalizeHex, notApplied, ok, pp } from './common';
import { runComposite } from './composite';

export const MAX_ITEMS_PER_CALL = 50;
const TEXT_TRANSFORMS = ['uppercase', 'capitalize', 'lowercase'];

const localLib = () => pp()?.library?.local;

/** The local library, or a connected one by id. */
export function libraryById(libraryId) {
  const lib = pp()?.library;
  if (!libraryId || libraryId === lib?.local?.id) return lib?.local ?? null;
  return connectedLibraries().find((l) => l.id === libraryId) ?? null;
}

export function findLibraryColor(colorId, libraryId) {
  const libs = libraryId ? [libraryById(libraryId)] : [localLib(), ...connectedLibraries()];
  for (const lib of libs) {
    const c = Array.from(lib?.colors ?? []).find((x) => x.id === colorId);
    if (c) return c;
  }
  return null;
}

export function findTypography(typographyId, libraryId) {
  const libs = libraryId ? [libraryById(libraryId)] : [localLib(), ...connectedLibraries()];
  for (const lib of libs) {
    const t = Array.from(lib?.typographies ?? []).find((x) => x.id === typographyId);
    if (t) return t;
  }
  return null;
}

const colorSummary = (c) => ({
  id: c.id,
  name: c.name,
  path: c.path ?? '',
  ...(c.color ? { color: c.color } : {}),
  opacity: c.opacity ?? 1,
  ...(c.gradient ? { gradient: c.gradient } : {}),
});

const typographySummary = (t) => ({
  id: t.id,
  name: t.name,
  path: t.path ?? '',
  fontFamily: t.fontFamily,
  fontWeight: t.fontWeight,
  fontStyle: t.fontStyle ?? 'normal',
  fontSize: t.fontSize,
  lineHeight: t.lineHeight,
  letterSpacing: t.letterSpacing,
  ...(t.textTransform ? { textTransform: t.textTransform } : {}),
});

// ---------- validation shared with designSystem.js ----------

const itemKey = (path, name) => `${String(path ?? '').trim()}\u0000${String(name ?? '').trim()}`;

/** Problems with one colour spec (FR-4.6). */
export function colorProblems(spec, label) {
  const out = [];
  const noName = nameProblem(spec?.name, label);
  if (noName) out.push(noName);
  if (spec?.gradient === undefined && !normalizeHex(spec?.color)) {
    out.push(`${label}: "${spec?.color ?? ''}" is not a hex colour such as #1E66F5.`);
  }
  if (spec?.opacity !== undefined && !(spec.opacity >= 0 && spec.opacity <= 1)) out.push(`${label}: opacity must be between 0 and 1.`);
  return out;
}

/** Finds a font by family name: the exact name first, then the name in any case. */
export function findFont(family) {
  const fonts = pp()?.fonts;
  if (!fonts || !family) return null;
  // Penpot's findByName matches part of the name ("Inter" finds "Inter Tight" first, seen on
  // Penpot 2.20.1 in check V-1), so only a whole name counts.
  const name = String(family).trim();
  const exact = (f) => f?.name === name;
  const same = (f) => !!f && String(f.name).toLowerCase() === name.toLowerCase();
  const near = [...(fonts.findAllByName?.(name) ?? []), fonts.findByName?.(name)];
  const hit = near.find(exact);
  if (hit) return hit;
  // an uploaded "INTER" can stand beside "Inter"
  const all = Array.from(fonts.all ?? []);
  return all.find(exact) ?? near.find(same) ?? all.find(same) ?? null;
}

export function fontNotFound(family) {
  const fonts = pp()?.fonts;
  const names = [
    ...Array.from(fonts?.findAllByName?.(String(family).split(/\s+/)[0] ?? '') ?? []).map((f) => f.name),
    ...Array.from(fonts?.all ?? []).map((f) => f.name),
  ];
  const close = closeMatches(family, names);
  return `Font "${family}" not found.${close.length ? ` Close matches: ${close.join(', ')}.` : ''}`;
}

export function findVariant(font, weight = '400', style = 'normal') {
  return Array.from(font?.variants ?? []).find((v) => String(v.fontWeight) === String(weight) && (v.fontStyle ?? 'normal') === style) ?? null;
}

/** Problems with one typography spec, including the font lookup (FR-3.5, FR-4.6). */
export function typographyProblems(spec, label) {
  const out = [];
  const noName = nameProblem(spec?.name, label);
  if (noName) out.push(noName);
  if (!spec?.fontFamily) {
    out.push(`${label}: fontFamily is required.`);
    return out;
  }
  if (!(Number(spec.fontSize) > 0)) out.push(`${label}: fontSize must be a number above 0.`);
  if (spec.textTransform && !TEXT_TRANSFORMS.includes(spec.textTransform)) out.push(`${label}: textTransform must be one of ${TEXT_TRANSFORMS.join(', ')}.`);
  const font = findFont(spec.fontFamily);
  if (!font) {
    out.push(`${label}: ${fontNotFound(spec.fontFamily)}`);
    return out;
  }
  const weight = String(spec.fontWeight ?? '400');
  const style = spec.fontStyle ?? 'normal';
  if (!findVariant(font, weight, style)) {
    const have = [...new Set(Array.from(font.variants ?? []).map((v) => `${v.fontWeight} ${v.fontStyle}`))];
    out.push(`${label}: font "${font.name}" has no ${weight} ${style} variant. It has: ${have.join(', ')}.`);
  }
  return out;
}

/** Duplicate path + name inside one request. */
export function duplicateProblems(specs, kind, pathPrefix = '') {
  const seen = new Set();
  const out = [];
  for (const s of specs ?? []) {
    const k = itemKey(joinPrefix(pathPrefix, s.path), s.name);
    if (seen.has(k)) out.push(`${kind} "${joinPrefix(pathPrefix, s.path) ? joinPrefix(pathPrefix, s.path) + ' / ' : ''}${s.name}" is listed twice.`);
    seen.add(k);
  }
  return out;
}

export const joinPrefix = (prefix, path) => [prefix, path].map((p) => String(p ?? '').trim()).filter(Boolean).join(' / ');

// ---------- writes shared with designSystem.js ----------

function writeColorFields(c, spec) {
  c.name = spec.name.trim();
  c.path = spec.path ?? '';
  if (spec.gradient !== undefined) c.gradient = spec.gradient;
  if (spec.color !== undefined) c.color = normalizeHex(spec.color);
  c.opacity = spec.opacity ?? 1;
}

function colorMatches(c, spec) {
  if (c.name !== spec.name.trim() || (c.path ?? '') !== (spec.path ?? '')) return false;
  if (spec.color !== undefined && normalizeHex(c.color) !== normalizeHex(spec.color)) return false;
  if ((c.opacity ?? 1) !== (spec.opacity ?? 1)) return false;
  return true;
}

/**
 * FR-4.8: reuse a colour with the same path and name; with replaceExisting update it.
 * Returns { color, status: 'created' | 'reused' | 'updated' }. Throws when the read-back fails.
 */
export function upsertColor(spec, { replaceExisting = false } = {}) {
  const lib = localLib();
  const existing = Array.from(lib.colors ?? []).find((c) => c.name === spec.name.trim() && (c.path ?? '') === (spec.path ?? ''));
  let color = existing;
  let status = 'reused';
  if (!existing) {
    color = lib.createColor();
    writeColorFields(color, spec);
    status = 'created';
  } else if (replaceExisting) {
    writeColorFields(color, spec);
    status = 'updated';
  }
  if (status !== 'reused' && !colorMatches(color, spec)) throw new Error(`Penpot did not apply the colour "${spec.name}"`);
  return { color, status };
}

function writeTypographyFields(t, spec) {
  const font = findFont(spec.fontFamily);
  const variant = findVariant(font, String(spec.fontWeight ?? '400'), spec.fontStyle ?? 'normal');
  t.name = spec.name.trim();
  t.path = spec.path ?? '';
  t.setFont(font, variant);
  t.fontSize = String(spec.fontSize);
  if (spec.lineHeight !== undefined) t.lineHeight = String(spec.lineHeight);
  if (spec.letterSpacing !== undefined) t.letterSpacing = String(spec.letterSpacing);
  if (spec.textTransform !== undefined) t.textTransform = spec.textTransform;
}

function typographyMatches(t, spec) {
  const font = findFont(spec.fontFamily);
  return t.name === spec.name.trim()
    && (t.path ?? '') === (spec.path ?? '')
    && !!font && t.fontFamily === font.fontFamily
    && String(font.name).toLowerCase() === String(spec.fontFamily).trim().toLowerCase()
    && String(t.fontSize) === String(spec.fontSize)
    && String(t.fontWeight) === String(spec.fontWeight ?? '400');
}

export function upsertTypography(spec, { replaceExisting = false } = {}) {
  const lib = localLib();
  const existing = Array.from(lib.typographies ?? []).find((t) => t.name === spec.name.trim() && (t.path ?? '') === (spec.path ?? ''));
  let typography = existing;
  let status = 'reused';
  if (!existing) {
    typography = lib.createTypography();
    writeTypographyFields(typography, spec);
    status = 'created';
  } else if (replaceExisting) {
    writeTypographyFields(typography, spec);
    status = 'updated';
  }
  if (status !== 'reused' && !typographyMatches(typography, spec)) throw new Error(`Penpot did not apply the typography "${spec.name}"`);
  return { typography, status };
}

const countBy = (list) => list.reduce((acc, { status }) => ({ ...acc, [status]: (acc[status] ?? 0) + 1 }), {});
const describeCounts = (counts, noun) => ['created', 'updated', 'reused']
  .filter((k) => counts[k]).map((k) => `${counts[k]} ${k}`).join(', ') + ` ${noun}`;

// ---------- handlers ----------

/**
 * Real Penpot's availableLibraries() gives only the libraries that are not connected, and
 * library.connected can hold the open file itself: the answer is built from both, without that file.
 * With `namesOnly` (the panel's project index) no asset of a connected library is read for counts.
 */
export async function handleGetAvailableLibraries(payload) {
  const lib = pp()?.library;
  const own = lib?.local?.id;
  // No list is a failed read, not a file without libraries (SRS-23 FR-2.10).
  if (!lib?.connected) return fail('Penpot did not give the list of connected libraries, so no list is returned. Try again.');
  const available = new Map(Array.from((await lib.availableLibraries()) ?? []).map((l) => [l.id, l]));
  const count = (l, key) => {
    try {
      return Array.from(l[key] ?? []).length;
    } catch {
      return undefined;
    }
  };
  const entry = (l, connected, listed) => ({
    id: l.id,
    name: l.name,
    connected,
    ...(payload?.namesOnly
      ? {}
      : {
          colors: listed?.numColors ?? count(l, 'colors'),
          components: listed?.numComponents ?? count(l, 'components'),
          typographies: listed?.numTypographies ?? count(l, 'typographies'),
        }),
  });
  const connected = connectedLibraries();
  const ids = new Set([own, ...connected.map((l) => l.id)]);
  const libraries = [
    ...connected.map((l) => entry(l, true, available.get(l.id))),
    ...[...available.values()].filter((l) => !ids.has(l.id)).map((l) => entry(l, false, l)),
  ];
  // The panel's project index tells the files apart by this id (SRS-23 FR-2.4).
  const file = payload?.namesOnly ? pp()?.currentFile?.id : undefined;
  return ok(`Found ${libraries.length} shared librar${libraries.length === 1 ? 'y' : 'ies'}.`, { libraries, ...(file ? { file: { id: file } } : {}) });
}

export async function handleConnectLibrary(payload) {
  const { libraryId } = payload ?? {};
  const lib = pp()?.library;
  if (libraryId === lib.local?.id) {
    return fail('That is the open file itself. Its colours, typographies and components are already available: use get-library without libraryId.');
  }
  if (connectedLibraries().some((l) => l.id === libraryId)) {
    return ok('The library is already connected.', { library: librarySummary(libraryById(libraryId)), alreadyConnected: true });
  }
  let connected;
  try {
    connected = await lib.connectLibrary(libraryId);
  } catch (err) {
    return fail(`Could not connect library ${libraryId}: ${errorText(err)}. Use get-available-libraries to list them.`);
  }
  if (!connectedLibraries().some((l) => l.id === libraryId)) return notApplied('connecting the library');
  return ok(`Library "${connected?.name ?? libraryId}" connected.`, { library: librarySummary(connected) });
}

function librarySummary(l) {
  if (!l) return null;
  return {
    id: l.id,
    name: l.name,
    colors: Array.from(l.colors ?? []).length,
    typographies: Array.from(l.typographies ?? []).length,
    components: Array.from(l.components ?? []).length,
  };
}

export async function handleCreateLibraryColors(payload) {
  const { colors = [], replaceExisting = false } = payload ?? {};
  return runComposite({
    name: 'create-library-colors',
    preflight: () => [
      ...(colors.length === 0 ? ['Give at least one colour.'] : []),
      ...(colors.length > MAX_ITEMS_PER_CALL ? [`At most ${MAX_ITEMS_PER_CALL} colours per call (got ${colors.length}).`] : []),
      ...colors.flatMap((c, i) => colorProblems(c, `Colour ${i + 1} ("${c?.name ?? ''}")`)),
      ...duplicateProblems(colors, 'Colour'),
    ],
    run: async (ledger) => {
      const results = [];
      for (const spec of colors) {
        const { color, status } = upsertColor(spec, { replaceExisting });
        if (status === 'created') ledger.add({ kind: 'library colour', id: color.id, name: spec.name });
        results.push({ ...colorSummary(color), status });
      }
      return ok(`Library colours: ${describeCounts(countBy(results), 'colour(s)')}.`, { colors: results });
    },
  });
}

export function handleModifyLibraryColor(payload) {
  const { colorId, ...changes } = payload ?? {};
  const color = Array.from(localLib()?.colors ?? []).find((c) => c.id === colorId);
  if (!color) {
    return fail(findLibraryColor(colorId)
      ? 'That colour is in a connected library. Edit it in the library file.'
      : `Library colour ${colorId} not found. Use get-library to list colours.`);
  }
  const spec = { name: changes.name ?? color.name, path: changes.path ?? color.path, color: changes.color ?? color.color, opacity: changes.opacity ?? color.opacity, gradient: changes.gradient };
  const problems = colorProblems(spec.gradient === undefined ? spec : { ...spec, color: undefined }, `Colour "${color.name}"`);
  if (problems.length) return fail(problems.join(' '), { problems });
  const name = changes.name?.trim();
  if (name !== undefined) color.name = name;
  if (changes.path !== undefined) color.path = changes.path;
  if (changes.color !== undefined) color.color = normalizeHex(changes.color);
  if (changes.opacity !== undefined) color.opacity = changes.opacity;
  if (changes.gradient !== undefined) color.gradient = changes.gradient;
  if ((name !== undefined && color.name !== name)
    || (changes.color !== undefined && normalizeHex(color.color) !== normalizeHex(changes.color))
    || (changes.opacity !== undefined && color.opacity !== changes.opacity)) {
    return notApplied(`the changes to colour "${spec.name}"`);
  }
  return ok(`Library colour "${color.name}" updated. Shapes linked to it update too.`, { color: colorSummary(color) });
}

export async function handleCreateLibraryTypographies(payload) {
  const { typographies = [], replaceExisting = false } = payload ?? {};
  return runComposite({
    name: 'create-library-typographies',
    preflight: () => [
      ...(typographies.length === 0 ? ['Give at least one typography.'] : []),
      ...(typographies.length > MAX_ITEMS_PER_CALL ? [`At most ${MAX_ITEMS_PER_CALL} typographies per call (got ${typographies.length}).`] : []),
      ...typographies.flatMap((t, i) => typographyProblems(t, `Typography ${i + 1} ("${t?.name ?? ''}")`)),
      ...duplicateProblems(typographies, 'Typography'),
    ],
    run: async (ledger) => {
      const results = [];
      for (const spec of typographies) {
        const { typography, status } = upsertTypography(spec, { replaceExisting });
        if (status === 'created') ledger.add({ kind: 'library typography', id: typography.id, name: spec.name });
        results.push({ ...typographySummary(typography), status });
      }
      return ok(`Library typographies: ${describeCounts(countBy(results), 'typography(ies)')}.`, { typographies: results });
    },
  });
}

export function handleModifyLibraryTypography(payload) {
  const { typographyId, ...changes } = payload ?? {};
  const t = Array.from(localLib()?.typographies ?? []).find((x) => x.id === typographyId);
  if (!t) {
    return fail(findTypography(typographyId)
      ? 'That typography is in a connected library. Edit it in the library file.'
      : `Library typography ${typographyId} not found. Use get-library to list typographies.`);
  }
  const spec = {
    name: changes.name ?? t.name,
    path: changes.path ?? t.path,
    fontFamily: changes.fontFamily ?? t.fontFamily,
    fontWeight: changes.fontWeight ?? t.fontWeight,
    fontStyle: changes.fontStyle ?? t.fontStyle ?? 'normal',
    fontSize: changes.fontSize ?? t.fontSize,
    lineHeight: changes.lineHeight ?? t.lineHeight,
    letterSpacing: changes.letterSpacing ?? t.letterSpacing,
    ...(changes.textTransform !== undefined ? { textTransform: changes.textTransform } : {}),
  };
  const problems = typographyProblems(spec, `Typography "${t.name}"`);
  if (problems.length) return fail(problems.join(' '), { problems });
  writeTypographyFields(t, spec);
  if (!typographyMatches(t, spec)) return notApplied(`the changes to typography "${spec.name}"`);
  return ok(`Library typography "${t.name}" updated.`, { typography: typographySummary(t) });
}

/** FR-3.6: whole texts with shapeIds, parts of texts with ranges. */
export function handleApplyTypography(payload) {
  const { typographyId, libraryId, shapeIds = [], ranges = [] } = payload ?? {};
  if (!shapeIds.length && !ranges.length) return fail('Give shapeIds or ranges.');
  const typography = findTypography(typographyId, libraryId);
  if (!typography) return fail(`Typography ${typographyId} not found${libraryId ? ` in library ${libraryId}` : ''}. Use get-library to list typographies.`);
  const page = pp().currentPage;
  const problems = [];
  const texts = [];
  for (const id of shapeIds) {
    const s = page.getShapeById(id);
    if (!s) problems.push(`Shape ${id} not found on page "${page.name}".`);
    else if (s.type !== 'text') problems.push(`Shape "${s.name}" is a ${s.type}, not a text.`);
    else texts.push(s);
  }
  const rangeTargets = [];
  for (const r of ranges) {
    const s = page.getShapeById(r.shapeId);
    if (!s) problems.push(`Shape ${r.shapeId} not found on page "${page.name}".`);
    else if (s.type !== 'text') problems.push(`Shape "${s.name}" is a ${s.type}, not a text.`);
    else if (!(r.end > r.start) || r.start < 0 || (typeof s.characters === 'string' && r.end > s.characters.length)) {
      problems.push(`Range ${r.start}-${r.end} is outside text "${s.name}".`);
    } else rangeTargets.push({ shape: s, ...r });
  }
  if (problems.length) return fail(problems.join(' '), { problems });

  for (const s of texts) typography.applyToText(s);
  for (const r of rangeTargets) typography.applyToTextRange(r.shape.getRange(r.start, r.end));

  const notApplied_ = texts.filter((s) => {
    const after = page.getShapeById(s.id);
    return after.fontFamily !== typography.fontFamily || String(after.fontSize) !== String(typography.fontSize);
  });
  if (notApplied_.length) return notApplied(`typography "${typography.name}" to ${notApplied_.map((s) => `"${s.name}"`).join(', ')}`);
  return ok(`Typography "${typography.name}" applied to ${texts.length} text(s) and ${rangeTargets.length} range(s).`, {
    typographyId,
    shapeIds: texts.map((s) => s.id),
    ranges: rangeTargets.map(({ shapeId, start, end }) => ({ shapeId, start, end })),
  });
}

export const libraryHandlers = {
  [Q.GET_AVAILABLE_LIBRARIES]: { run: handleGetAvailableLibraries, gate: {} },
  [Q.CONNECT_LIBRARY]: { run: handleConnectLibrary, gate: { undo: true, projectLists: true } },
  [Q.CREATE_LIBRARY_COLORS]: { run: handleCreateLibraryColors, gate: { undo: true } },
  [Q.MODIFY_LIBRARY_COLOR]: { run: handleModifyLibraryColor, gate: { undo: true } },
  [Q.CREATE_LIBRARY_TYPOGRAPHIES]: { run: handleCreateLibraryTypographies, gate: { undo: true } },
  [Q.MODIFY_LIBRARY_TYPOGRAPHY]: { run: handleModifyLibraryTypography, gate: { undo: true } },
  [Q.APPLY_TYPOGRAPHY]: { run: handleApplyTypography, gate: { undo: true, pageWrite: true } },
};

export { colorSummary, typographySummary };
