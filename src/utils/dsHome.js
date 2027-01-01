// SRS-25 FR-1: which home counts for a file, and what is out of place. Pure: it works on what READ_DS answers.
//
// A `top` is a top-level layer that holds a unit, or a page: { id, name, type, pageId, units, other, cut }.
// A `place` is { pageId, pageName, boardId, boardName }; boardName null means the whole page.

import { relocationBuilt } from './relocationSwitch';

export const HOME = {
  page: 'Design system',
  board: 'COMPONENTS',
  documentation: 'Documentation',
  documentationOld: 'Design system',
  minUnits: 5,
  share: 0.8,
  boardUnits: 3,
  x: 0,
  y: 0,
  gap: 200,
};

export const HOME_TEXTS = {
  notDefault: 'This is not the default place.',
  missing: 'It does not exist yet.',
  nowComponent: 'The place you chose is now a component.',
  change: 'Change home',
  sessionOnly: 'You cannot edit this file, so this choice lasts until the plugin closes.',
  notSaved: 'The choice could not be saved.',
};

const REASONS = { default: 'default', choice: 'your choice', structure: "this file's own structure" };
const DEFAULT_CHOICE = 'default';
const LOST = 'The place you chose no longer exists. ';

const same = (a, b) => String(a ?? '').trim().toLowerCase() === b.toLowerCase();

/** The first part of a component's path, or its name when it has no path (§4). */
export function familyOf(path, name) {
  const first = String(path ?? '').split('/')[0].trim();
  return first || String(name ?? '').split('/')[0].trim();
}

/** One unit per plain component and per variant set. A component without a main is no unit (D-5.1-4). */
export function unitsOf(items, tops) {
  const byId = new Map(tops.map((t) => [t.id, t]));
  const units = new Map();
  for (const item of items) {
    const top = byId.get(item.top);
    if (item.noMain || !top) continue;
    const unit = units.get(item.unit);
    if (unit) unit.componentIds.push(item.id);
    else units.set(item.unit, { id: item.unit, componentIds: [item.id], family: familyOf(item.path, item.name), top });
  }
  return [...units.values()];
}

/** The documentation board: `Documentation`, or in an older file `Design system` beside `COMPONENTS`. */
function isDocumentation(board, boardsOfPage) {
  return same(board.name, HOME.documentation)
    || (same(board.name, HOME.documentationOld) && boardsOfPage.some((b) => same(b.name, HOME.board)));
}

const holdsOnlyUnits = (top) => top.units >= HOME.boardUnits && top.other === 0 && !top.cut;

/** A top-level board named COMPONENTS, or one that holds only units, texts and sections, at least three units. */
export function isComponentBoard(top) {
  return top.type === 'board' && (same(top.name, HOME.board) || holdsOnlyUnits(top));
}

const pageName = (pages, id) => pages.find((p) => p.id === id)?.name ?? '';
const boardsOfPage = (pages, id) => pages.find((p) => p.id === id)?.boards ?? [];

const placeOfTop = (top, pages) => (top.type === 'page'
  ? { pageId: top.id, pageName: top.name, boardId: null, boardName: null }
  : { pageId: top.pageId, pageName: pageName(pages, top.pageId), boardId: top.id, boardName: top.name });

/** The units a board can turn out to be. Counted only with relocation: without it the home is found as in part 2 (SRS-25 §9.4). */
const unitIdsOf = (units) => new Set(relocationBuilt() ? units.map((u) => u.id) : []);

/** The board of a page that is named COMPONENTS. A main or a variant set of that name is a unit, not a board. */
export const componentsBoard = (page, unitIds) => page?.boards?.find((b) => same(b.name, HOME.board) && !unitIds.has(b.id)) ?? null;

/** The component place that holds a unit: its board, else its page when the whole page holds only units; else null. */
function componentPlace(unit, pages, pageTops, unitIds) {
  const { top } = unit;
  if (isComponentBoard(top) && !unitIds.has(top.id) && !isDocumentation(top, boardsOfPage(pages, top.pageId))) return placeOfTop(top, pages);
  const page = pageTops.get(top.pageId);
  return page && holdsOnlyUnits(page) && top.other === 0 ? placeOfTop(page, pages) : null;
}

