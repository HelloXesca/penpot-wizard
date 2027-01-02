// SRS-10 FR-3.1, FR-3.7 to FR-3.14: library read, components, instances and variants.
// Quint: G_LIVE_COMPONENT (inv_liveTargets), G_READ_BACK (inv_noSilentSuccess).
//
// Spike S-4 facts this module defends against: createVariantFromComponents returns null without an
// error on input it does not accept; switchVariant to an unknown value or position, or on a main or
// plain instance, does nothing; library.components lists one component per variant set.
import { asInside, asMade } from './ownShapes';
import { holdsUsers } from '../script/protected';
import { API10_QUERY_TYPES as Q } from './queryTypes';
import { brief, capList, connectedLibraries, errorText, fail, findShapeAnywhere, nameProblem, notApplied, ok, pp, shapeOnCurrentPage } from './common';
import { runComposite } from './composite';
import { placeInParent } from '../utils';
import { forgetDetach, noteDetach } from './detached';
import { savedByPenpot } from '../layoutWait';
import { MAX_NOTE, longNoteKept, noteLength, tooLongMessage } from '../../projectSearch/notes';

// ---------- helpers ----------

const local = () => pp()?.library?.local ?? null;

/** The local library (default) or a connected one. */
function libraryById(libraryId) {
  const loc = local();
  if (!libraryId || libraryId === loc?.id) return loc;
  return connectedLibraries().find((l) => l.id === libraryId) ?? null;
}

const libraryMissing = (libraryId) =>
  fail(`Library ${libraryId} is not connected to this file. Use get-available-libraries and connect-library.`);

const isVariantComp = (c) => {
  try {
    return typeof c?.isVariant === 'function' && c.isVariant() && !!c.variants;
  } catch {
    return false;
  }
};

/** Every live component of a library, variant components included (S-4: one per set is listed). */
export function allComponents(lib) {
  const out = new Map();
  for (const c of Array.from(lib?.components ?? [])) {
    out.set(c.id, c);
    if (isVariantComp(c)) for (const v of Array.from(c.variants.variantComponents() ?? [])) out.set(v.id, v);
  }
  return [...out.values()];
}

/** { comp, deleted } in the given library, or { error }. */
export function findComponent(componentId, libraryId) {
  const lib = libraryById(libraryId);
  if (!lib) return { error: `Library ${libraryId} is not connected to this file.` };
  const live = allComponents(lib).find((c) => c.id === componentId);
  if (live) return { comp: live, lib };
  const dead = Array.from(lib.deletedComponents ?? []).find((c) => c.id === componentId);
  if (dead) return { comp: dead, lib, deleted: true };
  for (const other of [local(), ...connectedLibraries()]) {
    if (!other || other.id === lib.id) continue;
    const c = allComponents(other).find((x) => x.id === componentId);
    if (c) return { error: `Component "${c.name}" is in library "${other.name}", not in "${lib.name}". Pass libraryId "${other.id}".` };
  }
  return { error: `Component ${componentId} not found. Use get-library to list components.` };
}

/** FR-3.10: a component that place, swap and switch may target. */
export function liveComponent(componentId, libraryId) {
  const r = findComponent(componentId, libraryId);
  if (r.error) return r;
  if (r.deleted) {
    return { error: `Component "${r.comp.name}" was deleted. Restore it with restore-component or pick another component.` };
  }
  return r;
}

/** The refusal for a component name that was given but is empty, or null. */
const badName = (name) => (name === undefined ? null : nameProblem(name, 'Component'));

/** SRS-23 FR-4.1: the refusal of a note over the limit, or null. Checked before anything changes. */
function noteRefusal(annotation) {
  const length = noteLength(annotation);
  return length > MAX_NOTE ? fail(tooLongMessage(length), { noteLength: length, max: MAX_NOTE }) : null;
}

export const fullName = (c) => (c.path ? `${c.path} / ${c.name}` : c.name);

/** SRS-26 FR-6.4: said when another component has this name. It never blocks or fails. */
function sameName(comp) {
  const full = fullName(comp);
  let libs = [local()];
  try {
    libs = [local(), ...connectedLibraries()];
  } catch {
    // only this file is compared then
  }
  for (const lib of libs) {
    try {
      const hit = lib && allComponents(lib).find((c) => c.id !== comp.id && fullName(c) === full);
      if (hit) {
        return {
          note: ` A component with this name exists: ${full} (${lib.name}). Use place-component if it fits.`,
          ids: { sameName: { componentId: hit.id, libraryId: lib.id } },
        };
      }
    } catch {
      // a library that cannot be read must not fail the creation
    }
  }
  return { note: '', ids: {} };
}

