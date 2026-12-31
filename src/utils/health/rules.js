// SRS-25 FR-6.2: the six health rules of the first version. Pure: each rule gives drafts from the data of
// sources.toDs; runHealth makes the findings, in one order for one file whatever the order of the reads (FR-4.5).
// A finding has no layers: `subject` names the asset (SRS-26 FR-2.4).
import { findingKey } from '../../plugin/beautyRules/shared';
import { blend, contrast } from '../../plugin/colourMath';
import { MESSAGES, WHAT_TO_DO } from '../../assets/healthTexts';
import { relocationBuilt } from '../relocationSwitch';
import { HOME, familyOf, inHome, placeKind, placesWords, strayTarget } from '../dsHome';
import { GENERIC_NAME_WORDS } from '../surfaceTree';
import { safeName } from '../selectionContext';
import { colourOf, resolveThemes } from './tokenResolver';

export const FEW_UNITS = 5;
export const MAX_PAIRS = 2000;
export const THIS_FILE = 'this file';
/** The errors of File.validate() that are about a component or a variant (D-5.2-8). */
export const COMPONENT_ERROR = /component|variant|main|copy|instance|slot|head/i;
const DEFAULT_NAME = new RegExp(`^(${[...GENERIC_NAME_WORDS, 'Component'].join('|')})( \\d+)?$`);

const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const labelOf = (asset) => (asset.path ? `${asset.path} / ${asset.name}` : asset.name);
const shown = (asset) => safeName(labelOf(asset));

function subjectOf(ds, assetType, asset, extra = {}) {
  return { assetType, id: asset.id, libraryId: ds.file.id, libraryName: THIS_FILE, name: asset.name, path: asset.path ?? '', ...extra };
}
const mainOf = (ds, c) => {
  const top = ds.tops.find((t) => t.id === c.top);
  if (!c.main || !top) return {};
  const pageId = top.type === 'page' ? top.id : top.pageId;
  return { mainId: c.main, mainPageId: pageId, mainPageName: safeName(ds.pages.find((p) => p.id === pageId)?.name ?? top.name) };
};
const component = (ds, c) => subjectOf(ds, 'component', c, mainOf(ds, c));

/** One draft; `value` is what makes it a new finding when it changes (FR-6.7). */
const draft = ({ level = 'warning', variant, value = variant, subject, ids = [subject.id], ratios, message, todo, measured = {} }) =>
  ({ level, variant, value, subject, ids, ratios, message, todo, measured });

/** A plain component, or a variant set as one: its members by unit id (the set), in Penpot's order. */
function unitGroups(ds) {
  const groups = new Map();
  for (const c of ds.components) {
    const id = c.set ?? c.unit ?? c.id;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(c);
  }
  return [...groups.values()].map((list) => [...list].sort(byId));
}

function outOfPlace(ds) {
  if (!ds.homeKnown) return [];
  const words = placesWords(ds.home.places);
  const components = new Map(ds.components.map((c) => [c.id, c]));
  return ds.units.filter((u) => !inHome(u, ds.home)).map((unit) => {
    const c = [...unit.componentIds].sort().map((id) => components.get(id)).find(Boolean);
    if (!c) return null;
    const kind = placeKind(unit, ds.home);
    const { top } = unit;
    const loose = top.type === 'page';
    const page = safeName(loose ? top.name : ds.pages.find((p) => p.id === top.pageId)?.name ?? '');
    const onHomePage = ds.home.places.some((p) => p.pageId === (loose ? top.id : top.pageId));
    const name = shown(c);
    let message;
    if (kind === 'W-1') message = loose ? MESSAGES.stray.loose(name, page, words) : MESSAGES.stray.screen(name, safeName(top.name), words);
    else if (loose) message = MESSAGES.stray.loosePage(name, page, words);
    else if (onHomePage) message = MESSAGES.stray.second(name, HOME.board, page, words);
    else message = MESSAGES.stray.page(name, page, words);
    // FR-5.11: what Plan the move can do depends on the page the unit would go to
    const moves = relocationBuilt();
    const away = moves && strayTarget(unit, ds.home, ds.units).pageId !== top.pageId;
    const todo = (away && WHAT_TO_DO.otherPage) || (moves && kind === 'W-2' && WHAT_TO_DO.secondBoard) || WHAT_TO_DO['H-1'];
    return draft({ variant: kind, value: `${kind}:${top.id}`, subject: component(ds, c), message, todo });
  }).filter(Boolean);
}

