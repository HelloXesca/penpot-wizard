// SRS-26 FR-1.4, FR-1.10, FR-4.6: what R-1 compares the page with, and the words for what was compared. Pure.
import { WORDS } from '../projectSearch/status';
import { sourceOrder } from '../projectSearch/tree';
import { STYLE_KEYS } from './textStyle';

export const THIS_FILE = 'this file';
const NOT_CONNECTED = 'not connected';
const UNREAD = WORDS.commentsFailed; // "could not be read"
export const CAPPED = 'only the first 2,000 components';

const hexOf = (v) => {
  if (typeof v !== 'string') return null;
  const long = /^#[0-9a-f]{3}$/i.test(v) ? v.replace(/[0-9a-f]/gi, '$&$&') : v;
  return /^#[0-9a-f]{6}$/i.test(long) ? long.toLowerCase() : null;
};
const nameOf = (c) => [c.path, c.name].map((p) => String(p ?? '').trim()).filter(Boolean).join(' / ');

const colourAssets = (list, libraryId, libraryName, local) => (list ?? []).flatMap((c) => {
  const color = hexOf(c.color);
  if (!color || c.gradient || c.image) return [];
  const opacity = Number.isFinite(c.opacity) ? c.opacity : 1;
  return [{ type: 'colour', id: c.id, libraryId, libraryName, local, name: nameOf(c), color, opacity }];
});

// a typography read before R-2 has two values only: it is not compared (`old`)
const typographyAssets = (list, libraryId, libraryName, local, old) => (list ?? []).flatMap((t) => {
  if (STYLE_KEYS.some((k) => t[k] === undefined)) {
    old?.();
    return [];
  }
  const value = Object.fromEntries(STYLE_KEYS.map((k) => [k, t[k]]));
  return [{ type: 'typography', id: t.id, libraryId, libraryName, local, name: nameOf(t), value }];
});

/**
 * @param {{ read: object, index?: { usable: boolean, sources: object[], notConnected: object[] } | null }} input
 *   read: the lint payload (libraryColours, colourTokens, libraries, localLibraryId, scope, truncated)
 *   mains: the store's libraries (reuseMainsStore), when the components are compared too
 * @returns {{ colours: object[], tokens: object[], mains: object[], comparison: object }}
 */
export function reuseAssets({ read = {}, index = null, mains = null }) {
  const localId = read.localLibraryId ?? '';
  const usable = index?.usable === true;
  const libraries = usable
    ? index.sources
    : (read.libraries ?? []).map((l) => ({ ...l, state: l.failed ? UNREAD : null }));
  const ordered = libraries.map((l) => ({ ...l, kind: 'library' })).sort(sourceOrder);
  const compared = [THIS_FILE];
  const notCompared = [];
  const colours = colourAssets(read.libraryColours, localId, THIS_FILE, true);
  const typographies = typographyAssets(read.typographies, localId, THIS_FILE, true);
  for (const lib of ordered) {
    if (lib.state === UNREAD || lib.state === WORDS.indexing) {
      notCompared.push({ name: lib.name, why: lib.state });
      continue;
    }
    compared.push(lib.name);
    if (lib.state === WORDS.stale) notCompared.push({ name: lib.name, why: lib.state });
    colours.push(...colourAssets(lib.colours, lib.id, lib.name, false));
    let old = false;
    typographies.push(...typographyAssets(lib.typographies, lib.id, lib.name, false, () => { old = true; }));
    if (old && lib.state !== WORDS.stale) notCompared.push({ name: lib.name, why: WORDS.stale });
  }
  for (const l of (usable ? index.notConnected : [])) notCompared.push({ name: l.name, why: NOT_CONNECTED });
  const tokens = (read.colourTokens ?? []).map((t) => ({
    type: 'token', id: t.id, libraryId: localId, libraryName: THIS_FILE, local: true, name: t.name, color: hexOf(t.value), opacity: 1,
  })).filter((t) => t.color);
  const valueTokens = (read.valueTokens ?? []).map(({ type, ...t }) => ({
    ...t, type: 'token', tokenType: type, libraryId: localId, libraryName: THIS_FILE, local: true,
  }));
  const components = [];
  if (mains) {
    const not = (name, why) => {
      if (!notCompared.some((n) => n.name === name && n.why === why)) notCompared.push({ name, why });
    };
    for (const lib of [{ id: localId, name: THIS_FILE }, ...ordered]) {
      if (lib.state === UNREAD || lib.state === WORDS.indexing) continue; // said already
      const state = mains[lib.id];
      if (!state || state.status === 'reading') not(lib.name, WORDS.indexing);
      else if (state.status === 'failed') not(lib.name, UNREAD);
      else {
        if (state.noMain || state.old) not(lib.name, WORDS.stale);
        if (state.capped) not(lib.name, CAPPED);
      }
      components.push(...(state?.mains ?? []));
    }
  }
  const pagePartial = !!read.truncated;
  const complete = usable && !pagePartial && (read.scope?.kind ?? 'page') === 'page' && !notCompared.length;
  const assets = colours.length + tokens.length + valueTokens.length + typographies.length + components.length;
  return { colours, tokens, valueTokens, typographies, mains: components, comparison: { compared, notCompared, pagePartial, complete, assets } };
}