function mainInfo(comp) {
  let main = null;
  try {
    main = comp.mainInstance?.() ?? null;
  } catch {
    main = null;
  }
  const found = main ? findShapeAnywhere(main.id) : null;
  return { main, mainInstanceId: main?.id ?? null, mainInstancePageId: found?.page?.id ?? null, page: found?.page ?? null };
}

function componentOut(c) {
  const { mainInstanceId, mainInstancePageId } = mainInfo(c);
  const variant = isVariantComp(c);
  return {
    id: c.id,
    name: c.name,
    path: c.path,
    annotation: c.annotation ?? null,
    mainInstanceId,
    mainInstancePageId,
    ...(variant ? { variantSetId: c.variants.id, variantProps: { ...c.variantProps } } : {}),
  };
}

const combos = (variants) =>
  Array.from(variants.variantComponents() ?? []).map((c) => ({ componentId: c.id, name: c.name, values: { ...c.variantProps } }));

function variantSetOut(variants) {
  const properties = Array.from(variants.properties ?? []);
  return {
    id: variants.id,
    properties,
    values: Object.fromEntries(properties.map((p) => [p, Array.from(variants.currentValues(p) ?? [])])),
    components: combos(variants),
  };
}

/** The variant set with this id in the local library (variants of any component in it). */
function findVariantSet(variantSetId) {
  for (const c of allComponents(local())) {
    if (isVariantComp(c) && c.variants.id === variantSetId) return c.variants;
  }
  return null;
}

const sameValues = (a, b, props) => props.every((p) => (a?.[p] ?? '') === (b?.[p] ?? ''));

/**
 * The component of `variants` with the current values of `comp` changed by `values`.
 * Returns { target } or { error } listing what exists.
 */
function resolveVariant(variants, comp, values) {
  const props = Array.from(variants.properties ?? []);
  const unknown = Object.keys(values ?? {}).filter((p) => !props.includes(p));
  if (unknown.length) {
    return { error: `Unknown variant propert${unknown.length > 1 ? 'ies' : 'y'} ${unknown.map((u) => `"${u}"`).join(', ')}. Properties: ${props.join(', ')}.` };
  }
  const want = { ...(comp?.variantProps ?? {}), ...values };
  const list = combos(variants);
  const hit = list.find((c) => sameValues(c.values, want, props));
  if (!hit) {
    const existing = list.map((c) => props.map((p) => `${p}=${c.values[p] ?? ''}`).join(', ')).join('; ');
    return { error: `No variant has ${props.map((p) => `${p}=${want[p] ?? ''}`).join(', ')}. Existing combinations: ${existing}.` };
  }
  return { target: Array.from(variants.variantComponents()).find((c) => c.id === hit.componentId), props };
}

const componentIdOf = (shape) => {
  try {
    return shape.component?.()?.id ?? null;
  } catch {
    return null;
  }
};

/**
 * Switch an instance to `target` (same variant set), one property at a time with switchVariant
 * (S-4), then swapComponent when an intermediate combination does not exist. Reads back.
 */
function switchTo(shape, variants, target, props) {
  const current = shape.component();
  for (const p of props) {
    const value = target.variantProps?.[p] ?? '';
    if ((shape.component()?.variantProps?.[p] ?? '') !== value) shape.switchVariant(props.indexOf(p), value);
  }
  if (componentIdOf(shape) !== target.id && typeof shape.swapComponent === 'function') shape.swapComponent(target);
  return { switched: componentIdOf(shape) === target.id, from: current?.id ?? null };
}

/** Descendants of a shape, depth first (the root excluded). */
function descendants(shape) {
  const out = [];
  const walk = (s) => {
    for (const c of Array.from(s.children ?? [])) {
      out.push(c);
      walk(c);
    }
  };
  walk(shape);
  return out;
}

const splitFull = (name) => {
  const parts = String(name).split('/').map((s) => s.trim()).filter(Boolean);
  return { path: parts.slice(0, -1).join(' / '), name: parts[parts.length - 1] ?? String(name) };
};

// ---------- FR-3.1 get-library ----------

const ALL_PARTS = ['colors', 'typographies', 'components', 'variantSets', 'tokens'];