function unclearNames(ds) {
  const out = [];
  const todo = WHAT_TO_DO['H-3'];
  const families = new Map(); // lower case -> spelling -> components
  for (const members of unitGroups(ds)) {
    const [first] = members;
    const parts = [...(first.path ? first.path.split('/') : []), first.name].map((p) => p.trim());
    const value = labelOf(first);
    const generic = parts.find((p) => DEFAULT_NAME.test(p));
    if (generic !== undefined) {
      out.push(draft({ variant: 'default', value: `default:${value}`, subject: component(ds, first), message: MESSAGES.defaultName(shown(first), safeName(generic)), todo }));
    }
    if (parts.includes('')) {
      out.push(draft({ level: 'hint', variant: 'empty', value: `empty:${value}`, subject: component(ds, first), message: MESSAGES.emptyPart(shown(first)), todo }));
    }
    for (const c of members.filter((m) => m.variantError)) {
      out.push(draft({ variant: 'variant', value: `variant:${labelOf(c)}:${c.variantError}`, subject: component(ds, c), message: MESSAGES.invalidVariant(safeName(c.variantError)), todo }));
    }
    const family = familyOf(first.path, first.name);
    if (!family) continue;
    const key = family.toLowerCase();
    if (!families.has(key)) families.set(key, new Map());
    const spellings = families.get(key);
    spellings.set(family, [...(spellings.get(family) ?? []), first]);
  }
  for (const spellings of families.values()) {
    if (spellings.size < 2) continue;
    const names = [...spellings.keys()].sort();
    const [first] = [...spellings.values()].flat().sort(byId);
    out.push(draft({ level: 'hint', variant: 'case', value: `case:${names.join('|')}`, subject: component(ds, first), message: MESSAGES.family(names.map((n) => safeName(n))), todo }));
  }
  return out;
}

/** The groups of two or more with one `keyOf`, each in id order; null keys are left out. */
function equals(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (key === null) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups].filter(([, list]) => list.length > 1).map(([key, list]) => [key, [...list].sort(byId)]);
}

const percentOf = (c) => Math.round((c.opacity ?? 1) * 100);
const STYLE_FIELDS = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'textTransform'];

function duplicates(ds) {
  const out = [];
  const todo = WHAT_TO_DO['H-4'];
  const named = new Set(); // the sets already said, so that equal values of the same ones are not said again
  const add = (type, variant, value, list, message, level) => {
    const [first] = list;
    out.push(draft({ level, variant, value, subject: type === 'component' ? component(ds, first) : subjectOf(ds, type, first), ids: list.map((a) => a.id), message, todo }));
  };
  const units = unitGroups(ds).map(([first]) => ({ ...first, id: first.set ?? first.id, component: first }));
  for (const [type, items] of [['component', units], ['colour', ds.colours], ['typography', ds.typographies]]) {
    for (const [label, list] of equals(items, labelOf)) {
      const assets = type === 'component' ? list.map((u) => u.component).sort(byId) : list;
      named.add(assets.map((a) => a.id).join());
      add(type, 'name', `name:${type}:${label}`, assets, MESSAGES.sameName(list.length, type, safeName(label)));
    }
  }
  const solid = (c) => (c.color && !c.gradient && !c.image ? `${c.path}|${c.color.toLowerCase()}|${percentOf(c)}` : null);
  for (const [value, list] of equals(ds.colours, solid)) {
    if (named.has(list.map((c) => c.id).join())) continue;
    add('colour', 'value', `value:${value}`, list, MESSAGES.sameColour(list.map(shown), list[0].color.toUpperCase(), percentOf(list[0])), 'hint');
  }
  const style = (t) => (t.complete ? JSON.stringify(STYLE_FIELDS.map((f) => t[f] ?? null)) : null);
  for (const [value, list] of equals(ds.typographies, style)) {
    if (named.has(list.map((t) => t.id).join())) continue;
    add('typography', 'style', `style:${value}`, list, MESSAGES.sameStyle(list.map(shown)), 'hint');
  }
  return out;
}

