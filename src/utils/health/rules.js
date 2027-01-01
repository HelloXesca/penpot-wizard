// SRS-25 FR-6.2: the health rules. Pure: each rule gives drafts from the data of
// sources.toDs; runHealth makes the findings, in one order for one file whatever the order of the reads (FR-4.5).
// A finding has no layers: `subject` names the asset (SRS-26 FR-2.4).
import { findingKey } from '../../plugin/beautyRules/shared';
import { ASSET_FIX, LIMITS, UNAVAILABLE, actionFor } from '../fixActions';
import { blend, contrast } from '../../plugin/colourMath';
import { MESSAGES, WHAT_TO_DO } from '../../assets/healthTexts';
import { relocationBuilt } from '../relocationSwitch';
import { HOME, familyOf, inHome, placeKind, placesWords, strayTarget } from '../dsHome';
import { GENERIC_NAME_WORDS } from '../surfaceTree';
import { safeName } from '../selectionContext';
import { cleanLine } from '../beautySuggestions';
import { colourOf, refsOf, resolveThemes, stringsOf, viewedSets } from './tokenResolver';

export const FEW_UNITS = 5;
export const MAX_PAIRS = 2000;
export const THIS_FILE = 'this file';
// The thresholds of H-2 and H-5 are placeholders, named in the rule export
export const SYSTEM_SHARE = 0.8;
export const SYSTEM_ASSETS = 5;
export const GAP_MIN = 0.75;
/** The same list as the line about states of the skill `ui-components` (FR-3.2). */
export const INTERACTIVE = Object.freeze(['button', 'input', 'select', 'checkbox', 'radio', 'toggle', 'tab', 'link']);
const INTERACTIVE_WORD = new RegExp(`^(${INTERACTIVE.join('|')})(s|es)?$`);
const STATE_WORDS = { disabled: ['disabled'], focus: ['focus', 'focused', 'focusvisible'] };
// `Disabled=true`: the state is the name of the property
const SWITCHED_ON = /^(true|yes|on)$/i;
const REFERENCE = /^\{[^{}"]+\}$/;
/** The errors of File.validate() that are about a component or a variant (D-5.2-8). */
export const COMPONENT_ERROR = /component|variant|main|copy|instance|slot|head/i;
const DEFAULT_NAME = new RegExp(`^(${[...GENERIC_NAME_WORDS, 'Component'].join('|')})( \\d+)?$`);

const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const labelOf = (asset) => (asset.path ? `${asset.path} / ${asset.name}` : asset.name);
const shown = (asset) => safeName(labelOf(asset));

function subjectOf(ds, assetType, asset, extra = {}) {
  return { assetType, id: asset.id, libraryId: ds.file.id, libraryName: ds.libraryName ?? THIS_FILE, name: asset.name, path: asset.path ?? '', ...extra };
}
const mainOf = (ds, c) => {
  const top = ds.tops.find((t) => t.id === c.top);
  if (!c.main || !top) return {};
  const pageId = top.type === 'page' ? top.id : top.pageId;
  return { mainId: c.main, mainPageId: pageId, mainPageName: safeName(ds.pages.find((p) => p.id === pageId)?.name ?? top.name) };
};
const component = (ds, c) => subjectOf(ds, 'component', c, mainOf(ds, c));

/** One draft; `value` is what makes it a new finding when it changes (FR-6.7). */
const draft = ({ level = 'warning', variant, value = variant, subject, ids = [subject.id], ratios, message, todo, measured = {}, ask, action }) =>
  ({ level, variant, value, subject, ids, ratios, message, todo, measured, ask, action });

const rawOf = (asset) => asset.raw ?? asset;

const LISTS = { component: 'components', colour: 'colours', typography: 'typographies' };

/** The changes whose new folder and name another asset will also have; a variant set counts once. */
function takenNames(ds, changes) {
  const keyOf = (a) => a.set ?? a.id;
  const next = new Map(changes.map((c) => {
    const moved = { ...c.asset, [c.field]: cleanLine(c.to) };
    return [`${c.type}:${keyOf(c.asset)}`, labelOf(moved)];
  }));
  const holders = new Map();
  for (const type of new Set(changes.map((c) => c.type))) {
    for (const a of ds[LISTS[type]]) {
      const key = `${type}:${keyOf(a)}`;
      const label = `${type}:${next.get(key) ?? labelOf(a)}`;
      holders.set(label, (holders.get(label) ?? new Set()).add(key));
    }
  }
  return new Set(changes.filter((c) => holders.get(`${c.type}:${next.get(`${c.type}:${keyOf(c.asset)}`)}`)?.size > 1));
}

/** SRS-25 FR-6.3: the button that writes `to` into one field of each asset; `changes` is `[{ type, asset, field, to }]`. */
function assetFix(ds, kind, changes) {
  const taken = changes.slice(0, LIMITS[kind]);
  const variantSet = ({ type, asset }) => type === 'component' && !!asset.set;
  const taken_ = takenNames(ds, taken);
  return actionFor(kind, {
    targets: taken.map((c) => ({ type: 'asset', id: c.asset.id, libraryId: ds.file.id })),
    expects: taken.map((c) => [{
      assetType: c.type, name: rawOf(c.asset).name, path: rawOf(c.asset).path, field: c.field, to: c.to,
      ...(variantSet(c) ? { variantSet: true } : {}), ...(taken_.has(c) ? { taken: true } : {}),
    }]),
    lossless: false,
    unavailable: taken.every((c) => ASSET_FIX[c.field][variantSet(c) ? 'variantSet' : c.type]) ? null : UNAVAILABLE.asset,
    ...(changes.length > taken.length ? { total: changes.length } : {}),
  });
}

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

const foldersOf = (path) => String(path ?? '').split('/').map((p) => p.trim()).filter(Boolean);

/** W-3: a colour outside the first folder that at least 80% of the colours share; text styles the same among themselves. */
function outsideFolderOf(ds, type, assets) {
  if (assets.length < SYSTEM_ASSETS) return [];
  const first = (a) => foldersOf(a.path)[0] ?? '';
  const spellings = new Map();
  for (const a of assets) {
    const key = first(a).toLowerCase();
    if (!spellings.has(key)) spellings.set(key, []);
    spellings.get(key).push(first(a));
  }
  const [key] = [...spellings].find(([k, list]) => k && list.length >= SYSTEM_SHARE * assets.length) ?? [];
  if (!key) return [];
  const rawFirst = (a) => foldersOf(rawOf(a).path)[0] ?? '';
  const folder = assets.filter((a) => first(a).toLowerCase() === key).map(rawFirst).sort()[0];
  return assets.filter((a) => first(a).toLowerCase() !== key).map((a) => {
    const to = [folder, ...foldersOf(rawOf(a).path)].join(' / ');
    return draft({
      level: 'hint', variant: 'W-3', value: `W-3:${a.path}`, subject: subjectOf(ds, type, a), measured: { to: cleanLine(to) },
      message: MESSAGES.outsideFolder(shown(a), safeName(first(a)), safeName(folder)), todo: WHAT_TO_DO.move(safeName(to)),
      action: assetFix(ds, 'move-asset-folder', [{ type, asset: a, field: 'path', to }]),
    });
  });
}

const kindOfToken = (t) => {
  // a composite value is judged by all its texts
  const texts = (t.value && typeof t.value === 'object' ? stringsOf(t.value) : [String(t.value ?? '')]).map((s) => s.trim()).filter(Boolean);
  if (!texts.length) return null;
  if (texts.every((s) => REFERENCE.test(s))) return 'reference';
  // a value with a reference and something else is of no kind
  return texts.some((s) => s.includes('{')) ? null : 'plain';
};

/** W-5: a plain value in a set of references, or a reference in a set of plain values. */
function wrongKindOfSet(ds) {
  const viewed = viewedSets(ds);
  const out = [];
  for (const set of ds.sets.filter((s) => viewed.has(s.setId))) {
    const kinds = set.tokens.map((t) => [t, kindOfToken(t)]).filter(([, k]) => k);
    if (kinds.length < SYSTEM_ASSETS) continue;
    const role = ['reference', 'plain'].find((k) => kinds.filter(([, x]) => x === k).length >= SYSTEM_SHARE * kinds.length);
    if (!role) continue;
    for (const [t, kind] of kinds) {
      if (kind === role) continue;
      out.push(draft({
        level: 'hint', variant: 'W-5', value: `W-5:${set.name}`, subject: tokenSubject(ds, t.name, { tokenId: t.id, setName: set.name }),
        message: MESSAGES.wrongSet(safeName(t.name), safeName(set.name), kind === 'plain'), todo: WHAT_TO_DO.otherSet, ask: false,
      }));
    }
  }
  return out;
}

const wrongFolder = (ds) => [
  ...outsideFolderOf(ds, 'colour', ds.colours), ...outsideFolderOf(ds, 'typography', ds.typographies), ...wrongKindOfSet(ds),
];

export const isInteractive = (family) => family.toLowerCase().split(/[^a-z0-9]+/).some((w) => INTERACTIVE_WORD.test(w));

/** The units by family (§4 of SRS-25). */
function familiesOf(ds) {
  const families = new Map();
  for (const members of unitGroups(ds)) {
    const family = familyOf(members[0].path, members[0].name);
    if (!family) continue;
    const key = family.toLowerCase();
    if (!families.has(key)) families.set(key, { family, units: [] });
    families.get(key).units.push(members);
  }
  return [...families.values()];
}

/** The combinations of a variant set that do not exist, when only a few are missing; else null. */
function gapsOf(members) {
  const props = members.map((m) => m.props).filter(Boolean);
  const keys = Object.keys(props[0] ?? {}).sort();
  if (keys.length < 2) return null;
  const valuesOf = (p) => keys.map((k) => String(p[k] ?? ''));
  const values = keys.map((k, i) => [...new Set(props.map((p) => valuesOf(p)[i]))].sort());
  const total = values.reduce((n, list) => n * list.length, 1);
  const have = new Set(props.map((p) => JSON.stringify(valuesOf(p))));
  if (have.size >= total || have.size < GAP_MIN * total) return null;
  const all = values.reduce((rows, list) => rows.flatMap((row) => list.map((v) => [...row, v])), [[]]);
  const missing = all.filter((row) => !have.has(JSON.stringify(row))).map((row) => row.map((v, i) => `${keys[i]}=${v}`).join(', '));
  return { total, missing };
}

function missingStates(ds) {
  const out = [];
  const todo = WHAT_TO_DO['H-5'];
  for (const { family, units } of familiesOf(ds)) {
    const members = units.flat().sort(byId);
    // a single component has no states to compare
    if (isInteractive(family) && members.length > 1) {
      const words = new Set(members.flatMap((m) => [labelOf(m), ...Object.entries(m.props ?? {}).flatMap(([k, v]) => (SWITCHED_ON.test(v) ? [k, v] : [v]))])
        // `isDisabled` is two words
        .flatMap((text) => String(text).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/)));
      const missing = Object.keys(STATE_WORDS).filter((state) => !STATE_WORDS[state].some((w) => words.has(w))).sort();
      if (missing.length) {
        out.push(draft({
          level: 'hint', variant: 'states', value: `states:${missing.join()}`, subject: component(ds, members[0]),
          message: MESSAGES.noState(safeName(family), missing), todo,
        }));
      }
    }
    for (const list of units.filter((u) => u[0].set)) {
      const gaps = gapsOf(list);
      if (!gaps) continue;
      out.push(draft({
        level: 'hint', variant: 'gaps', value: `gaps:${gaps.missing.join(';')}`, subject: component(ds, list[0]), todo,
        message: MESSAGES.gaps(safeName(family), gaps.total - gaps.missing.length, gaps.total, gaps.missing.map((m) => safeName(m))),
      }));
    }
  }
  return out;
}

const DOCUMENTATION = [HOME.documentation, HOME.documentationOld].map((n) => n.toLowerCase());

function notDocumented(ds) {
  const out = [];
  const homePages = new Set((ds.home.places ?? []).map((p) => p.pageId));
  const documented = ds.pages.some((p) => homePages.has(p.id) && (p.boards ?? []).some((b) => DOCUMENTATION.includes(String(b.name).trim().toLowerCase())));
  // a home that was not found from every component says nothing about its boards
  if (ds.homeKnown && !documented) {
    out.push(draft({
      level: 'hint', variant: 'board', subject: subjectOf(ds, 'library', { id: ds.file.id, name: THIS_FILE }),
      message: MESSAGES.noBoard, todo: WHAT_TO_DO.noBoard,
    }));
  }
  for (const { family, units } of familiesOf(ds)) {
    if (!isInteractive(family)) continue;
    for (const members of units.filter((u) => u.every((m) => !String(m.note ?? '').trim()))) {
      out.push(draft({ level: 'hint', variant: 'note', subject: component(ds, members[0]), message: MESSAGES.noNote(shown(members[0])), todo: WHAT_TO_DO['H-9'] }));
    }
  }
  return out;
}

/** The units of the rarer spellings take the most used one; on a tie the first in sort order stays. */
function sameSpelling(ds, names, spellings) {
  const kept = names.reduce((best, n) => (spellings.get(n).length > spellings.get(best).length ? n : best));
  const [model] = [...spellings.get(kept)].sort(byId);
  const family = familyOf(rawOf(model).path, rawOf(model).name);
  const changes = names.filter((n) => n !== kept).flatMap((n) => spellings.get(n)).sort(byId).map((asset) => {
    const { path } = rawOf(asset);
    const rest = String(path ?? '').split('/').slice(1).map((p) => p.trim());
    return { type: 'component', asset, ...(path ? { field: 'path', to: [family, ...rest].join(' / ') } : { field: 'name', to: family }) };
  });
  return assetFix(ds, 'rename-asset', changes);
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
    out.push(draft({
      level: 'hint', variant: 'case', value: `case:${names.join('|')}`, subject: component(ds, first), message: MESSAGES.family(names.map((n) => safeName(n))), todo,
      action: sameSpelling(ds, names, spellings),
    }));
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

/** H-7: an asset no layer uses, from a read of every layer. Text styles are left out: a text does not say its style. */
function notUsed(ds, resolved) {
  const { uses } = ds;
  if (!uses) return [];
  const found = { components: new Set(uses.components), colours: new Set(uses.colours), tokens: new Set(uses.tokens) };
  const out = [];
  const add = (subject, asset) => out.push(draft({
    level: 'hint', variant: 'unused', value: '', subject, message: MESSAGES.unused(shown(asset)), todo: WHAT_TO_DO['H-7'], ask: false,
  }));
  for (const members of unitGroups(ds)) {
    if (members.some((m) => !m.noMain) && !members.some((m) => found.components.has(m.id))) add(component(ds, members[0]), members[0]);
  }
  // a text with mixed colours may use any of them
  if (!ds.mixedTexts) for (const c of ds.colours.filter((c) => !found.colours.has(c.id))) add(subjectOf(ds, 'colour', c), c);
  // a token that another one refers to is used
  for (const s of ds.sets) {
    for (const t of s.tokens) for (const name of refsOf(t.value)) found.tokens.add(name);
  }
  const viewed = new Set(resolved.views.flatMap((v) => [...v.tokens.values()].map((t) => t.setId)));
  for (const s of ds.sets.filter((x) => viewed.has(x.setId))) {
    for (const t of s.tokens) {
      if (found.tokens.has(t.name)) continue;
      found.tokens.add(t.name);
      add(tokenSubject(ds, t.name, { tokenId: t.id, setName: s.name }), { name: t.name });
    }
  }
  return out;
}

export const HEALTH_RULES = Object.freeze([
  { id: 'H-1', area: 'place', run: outOfPlace, needsSystem: true },
  { id: 'H-2', area: 'place', run: wrongFolder, needsSystem: true },
  { id: 'H-3', area: 'names', run: unclearNames, needsSystem: true },
  { id: 'H-4', area: 'duplicates', run: duplicates, needsSystem: true },
  { id: 'H-5', area: 'variants', run: missingStates, needsSystem: true },
  { id: 'H-6', area: 'tokens', run: brokenTokens },
  { id: 'H-7', area: 'use', run: notUsed, needsSystem: true },
  { id: 'H-8', area: 'contrast', run: lowContrast, needsSystem: true },
  { id: 'H-9', area: 'documentation', run: notDocumented, needsSystem: true },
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
    const own = rule.run(ds, resolved).map(({ level, variant, value, subject, ids, ratios, message, todo, measured, ask, action }) => ({
      rule: rule.id, level, variant, area: rule.area, shapes: [], subject, message, fix: { text: todo }, measured,
      ...(ask === false ? { ask } : {}),
      ...(action ? { action } : {}),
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