export function handleGetLibrary(payload) {
  const { libraryId, include, pathPrefix, limit = 200 } = payload ?? {};
  const lib = libraryById(libraryId);
  if (!lib) return libraryMissing(libraryId);
  const parts = new Set(Array.isArray(include) && include.length ? include : ALL_PARTS);
  const prefix = pathPrefix ? String(pathPrefix).toLowerCase() : null;
  const keep = (el) => !prefix || fullName(el).toLowerCase().startsWith(prefix) || String(el.path ?? '').toLowerCase().startsWith(prefix);
  const out = { libraryId: lib.id, name: lib.name, isLocal: lib.id === local()?.id };
  const cut = (key, list) => {
    const c = capList(list, limit);
    out[key] = c.items;
    if (c.truncated) (out.truncated ??= {})[key] = c.total;
  };

  if (parts.has('colors')) {
    cut('colors', Array.from(lib.colors ?? []).filter(keep).map((c) => ({
      id: c.id, name: c.name, path: c.path, color: c.color ?? null, opacity: c.opacity ?? 1, ...(c.gradient ? { gradient: c.gradient } : {}),
    })));
  }
  if (parts.has('typographies')) {
    cut('typographies', Array.from(lib.typographies ?? []).filter(keep).map((t) => ({
      id: t.id, name: t.name, path: t.path, fontFamily: t.fontFamily, fontId: t.fontId, fontVariantId: t.fontVariantId,
      fontSize: t.fontSize, fontWeight: t.fontWeight, fontStyle: t.fontStyle ?? null, lineHeight: t.lineHeight,
      letterSpacing: t.letterSpacing, textTransform: t.textTransform ?? null,
    })));
  }
  const comps = allComponents(lib);
  if (parts.has('components')) cut('components', comps.filter(keep).map(componentOut));
  if (parts.has('variantSets')) {
    const seen = new Map();
    for (const c of comps) if (isVariantComp(c) && !seen.has(c.variants.id)) seen.set(c.variants.id, variantSetOut(c.variants));
    cut('variantSets', [...seen.values()]);
  }
  if (parts.has('tokens')) {
    const cat = lib.tokens;
    out.tokens = cat ? {
      isEditable: !!cat.isEditableTokens,
      sets: Array.from(cat.sets ?? []).map((s) => ({ id: s.id, name: s.name, active: !!s.active, tokenCount: Array.from(s.tokens ?? []).length })),
      themes: Array.from(cat.themes ?? []).map((t) => ({ id: t.id, group: t.group, name: t.name, active: !!t.active })),
    } : null;
  }
  if (parts.has('deletedComponents')) {
    cut('deletedComponents', Array.from(lib.deletedComponents ?? []).filter(keep).map((c) => ({ id: c.id, name: c.name, path: c.path })));
  }
  return ok(`Library "${lib.name}" read.`, out);
}

// ---------- FR-3.7 components ----------

export function handleCreateComponent(payload) {
  const { shapeIds = [], name, path, annotation } = payload ?? {};
  if (badName(name)) return fail(badName(name));
  const refused = noteRefusal(annotation);
  if (refused) return refused;
  const shapes = [];
  for (const id of shapeIds) {
    const r = shapeOnCurrentPage(id);
    if (r.error) return fail(r.error);
    shapes.push(r.shape);
  }
  if (!shapes.length) return fail('shapeIds is empty.');
  if (shapes.length === 1 && shapes[0].isComponentMainInstance?.()) {
    const c = shapes[0].component();
    return ok(`Shape "${shapes[0].name}" is already the main of component "${c.name}".`, { componentId: c.id, mainInstanceId: shapes[0].id, alreadyComponent: true });
  }
  const lib = local();
  const theirs = holdsUsers(shapes); // before the call: it may move the original
  const comp = lib.createComponent(shapes);
  if (!comp) return notApplied('the new component');
  const split = path === undefined && name ? splitFull(name) : { path, name };
  if (split.name) comp.name = split.name;
  if (split.path !== undefined && split.path !== '') comp.path = split.path;
  if (annotation !== undefined) comp.annotation = annotation;
  const after = allComponents(local()).find((c) => c.id === comp.id);
  if (!after) return notApplied('the new component');
  if (split.name && after.name !== split.name) return notApplied(`the component name "${split.name}"`, { componentId: comp.id });
  if (split.path && after.path !== split.path) return notApplied(`the component path "${split.path}"`, { componentId: comp.id });
  const { mainInstanceId } = mainInfo(after);
  const same = sameName(after);
  return ok(`Component "${fullName(after)}" created.${same.note}`, { componentId: after.id, mainInstanceId, name: after.name, path: after.path, ...same.ids, ...asMade(theirs ? [] : [after.id]) });
}