const tokenSubject = (ds, name, token) => subjectOf(ds, 'token', { id: token.tokenId, name, path: token.setName });

function brokenTokens(ds, resolved) {
  const out = [];
  const todo = WHAT_TO_DO['H-6'];
  for (const view of resolved.views) {
    const theme = view.name === null ? null : safeName(view.name);
    const depends = new Map();
    for (const t of view.tokens.values()) if (t.error === 'depends') depends.set(t.ref, (depends.get(t.ref) ?? 0) + 1);
    for (const [name, t] of view.tokens) {
      const found = (variant, value, message) => out.push(draft({ variant, value: `${variant}:${value}:${view.id}`, subject: tokenSubject(ds, name, t), message, todo }));
      const on = depends.get(name) ?? 0;
      if (t.error === 'missing') found('missing', t.ref, MESSAGES.missing(safeName(name), safeName(t.ref), theme, on));
      else if (t.error === 'empty') found('empty', '', MESSAGES.noValue(safeName(name), theme, on));
      // one finding for a circle, at its first member
      else if (t.error === 'circle' && t.circle[0] === name) found('circle', t.circle.join(), MESSAGES.circle(t.circle.map(safeName), theme, on));
    }
  }
  return out;
}

const partsOf = (name) => name.toLowerCase().split('.');
const OUT = /disabled|inverse/i;
const isOn = (name) => partsOf(name).at(-1).startsWith('on-');

/**
 * The colour an `on-X` token names: the `X` beside it. One under `text` has no such neighbour, so it is the `X`
 * without `text` in its path, else the only `X` that is no text colour.
 */
function namedBy(name, names) {
  const parts = partsOf(name);
  const x = parts.pop().slice(3);
  // a border is no background for text
  const colours = names.filter((n) => !isOn(n) && !partsOf(n).includes('border'));
  const find = (path) => colours.find((n) => partsOf(n).join('.') === path);
  if (!parts.includes('text')) return find([...parts, x].join('.'));
  const same = find([...parts.filter((p) => p !== 'text'), x].join('.'));
  if (same) return same;
  const others = colours.filter((n) => partsOf(n).at(-1) === x && !partsOf(n).includes('text'));
  return others.length === 1 ? others[0] : undefined;
}

/** The pairs of a view: each `text` token on each `surface` token, and each `on-X` on the `X` it names. */
function pairsOf(colours) {
  const pairs = new Map();
  const add = (text, surface) => { if (text !== surface) pairs.set(`${text}|${surface}`, [text, surface]); };
  const names = [...colours.keys()].filter((n) => !OUT.test(n));
  const surfaces = names.filter((n) => partsOf(n).includes('surface') && !isOn(n));
  for (const name of names) {
    if (isOn(name)) {
      const named = namedBy(name, names);
      if (named) add(name, named);
    } else if (partsOf(name).includes('text')) surfaces.forEach((s) => add(name, s));
  }
  return [...pairs.values()];
}

function lowContrast(ds, resolved) {
  const out = [];
  const unknown = new Set();
  for (const view of resolved.views) {
    const theme = view.name === null ? null : safeName(view.name);
    const colours = new Map([...view.tokens].filter(([, t]) => t.type === 'color'));
    const pairs = pairsOf(colours);
    ds.coverage.pairs += pairs.length;
    if (pairs.length > MAX_PAIRS) ds.coverage.contrastCut = true;
    for (const [textName, surfaceName] of pairs.slice(0, MAX_PAIRS)) {
      const text = colours.get(textName);
      const surface = colours.get(surfaceName);
      const fg = colourOf(text.value);
      const bg = colourOf(surface.value);
      if (!fg || !bg || bg.a < 1) {
        // also with a broken token: H-6 says the token, and the pair was still not measured (FR-4.3)
        unknown.add(`${view.id}|${textName}|${surfaceName}`);
        continue;
      }
      const exact = contrast(blend(fg, fg.a, bg), bg);
      if (exact >= 4.5) continue;
      const ratio = Math.floor(exact * 10 + 1e-9) / 10;
      const large = exact >= 3;
      const words = large ? MESSAGES.contrastLarge : MESSAGES.contrastLow;
      out.push(draft({
        level: large ? 'hint' : 'warning', variant: 'contrast', value: `${surfaceName}:${view.id}`, ratios: [ratio],
        subject: tokenSubject(ds, textName, text), message: words(safeName(textName), safeName(surfaceName), ratio, theme),
        todo: WHAT_TO_DO['H-8'], measured: { ratio, surface: surfaceName },
      }));
    }
  }
  ds.coverage.contrastUnknown = unknown.size;
  return out;
}