/** Page order, then the whole page before its boards, then board order. */
function inFileOrder(places, pages) {
  const at = (p) => {
    const page = pages.findIndex((x) => x.id === p.pageId);
    const board = p.boardId ? boardsOfPage(pages, p.pageId).findIndex((b) => b.id === p.boardId) : -1;
    return [page, board];
  };
  return [...places].sort((a, b) => {
    const [pa, ba] = at(a);
    const [pb, bb] = at(b);
    return pa - pb || ba - bb || String(a.boardId).localeCompare(String(b.boardId));
  });
}

/** The boards that are the file's own structure (FR-1.2 rule 2), or null. */
function structureOf(pages, units, tops) {
  if (units.length < HOME.minUnits) return null;
  const pageTops = new Map(tops.filter((t) => t.type === 'page').map((t) => [t.id, t]));
  const unitIds = unitIdsOf(units);
  const found = units.map((u) => componentPlace(u, pages, pageTops, unitIds)).filter(Boolean);
  if (found.length < HOME.share * units.length) return null;
  const wholePages = new Set(found.filter((p) => !p.boardId).map((p) => p.pageId));
  const places = new Map(found
    .filter((p) => !p.boardId || !wholePages.has(p.pageId))
    .map((p) => [p.boardId ?? p.pageId, p]));
  return inFileOrder(places.values(), pages);
}

/** The default place (FR-1.1), with null ids for what does not exist. Of several, the first in page order (D-5.1-3). */
function defaultPlace(pages, units) {
  const unitIds = unitIdsOf(units);
  const named = pages.filter((p) => same(p.name, HOME.page));
  const boardOn = (p) => componentsBoard(p, unitIds);
  const page = named.find(boardOn) ?? named[0];
  const board = page && boardOn(page);
  return {
    place: { pageId: page?.id ?? null, pageName: page?.name ?? HOME.page, boardId: board?.id ?? null, boardName: board?.name ?? HOME.board },
    exists: !!board,
  };
}

export function parseStored(text) {
  try {
    const { v, home } = JSON.parse(text);
    if (v !== 1) return null;
    if (home === DEFAULT_CHOICE) return DEFAULT_CHOICE;
    if (typeof home?.pageId !== 'string' || !(home.boardId === null || typeof home.boardId === 'string')) return null;
    return { pageId: home.pageId, boardId: home.boardId };
  } catch {
    return null;
  }
}

/** What is saved for a choice: ids only, or "default" (FR-1.5). */
export function storedOf(choice) {
  return JSON.stringify({
    v: 1,
    home: choice === DEFAULT_CHOICE ? DEFAULT_CHOICE : { pageId: choice.pageId, boardId: choice.boardId ?? null },
  });
}

/** The place a saved choice names; null when its page or board is gone, 'component' when the board is one now. */
function chosenPlace({ pageId, boardId }, pages, units) {
  const page = pages.find((p) => p.id === pageId);
  if (!page) return null;
  if (boardId === null) return { pageId, pageName: page.name, boardId: null, boardName: null };
  const board = page.boards.find((b) => b.id === boardId);
  if (!board) return null;
  // moving into it would put components inside a component
  if (unitIdsOf(units).has(boardId)) return 'component';
  return { pageId, pageName: page.name, boardId, boardName: board.name };
}

/** The documentation board on a page of the home, or null. */
function documentationOf(places, pages) {
  for (const { pageId } of places) {
    const boards = boardsOfPage(pages, pageId);
    const board = boards.find((b) => same(b.name, HOME.documentation)) ?? boards.find((b) => isDocumentation(b, boards));
    if (board) return { pageId, boardId: board.id };
  }
  return null;
}

/** Whether the home is the one place of FR-1.1 and nothing else. */
export const isDefaultPlace = ({ places: [place, ...more] }) => !more.length
  && same(place.pageName, HOME.page) && same(place.boardName, HOME.board);

/**
 * FR-1.2: the user's choice, else the file's own structure, else the default place.
 * @returns {{ reason: 'choice'|'structure'|'default', places: object[], exists: boolean, choiceLost: boolean|'component', documentation: ?object }}
 */