export function handleModifyComponent(payload) {
  const { componentId, path, annotation } = payload ?? {};
  if (badName(payload?.name)) return fail(badName(payload.name));
  const name = payload?.name?.trim();
  const refused = noteRefusal(annotation);
  if (refused) return refused;
  const r = findComponent(componentId);
  if (r.error) return fail(r.error);
  if (r.deleted) return fail(`Component "${r.comp.name}" was deleted. Restore it with restore-component first.`);
  const c = r.comp;
  if (name !== undefined) c.name = name;
  if (path !== undefined) c.path = path;
  if (annotation !== undefined) c.annotation = annotation;
  const after = allComponents(local()).find((x) => x.id === componentId);
  if (!after) return notApplied('the component change');
  for (const [k, v] of [['name', name], ['path', path], ['annotation', annotation]]) {
    if (v !== undefined && (after[k] ?? null) !== (v ?? null)) return notApplied(`the component ${k} "${v}"`);
  }
  const updated = `Component "${fullName(after)}" updated.`;
  // An existing long note stays as it is; the user is told (D-9).
  const kept = annotation === undefined ? noteLength(after.annotation) : 0;
  if (kept > MAX_NOTE) return ok(`${updated} ${longNoteKept(kept)}`, { ...componentOut(after), noteTooLong: kept });
  return ok(updated, componentOut(after));
}

export function handleDuplicateComponent(payload) {
  const { componentId } = payload ?? {};
  if (badName(payload?.name)) return fail(badName(payload.name));
  const name = payload?.name?.trim();
  const r = liveComponent(componentId);
  if (r.error) return fail(r.error);
  const copy = r.comp.duplicate();
  if (!copy) return notApplied('the duplicate component');
  if (name) copy.name = name;
  const after = allComponents(local()).find((x) => x.id === copy.id);
  if (!after) return notApplied('the duplicate component');
  if (name && after.name !== name) return notApplied(`the name "${name}"`, { componentId: copy.id });
  const same = sameName(after);
  return ok(`Component "${fullName(after)}" created as a copy of "${fullName(r.comp)}".${same.note}`, { ...componentOut(after), ...same.ids, ...asMade([after.id]), ...asInside(after.mainInstance?.()) });
}

export function handleDeleteComponent(payload) {
  const { componentId } = payload ?? {};
  const r = findComponent(componentId);
  if (r.error) return fail(r.error);
  if (r.lib.id !== local()?.id) return fail(`Component "${r.comp.name}" is in library "${r.lib.name}". Delete it in that file.`);
  if (r.deleted) return ok(`Component "${r.comp.name}" was already deleted.`, { componentId, deleted: true });
  const label = fullName(r.comp);
  r.comp.remove();
  if (allComponents(local()).some((c) => c.id === componentId)) return notApplied(`deleting component "${label}"`);
  return ok(`Component "${label}" deleted. restore-component can bring it back.`, { componentId, deleted: true });
}

export function handleRestoreComponent(payload) {
  const { componentId } = payload ?? {};
  const r = findComponent(componentId);
  if (r.error) return fail(r.error);
  if (!r.deleted) return ok(`Component "${r.comp.name}" is not deleted.`, componentOut(r.comp));
  r.comp.restore();
  const after = allComponents(local()).find((c) => c.id === componentId);
  if (!after) return notApplied(`restoring component "${r.comp.name}"`);
  return ok(`Component "${fullName(after)}" restored.`, componentOut(after));
}

// ---------- FR-3.9 place-component ----------