const namesOf = (comparison, why) => comparison.notCompared.filter((n) => n.why === why).map((n) => n.name);
const listed = (comparison, why) => namesOf(comparison, why).map((name) => `${name} (${why})`);
const CHECKED = 'No reuse findings in what was checked.';

const NO_LIBRARY = 'This file has no library yet, so there is nothing to compare with.';

export const REUSE_TEXTS = {
  heading: (page) => (page ? `Reuse on page ${page} (the open page)` : 'Reuse on the open page'),
  openPageOnly: 'Reuse is checked on the open page only.',
  tryAgain: 'Try again',
  checking: 'Checking\u2026',
  notChecked: 'Not checked yet.',
};

/**
 * FR-4.6: the text of a Reuse section with no findings; `retry`: the row that offers Try again.
 * "No library" needs no complete comparison when nothing could be compared with (D-4.3-6).
 */
export function reuseEmptyText(comparison, { hasAssets = true } = {}) {
  const only = (text, retry = false) => ({ text, retry });
  const nothing = !hasAssets && comparison.compared.length === 1 && !comparison.notCompared.length && !comparison.pagePartial;
  if (comparison.complete || nothing) {
    return only(hasAssets ? 'No missed reuse found on this page.' : NO_LIBRARY);
  }
  const unconnected = listed(comparison, NOT_CONNECTED);
  if (unconnected.length) return only(`${CHECKED} Not compared: ${unconnected.join(', ')}. Connect it in Assets > Libraries to include it.`);
  if (comparison.pagePartial) return only(`${CHECKED} The page is too large to check completely.`);
  const indexing = namesOf(comparison, WORDS.indexing);
  if (indexing.length) return only(`${indexing.join(', ')} is still being indexed. Findings may be added.`);
  const stale = namesOf(comparison, WORDS.stale);
  if (stale.length) return only(`${CHECKED} ${stale.join(', ')} may be out of date.`, true);
  const unread = [...listed(comparison, UNREAD), ...listed(comparison, CAPPED)];
  return only(unread.length ? `${CHECKED} Not compared: ${unread.join(', ')}.` : CHECKED);
}

/** FR-4.6: what the section says it compared with. */
export function comparedText(comparison) {
  const names = comparison.compared;
  const list = names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return [`Compared with ${list}.`, notComparedText(comparison)].filter(Boolean).join(' ');
}

/** The sentences Page check puts under its scope line, or '' (FR-4.6). */
export function notComparedText(comparison) {
  if (!comparison || comparison.complete) return '';
  const out = [];
  const missing = [...listed(comparison, NOT_CONNECTED), ...listed(comparison, UNREAD), ...listed(comparison, CAPPED)];
  if (missing.length) out.push(`Not compared: ${missing.join(', ')}.`);
  const indexing = namesOf(comparison, WORDS.indexing);
  if (indexing.length) out.push(`${indexing.join(', ')} is ${WORDS.indexing}.`);
  const stale = namesOf(comparison, WORDS.stale);
  if (stale.length) out.push(`${stale.join(', ')} ${WORDS.stale}.`);
  return out.join(' ');
}

/** FR-1.10, without project search: how old the components of a library are. */
export function componentsAgeText({ name, readAt }, now = Date.now()) {
  const minutes = Math.floor((now - readAt) / 60000);
  const age = minutes < 1 ? 'just now' : `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`;
  return `Components of ${name} read ${age}`;
}