function brokenInPenpot(ds) {
  const out = ds.components.filter((c) => c.noMain).map((c) => draft({
    variant: 'no-main', subject: component(ds, c), message: MESSAGES.noMain(shown(c)), todo: WHAT_TO_DO.noMain,
  }));
  for (const e of ds.errors) {
    if (!COMPONENT_ERROR.test(String(e.code))) continue;
    const c = ds.components.find((x) => x.main && x.main === e.shapeId);
    const text = safeName(e.hint || e.code);
    out.push(draft({
      variant: 'error', value: `error:${e.code}`, todo: '',
      subject: c ? component(ds, c) : subjectOf(ds, 'library', { id: ds.file.id, name: THIS_FILE }),
      ids: c ? [c.id] : [ds.file.id, String(e.shapeId)],
      message: c ? text : MESSAGES.errorAt(text, e.pageId, e.shapeId),
    }));
  }
  return out;
}

export const HEALTH_RULES = Object.freeze([
  { id: 'H-1', area: 'place', run: outOfPlace, needsSystem: true },
  { id: 'H-3', area: 'names', run: unclearNames, needsSystem: true },
  { id: 'H-4', area: 'duplicates', run: duplicates, needsSystem: true },
  { id: 'H-6', area: 'tokens', run: brokenTokens },
  { id: 'H-8', area: 'contrast', run: lowContrast, needsSystem: true },
  { id: 'H-10', area: 'integrity', run: brokenInPenpot },
]);

const LEVEL_RANK = { warning: 0, hint: 1 };
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** The units of the names, so that a file whose places were not all read is not taken for a small one. */
const unitCount = (ds) => new Set(ds.components.filter((c) => !c.noMain).map((c) => c.set ?? c.id)).size;

/** A file whose names were not read is not known to be small. */
export const fewUnits = (ds) => ds.namesRead && unitCount(ds) < FEW_UNITS;

/**
 * @param {object} ds from sources.toDs; the rules write what they could not measure into `ds.coverage`
 * @param {{ rules?: string[] }} options the ids of the rules that run, all of them without it;
 *   `anySize` also runs those that wait for 5 components
 * @returns the findings, by rule, level, name and key
 */
export function runHealth(ds, { rules, anySize = false } = {}) {
  const resolved = resolveThemes(ds);
  ds.coverage = { formula: resolved.notWorkedOut, contrastUnknown: 0, contrastCut: false, pairs: 0 };
  // FR-6.6: a first component does not bring a list of complaints
  const few = !anySize && fewUnits(ds);
  const findings = [];
  const seen = new Set();
  for (const rule of HEALTH_RULES) {
    if ((rules && !rules.includes(rule.id)) || (few && rule.needsSystem)) continue;
    const own = rule.run(ds, resolved).map(({ level, variant, value, subject, ids, ratios, message, todo, measured }) => ({
      rule: rule.id, level, variant, area: rule.area, shapes: [], subject, message, fix: { text: todo }, measured,
      key: findingKey({ rule: rule.id, variant: value, shapeIds: ids, ...(ratios ? { ratios } : {}) }),
    }));
    own.sort((a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level] || compare(labelOf(a.subject), labelOf(b.subject)) || compare(a.key, b.key));
    for (const f of own) {
      if (seen.has(f.key)) continue;
      seen.add(f.key);
      findings.push(f);
    }
  }
  return findings;
}