export async function handlePlaceComponent(payload) {
  const { componentId, libraryId, parentId, x, y, parentX, parentY, name, variant, overrides = [] } = payload ?? {};
  const found = liveComponent(componentId, libraryId);
  let parent = null;
  let target = null;
  return runComposite({
    name: 'place-component',
    preflight: () => {
      const problems = [];
      if (found.error) {
        problems.push(found.error);
        return problems;
      }
      if (parentId) {
        const r = shapeOnCurrentPage(parentId);
        if (r.error) problems.push(r.error);
        else if (!['board', 'group'].includes(r.shape.type)) problems.push(`Parent "${r.shape.name}" is a ${r.shape.type}; use a board or a group.`);
        else parent = r.shape;
      }
      if (variant && Object.keys(variant).length) {
        if (!isVariantComp(found.comp)) problems.push(`Component "${found.comp.name}" is not in a variant set, so variant cannot be set.`);
        else {
          const v = resolveVariant(found.comp.variants, found.comp, variant);
          if (v.error) problems.push(v.error);
          else target = v;
        }
      }
      overrides.forEach((o, i) => {
        if (!o?.layer) problems.push(`Override ${i + 1} has no layer name.`);
        if (o && o.characters === undefined && o.fills === undefined && o.visible === undefined) problems.push(`Override "${o.layer}" changes nothing.`);
      });
      return problems;
    },
    run: async (ledger) => {
      const inst = found.comp.instance();
      if (!inst) throw new Error('Penpot did not create the instance');
      ledger.add({ kind: 'instance', id: inst.id, name: inst.name, remove: () => inst.remove() });
      if (!pp().currentPage?.getShapeById(inst.id)) throw new Error('Penpot did not put the instance on the open page');
      if (parent) {
        placeInParent(parent, inst);
        if (inst.parent?.id !== parent.id) throw new Error(`Penpot did not put the instance in "${parent.name}"`);
      }
      if (x !== undefined) inst.x = x;
      if (y !== undefined) inst.y = y;
      if (parentX !== undefined) inst.parentX = parentX;
      if (parentY !== undefined) inst.parentY = parentY;
      if (name) inst.name = name;
      if (name && inst.name !== name) throw new Error(`Penpot did not apply the name "${name}"`);
      if (x !== undefined && Math.abs(inst.x - x) > 0.5) throw new Error('Penpot did not apply the position');

      if (target && target.target.id !== found.comp.id) {
        const sw = switchTo(inst, found.comp.variants, target.target, target.props);
        if (!sw.switched) throw new Error(`Penpot did not switch the instance to "${target.target.name}"`);
      }
      const inside = asInside(inst);

      const appliedOverrides = [];
      const unmatchedOverrides = [];
      const ambiguousOverrides = [];
      const all = descendants(inst);
      for (const o of overrides) {
        const hits = all.filter((s) => s.name === o.layer);
        if (!hits.length) {
          unmatchedOverrides.push(o.layer);
          continue;
        }
        if (hits.length > 1) {
          ambiguousOverrides.push({ layer: o.layer, matches: hits.map(brief) });
          continue;
        }
        const s = hits[0];
        const done = [];
        if (o.characters !== undefined) {
          if (s.type !== 'text') throw new Error(`Layer "${o.layer}" is a ${s.type}, not a text, so characters cannot be set`);
          s.characters = o.characters;
          if (s.characters !== o.characters) throw new Error(`Penpot did not apply the text of "${o.layer}"`);
          done.push('characters');
        }
        if (o.fills !== undefined) {
          s.fills = o.fills;
          const after = s.fills;
          if (!Array.isArray(after) || after.length !== o.fills.length) throw new Error(`Penpot did not apply the fills of "${o.layer}"`);
          done.push('fills');
        }
        if (o.visible !== undefined) {
          s.visible = o.visible;
          if (s.visible !== o.visible) throw new Error(`Penpot did not apply the visibility of "${o.layer}"`);
          done.push('visible');
        }
        appliedOverrides.push({ layer: o.layer, shapeId: s.id, changed: done });
      }

      const notes = [
        unmatchedOverrides.length ? `No layer named ${unmatchedOverrides.map((u) => `"${u}"`).join(', ')}.` : '',
        ambiguousOverrides.length ? `Several layers named ${ambiguousOverrides.map((a) => `"${a.layer}"`).join(', ')}; not changed.` : '',
      ].filter(Boolean).join(' ');
      return ok(`Placed "${fullName(inst.component() ?? found.comp)}" as "${inst.name}".${notes ? ' ' + notes : ''}`, {
        ...inside,
        instanceId: inst.id,
        componentId: componentIdOf(inst),
        parentId: inst.parent?.id ?? null,
        appliedOverrides,
        unmatchedOverrides,
        ambiguousOverrides,
      });
    },
  });
}

// ---------- FR-3.11 manage-instance ----------