export function decideHome({ stored, pages, units, tops }) {
  const choice = parseStored(stored);
  const result = (reason, places, exists) => ({
    reason, places, exists, choiceLost: false, documentation: documentationOf(places, pages),
  });
  let lost = false;
  if (choice === DEFAULT_CHOICE) {
    const { place, exists } = defaultPlace(pages, units);
    return result('choice', [place], exists);
  }
  if (choice) {
    const place = chosenPlace(choice, pages, units);
    if (place && place !== 'component') return result('choice', [place], true);
    // true, or why the place is lost
    lost = place ?? true;
  }
  const structure = structureOf(pages, units, tops);
  if (structure) return { ...result('structure', structure, true), choiceLost: lost };
  const { place, exists } = defaultPlace(pages, units);
  return { ...result('default', [place], exists), choiceLost: lost };
}

const holds = (place, unit) => (place.boardName === null
  ? unit.top.pageId === place.pageId
  : unit.top.id === place.boardId);

export const inHome = (unit, home) => home.places.some((p) => holds(p, unit));

/** FR-1.4: the one home board; with several, the one that holds the family, else the one with the most units. */
export function strayTarget(unit, home, units) {
  return familyPlace(unit.family, home, units);
}

export function familyPlace(family, home, units) {
  const held = home.places.map((place) => units.filter((u) => holds(place, u)));
  const most = (counts) => home.places[counts.indexOf(Math.max(...counts))];
  const ofFamily = held.map((list) => list.filter((u) => same(u.family, String(family ?? '').trim())).length);
  return ofFamily.some(Boolean) ? most(ofFamily) : most(held.map((list) => list.length));
}

/** FR-1.7: null in the home; 'W-1' on a page of the home; 'W-2' on another page or in a second COMPONENTS board. */
export function placeKind(unit, home) {
  if (inHome(unit, home)) return null;
  const { top } = unit;
  if (!home.places.some((p) => p.pageId === top.pageId)) return 'W-2';
  return top.type === 'board' && same(top.name, HOME.board) ? 'W-2' : 'W-1';
}

/** W-6: the file has a system and at least one screen. */
export function mixedFile(home, pages, tops, units) {
  if (!units.length) return false;
  const unitIds = new Set(units.map((u) => u.id));
  const components = new Set(tops.filter(isComponentBoard).map((t) => t.id));
  return pages.some((page) => page.boards.some((board) => !unitIds.has(board.id)
    && !components.has(board.id)
    && !same(board.name, HOME.board)
    && !isDocumentation(board, page.boards)
    && !home.places.some((p) => p.boardId === board.id || (p.boardName === null && p.pageId === page.id))));
}

export const placeWords = (p) => (p.boardName === null ? `page ${p.pageName}` : `board ${p.boardName} on page ${p.pageName}`);

export function placesWords(places) {
  if (places.length === 1) return placeWords(places[0]);
  const boards = places.filter((p) => p.boardName !== null).length;
  const kind = boards === places.length ? 'boards' : boards === 0 ? 'pages' : 'places';
  const names = places.slice(0, 2).map((p) => p.boardName ?? p.pageName);
  const rest = places.length - names.length;
  return `${kind} ${rest ? `${names.join(', ')} and ${rest} more` : names.join(' and ')}`;
}

/** FR-1.3: the home and why it counts. */
export function homeText(home) {
  const lost = home.choiceLost === 'component' ? `${HOME_TEXTS.nowComponent} ` : home.choiceLost && LOST;
  return `${lost || ''}Home: ${placesWords(home.places)} (${REASONS[home.reason]})`;
}

/** The list of Change home: the default place first, then each page and under it its boards. A main or a copy is no board to choose. */
export function homeChoices(pages, units = []) {
  const unitIds = new Set(units.map((u) => u.id));
  return [
    { choice: DEFAULT_CHOICE, label: `Default place: board ${HOME.board} on page ${HOME.page}` },
    ...pages.flatMap((page) => [
      { choice: { pageId: page.id, boardId: null }, label: `Page ${page.name}` },
      ...page.boards
        .filter((b) => !b.copy && !unitIds.has(b.id))
        .map((b) => ({ choice: { pageId: page.id, boardId: b.id }, label: `Board ${b.name} on page ${page.name}` })),
    ]),
  ];
}