export async function handleManageInstance(payload) {
  const { shapeId, action, componentId, libraryId } = payload ?? {};
  const r = shapeOnCurrentPage(shapeId);
  if (r.error) return fail(r.error);
  const s = r.shape;
  if (!s.isComponentInstance?.()) return fail(`Shape "${s.name}" is not a component instance.`);
  const isMain = !!s.isComponentMainInstance?.();
  if (isMain && action !== 'swap') {
    return fail(`Shape "${s.name}" is the main of its component. ${action} works on copies; edit the main directly.`);
  }
  switch (action) {
    case 'detach': {
      noteDetach(s);
      s.detach();
      const after = pp().currentPage.getShapeById(shapeId);
      if (after?.isComponentInstance?.()) {
        forgetDetach(shapeId);
        return notApplied(`detaching "${s.name}"`);
      }
      return ok(`"${s.name}" is no longer linked to its component.`, { shapeId, action });
    }
    case 'reset-overrides':
      s.resetOverrides();
      return ok(`Overrides of "${s.name}" reset to the main component.`, { shapeId, action });
    case 'push-to-main':
      s.updateMain();
      if (!(await savedByPenpot())) return notApplied(`pushing "${s.name}" to its main component: it took the change back`);
      return ok(`Changes of "${s.name}" pushed to the main component "${s.component()?.name}".`, { shapeId, action, componentId: componentIdOf(s) });
    case 'swap': {
      if (isMain) return fail(`Shape "${s.name}" is the main of its component and cannot be swapped.`);
      if (!componentId) return fail('swap needs componentId.');
      const t = liveComponent(componentId, libraryId);
      if (t.error) return fail(t.error);
      s.swapComponent(t.comp);
      const now = pp().currentPage.getShapeById(shapeId) ?? Array.from(pp().currentPage.findShapes({}) ?? []).find((x) => x.parent?.id === s.parent?.id && componentIdOf(x) === t.comp.id);
      if (componentIdOf(now ?? s) !== t.comp.id) return notApplied(`swapping "${s.name}" to "${t.comp.name}"`);
      return ok(`"${s.name}" now uses component "${fullName(t.comp)}".`, { shapeId: (now ?? s).id, action, componentId: t.comp.id });
    }
    default:
      return fail(`Unknown action "${action}". Use detach, reset-overrides, push-to-main or swap.`);
  }
}

// ---------- FR-3.12 create-variant-set ----------

export async function handleCreateVariantSet(payload) {
  const { componentIds = [], properties = [] } = payload ?? {};
  const comps = [];
  const mains = [];
  let page = null;
  return runComposite({
    name: 'create-variant-set',
    preflight: () => {
      const problems = [];
      const ids = [...new Set(componentIds)];
      if (ids.length < 2) problems.push('A variant set needs at least 2 different components.');
      for (const id of ids) {
        const r = findComponent(id);
        if (r.error) { problems.push(r.error); continue; }
        if (r.deleted) { problems.push(`Component "${r.comp.name}" was deleted. Restore it first.`); continue; }
        if (r.lib.id !== local()?.id) { problems.push(`Component "${r.comp.name}" is in library "${r.lib.name}"; only local components can be combined.`); continue; }
        if (isVariantComp(r.comp)) { problems.push(`Component "${r.comp.name}" is already in a variant set; use modify-variant-set.`); continue; }
        const m = mainInfo(r.comp);
        if (!m.main) { problems.push(`Component "${r.comp.name}" has no main instance.`); continue; }
        comps.push(r.comp);
        mains.push(m);
      }
      const pagesUsed = [...new Set(mains.map((m) => m.mainInstancePageId))];
      if (pagesUsed.length > 1) {
        problems.push(`The main components are on different pages (${[...new Set(mains.map((m) => m.page?.name))].join(', ')}). Move them to one page first.`);
      } else page = mains[0]?.page ?? null;
      const names = properties.map((p) => String(p?.name ?? '').trim());
      if (!properties.length) problems.push('Give at least one property.');
      if (names.some((n) => !n)) problems.push('Every property needs a name.');
      if (new Set(names).size !== names.length) problems.push('Property names must be unique.');
      for (const p of properties) {
        const missing = ids.filter((id) => !String(p?.values?.[id] ?? '').trim());
        if (missing.length) problems.push(`Property "${p.name}" has no value for ${missing.length} component(s): ${missing.join(', ')}.`);
      }
      const keys = ids.map((id) => properties.map((p) => p?.values?.[id]).join('\u0000'));
      if (new Set(keys).size !== keys.length) problems.push('Two components would have the same values; each component needs its own combination.');
      return problems;
    },
    run: async () => {
      let openedPage = null;
      const from = pp().currentPage?.id;
      if (page && pp().currentPage?.id !== page.id) {
        await pp().openPage(page);
        if (pp().currentPage?.id !== page.id) throw new Error(`Penpot did not open page "${page.name}"`);
        openedPage = { id: page.id, name: page.name, from };
      }
      // from here on a failure says which page it left open (SRS-37 FR-7.1)
      try {
        const container = pp().createVariantFromComponents(mains.map((m) => m.main));
        // S-4: null with no error and nothing changed on input Penpot does not accept
        if (!container) throw new Error('Penpot did not combine the components (it returned nothing)');
        const variants = container.variants ?? comps[0].variants;
        if (!variants) throw new Error('Penpot did not create the variant set');
        const want = properties.map((p) => p.name.trim());
        while (variants.properties.length < want.length) variants.addProperty();
        while (variants.properties.length > want.length) variants.removeProperty(variants.properties.length - 1);
        want.forEach((n, i) => {
          if (variants.properties[i] !== n) variants.renameProperty(i, n);
        });
        const members = Array.from(variants.variantComponents());
        for (const id of componentIds) {
          const vc = members.find((c) => c.id === id);
          if (!vc) throw new Error(`Component ${id} is not in the new variant set`);
          properties.forEach((p, i) => vc.setVariantProperty(i, String(p.values[id]).trim()));
        }
        // read back
        if (JSON.stringify(Array.from(variants.properties)) !== JSON.stringify(want)) {
          throw new Error(`Penpot did not apply the property names (it has ${Array.from(variants.properties).join(', ')})`);
        }
        for (const c of Array.from(variants.variantComponents())) {
          const exp = Object.fromEntries(properties.map((p) => [p.name.trim(), String(p.values[c.id] ?? '').trim()]));
          if (!sameValues(c.variantProps, exp, want)) throw new Error(`Penpot did not apply the values of "${c.name}"`);
        }
        const out = variantSetOut(variants);
        return ok(`Variant set with ${out.components.length} variants and properties ${want.join(', ')} created.${openedPage ? ` Opened page "${openedPage.name}" first.` : ''}`, {
          variantSetId: variants.id,
          containerId: container.id,
          properties: out.properties.map((p) => ({ name: p, values: out.values[p] })),
          components: out.components,
          ...(openedPage ? { openedPage } : {}),
        });
      } catch (err) {
        return fail(errorText(err), openedPage ? { openedPage } : {});
      }
    },
  });
}

// ---------- FR-3.13 switch-variant ----------

export function handleSwitchVariant(payload) {
  const { shapeId, values = {} } = payload ?? {};
  const r = shapeOnCurrentPage(shapeId);
  if (r.error) return fail(r.error);
  const s = r.shape;
  if (!s.isComponentInstance?.()) return fail(`Shape "${s.name}" is not a component instance.`);
  if (s.isComponentMainInstance?.()) return fail(`Shape "${s.name}" is a main component. switch-variant works on copies.`);
  const comp = s.component();
  if (!isVariantComp(comp)) return fail(`Component "${comp?.name}" of "${s.name}" is not in a variant set.`);
  const lib = libraryById(comp.libraryId) ?? local();
  if (lib && !allComponents(lib).some((c) => c.id === comp.id)) {
    return fail(`Component "${comp.name}" was deleted. Restore it with restore-component or pick another component.`);
  }
  const v = resolveVariant(comp.variants, comp, values);
  if (v.error) return fail(v.error);
  if (v.target.id === comp.id) return ok(`"${s.name}" already has these values.`, { shapeId, componentId: comp.id, values: { ...comp.variantProps } });
  const sw = switchTo(s, comp.variants, v.target, v.props);
  if (!sw.switched) return notApplied(`switching "${s.name}" to ${v.props.map((p) => `${p}=${v.target.variantProps[p]}`).join(', ')}`);
  return ok(`"${s.name}" switched to "${v.target.name}".`, { shapeId: s.id, componentId: v.target.id, values: { ...v.target.variantProps } });
}

// ---------- FR-3.14 modify-variant-set ----------

export function handleModifyVariantSet(payload) {
  const { variantSetId, addProperty, renameProperty, removeProperty, addVariant, setValues = [] } = payload ?? {};
  const variants = findVariantSet(variantSetId);
  if (!variants) return fail(`Variant set ${variantSetId} not found. Use get-library with include ["variantSets"].`);
  const props = () => Array.from(variants.properties ?? []);
  const changes = [];

  if (renameProperty) {
    const pos = props().indexOf(renameProperty.from);
    if (pos < 0) return fail(`No property "${renameProperty.from}". Properties: ${props().join(', ')}.`);
    if (props().includes(renameProperty.to)) return fail(`A property "${renameProperty.to}" already exists.`);
    variants.renameProperty(pos, renameProperty.to);
    if (props()[pos] !== renameProperty.to) return notApplied(`renaming "${renameProperty.from}" to "${renameProperty.to}"`);
    changes.push(`renamed ${renameProperty.from} to ${renameProperty.to}`);
  }
  if (removeProperty) {
    const pos = props().indexOf(removeProperty);
    if (pos < 0) return fail(`No property "${removeProperty}". Properties: ${props().join(', ')}.`);
    if (props().length === 1) return fail('A variant set needs at least one property.');
    variants.removeProperty(pos);
    if (props().includes(removeProperty)) return notApplied(`removing property "${removeProperty}"`);
    changes.push(`removed ${removeProperty}`);
  }
  if (addProperty) {
    const name = String(addProperty.name ?? '').trim();
    if (!name || props().includes(name)) return fail(`Property name "${name}" is empty or already used.`);
    variants.addProperty();
    const pos = props().length - 1;
    variants.renameProperty(pos, name);
    if (props()[pos] !== name) return notApplied(`adding property "${name}"`);
    if (addProperty.defaultValue !== undefined) {
      for (const c of Array.from(variants.variantComponents())) c.setVariantProperty(pos, String(addProperty.defaultValue));
    }
    changes.push(`added ${name}`);
  }
  let newComponentId = null;
  if (addVariant) {
    const before = new Set(Array.from(variants.variantComponents()).map((c) => c.id));
    variants.addVariant();
    const added = Array.from(variants.variantComponents()).find((c) => !before.has(c.id));
    if (!added) return notApplied('the new variant');
    newComponentId = added.id;
    if (addVariant.values) setValues.push({ componentId: added.id, values: addVariant.values });
    changes.push(`added variant ${added.id}`);
  }
  for (const { componentId, values = {} } of setValues) {
    const c = Array.from(variants.variantComponents()).find((x) => x.id === componentId);
    if (!c) return fail(`Component ${componentId} is not in this variant set.`);
    for (const [p, value] of Object.entries(values)) {
      const pos = props().indexOf(p);
      if (pos < 0) return fail(`No property "${p}". Properties: ${props().join(', ')}.`);
      c.setVariantProperty(pos, String(value));
    }
    const after = Array.from(variants.variantComponents()).find((x) => x.id === componentId);
    for (const [p, value] of Object.entries(values)) {
      if ((after?.variantProps?.[p] ?? '') !== String(value)) return notApplied(`${p}=${value} on "${c.name}"`);
    }
    changes.push(`set values of ${c.name}`);
  }
  if (!changes.length) return fail('Nothing to change: give addProperty, renameProperty, removeProperty, addVariant or setValues.');
  return ok(`Variant set updated: ${changes.join('; ')}.`, { ...variantSetOut(variants), ...(newComponentId ? { newComponentId, ...asMade([newComponentId]) } : {}) });
}

// ---------- registry ----------

const instanceWrite = { undo: true, pageWrite: true };

export const componentHandlers = {
  [Q.GET_LIBRARY]: { run: handleGetLibrary, gate: {} },
  [Q.CREATE_COMPONENT]: { run: handleCreateComponent, gate: instanceWrite },
  [Q.MODIFY_COMPONENT]: { run: handleModifyComponent, gate: { undo: true } },
  [Q.DUPLICATE_COMPONENT]: { run: handleDuplicateComponent, gate: { undo: true } },
  [Q.DELETE_COMPONENT]: { run: handleDeleteComponent, gate: { undo: true, destructive: true, operation: 'delete-component' } },
  [Q.RESTORE_COMPONENT]: { run: handleRestoreComponent, gate: { undo: true } },
  [Q.PLACE_COMPONENT]: { run: handlePlaceComponent, gate: instanceWrite },
  [Q.MANAGE_INSTANCE]: { run: handleManageInstance, gate: instanceWrite },
  [Q.CREATE_VARIANT_SET]: { run: handleCreateVariantSet, gate: { undo: true, pageRead: (_p, r) => !!r.payload?.openedPage } },
  [Q.SWITCH_VARIANT]: { run: handleSwitchVariant, gate: instanceWrite },
  [Q.MODIFY_VARIANT_SET]: { run: handleModifyVariantSet, gate: { undo: true } },
};

