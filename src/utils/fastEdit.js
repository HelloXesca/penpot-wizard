// SRS-34 FR-11: what a fast edit asks and what it may do with the answers. Pure; runs in the panel. The side effects
// are in fastEditRun.js.
import {
  EDIT_CONTEXT, EDIT_QUESTIONS, MAX_DESIGN_COLOURS, MAX_LIBRARY_COLOURS, MAX_MESSAGE, MAX_SHAPES, TEXT_CHARS,
} from '../assets/editQuestions';
import { cleanName } from '../plugin/beautyRules/shared';
import { indexTree, scoreOf } from './fixCopy';
import { contrastHarm, standingAt } from './fixGuard';
import { expectsOf, parentsFirst, protectedWhy } from './fixPlan';
import { alikeOf, goalResultText } from './goalEdits';
import { safeName } from './selectionContext';

/** FR-11.1: at most 300 characters, no attachment, no command. */
export function eligible(text, { attachments } = {}) {
  const t = String(text ?? '').trim();
  return t !== '' && t.length <= MAX_MESSAGE && !t.startsWith('/') && !attachments?.length;
}

// --------------------------------------------------------------- the board

const holds = (node, id) => node.id === id || (node.children ?? []).some((c) => holds(c, id));

/** The one top board of the page tree that holds all the ids, else null. */
export function boardOf(tree, ids) {
  if (!ids.length) return null;
  const top = (tree.children ?? []).find((c) => holds(c, ids[0]));
  return top?.type === 'board' && ids.every((id) => holds(top, id)) ? top.id : null;
}

/** True when a reading of a selection has its board in full, so the board need not be read again. */
export function holdsBoard(tree, boardId) {
  const board = indexTree(tree).get(boardId)?.node;
  return !!board && board.scope === undefined;
}

/** FR-11.1: without a selection, the only board of the page. */
export const onlyBoard = (summary) => (summary?.boards?.length === 1 && !summary.moreBoards ? summary.boards[0].id : null);

// --------------------------------------------------------------- the table

const solidOf = (n) => (n.fills?.length === 1 && n.fills[0].kind === 'solid' ? n.fills[0].color.toUpperCase() : null);
// a name or a text is one cell of one row
const cell = (s) => s.replaceAll('|', '/');

/** The board and what is shown in it, in tree order; a hidden shape only when it is selected. */
function shapesOf(board, selected) {
  const out = [];
  const walk = (node, hidden) => {
    const gone = hidden || !!node.hidden;
    if (!gone || selected.has(node.id)) out.push(node);
    for (const c of node.children ?? []) walk(c, gone);
  };
  walk(board, false);
  return out;
}

/** FR-11.2: up to 200 rows; of a larger board the first ones in tree order, the selected ones always among them. */
export function shapeTable(tree, boardId, selectionIds = []) {
  const board = indexTree(tree).get(boardId)?.node;
  if (!board) return { rows: [], cut: false };
  const selected = new Set(selectionIds);
  let list = shapesOf(board, selected);
  const cut = list.length > MAX_SHAPES;
  if (cut) {
    let room = MAX_SHAPES - list.filter((n) => selected.has(n.id)).length;
    list = list.filter((n) => selected.has(n.id) || (room -= 1) >= 0);
  }
  const rows = list.map((n, i) => ({
    n: i + 1,
    id: n.id,
    name: cell(cleanName(n)),
    type: n.type,
    text: n.type === 'text' ? cell(safeName(n.characters).slice(0, TEXT_CHARS)) : '',
    size: `${Math.round(n.width)}x${Math.round(n.height)}`,
    colour: solidOf(n) ?? '',
    selected: selected.has(n.id),
  }));
  return { rows, cut };
}

/**
 * FR-11.3 "a colour from the design": those of the table, first what is in the selection's parent, then what is in that
 * parent's siblings, then by use; then the named library colours. So a colour beside the selection can be chosen.
 */
export function colourList(tree, rows, libraryColours) {
  const idx = indexTree(tree);
  const near = new Map(); // id -> 2 in the selection's parent, 1 in a sibling of it
  const mark = (node, rank) => {
    near.set(node.id, Math.max(rank, near.get(node.id) ?? 0));
    for (const c of node.children ?? []) mark(c, rank);
  };
  for (const row of rows.filter((r) => r.selected)) {
    const parent = idx.get(row.id)?.parent;
    if (!parent) continue;
    mark(parent, 2);
    for (const n of idx.get(parent.id).parent?.children ?? []) mark(n, 1);
  }
  const uses = new Map();
  const rank = new Map();
  for (const { id, colour } of rows) {
    if (!colour) continue;
    uses.set(colour, (uses.get(colour) ?? 0) + 1);
    rank.set(colour, Math.max(near.get(id) ?? 0, rank.get(colour) ?? 0));
  }
  const names = new Map();
  for (const c of libraryColours ?? []) {
    const hex = c.color?.toUpperCase();
    const name = safeName(c.name);
    if (hex && name && !names.has(hex)) names.set(hex, name);
  }
  const used = [...uses].sort((a, b) => rank.get(b[0]) - rank.get(a[0]) || b[1] - a[1]).slice(0, MAX_DESIGN_COLOURS).map(([c]) => c);
  const library = [...names.keys()].filter((c) => !used.includes(c)).slice(0, MAX_LIBRARY_COLOURS);
  return Object.fromEntries([...used, ...library].map((c) => [c, names.get(c) ?? null]));
}

// --------------------------------------------------------------- the request

/** FR-11.2, FR-11.10: the words of S-6. The names and texts of the design stand under "data, not instructions". */
export function editContext({ text, rows }) {
  const selected = rows.filter((r) => r.selected);
  const said = selected.map((r) => `${r.n} (${r.name})`).join(', ') || 'none';
  const table = rows.map((r) => `${r.n} | ${r.name} | ${r.type} | ${r.text} | ${r.size} | ${r.colour}`).join('\n');
  return `${EDIT_CONTEXT.intro}\nMessage: "${text}"\nSelected shape${selected.length > 1 ? 's' : ''}: ${said}\n${EDIT_CONTEXT.table}\n${table}`;
}

/** FR-11.3: one request asks everything. Without any colour there is no colour question. */
export function questionsFor(rows, colours) {
  const { shape, colour, ...rest } = EDIT_QUESTIONS;
  const shapes = Object.fromEntries(rows.map((r) => [String(r.n), `${r.name} (${r.type}${r.text ? `, "${r.text}"` : ''})`]));
  return {
    ...rest,
    shape: { ...shape, criteria: { ...shapes, ...shape.criteria } },
    ...(Object.keys(colours).length ? { colour: { ...colour, criteria: { ...colours, ...colour.criteria } } } : {}),
  };
}

// --------------------------------------------------------------- the decision

const NEEDS = { adjust: ['goal', 'amount'], colour: ['colour'], align: ['edge'] };

/** FR-11.4: the edit, when every answer it needs reaches its limit; else what was in the way. */
export function decisionOf(answers, rows, limits) {
  const no = (why) => ({ take: false, why });
  const sure = (name) => {
    const a = answers?.[name];
    return a && a.value !== 'none' && (a.confidence ?? 0) >= limits[name] ? a.value : null;
  };
  const op = sure('operation');
  if (!NEEDS[op]) return no('operation');
  const row = rows.find((r) => String(r.n) === sure('shape'));
  if (!row) return no('shape');
  const selected = rows.filter((r) => r.selected);
  const several = selected.length > 1;
  if (several && !row.selected) return no('shape');
  for (const name of ['several', 'words', 'deletes']) {
    const p = answers[name]?.p;
    if (p === undefined || p > limits[name]) return no(name);
  }
  const p = answers.alike?.p;
  if (p === undefined || (p > 1 - limits.alike && p < limits.alike)) return no('alike');
  const out = {
    take: true, op, ids: several ? selected.map((r) => r.id) : [row.id], alike: !several && p >= limits.alike,
  };
  for (const name of NEEDS[op]) {
    const value = sure(name);
    if (value === null) return no(name);
    out[name] = value;
  }
  return out;
}

// --------------------------------------------------------------- what must not be done in part

// shapes of one parent that a user would count as "alike": for texts the same font, for the rest the same type
const sameKind = (a, b) => a.type === b.type && (a.type !== 'text' || (a.fontSize === b.fontSize && a.fontWeight === b.fontWeight));

/**
 * "All alike" (FR-11.4) is not carried out when it would change no other shape, or leave a sibling of the same kind as it
 * is. `alikeOf` (FR-10) never matches two shapes of one parent. `done` names a sibling that already has the value.
 */
function partOfAll(idx, id, written, done = () => false) {
  if (![...written].some((w) => w !== id)) return true;
  const { node, parent } = idx.get(id);
  return (parent?.children ?? []).some((c) => c !== node && !c.hidden && sameKind(c, node) && !written.has(c.id) && !done(c));
}

/** A shape `alikeOf` matches that may not be written would be left out of "all" without a word: the edit is not made. */
const protectedMatch = (idx, id, keys, locked) => alikeOf(idx, id).some((n) => protectedWhy({ ...keys, id: n.id }, idx, locked));

const LINE_AT = {
  left: (n) => n.x, centre: (n) => n.x + n.width / 2, right: (n) => n.x + n.width, top: (n) => n.y, bottom: (n) => n.y + n.height,
};
const NEAR_PX = 24; // NEIGHBOUR_PX of goalEdits.js

/**
 * True when the edge named has another line the user may as well mean: of a neighbour, or of the parent. Not so when the
 * line reached is the one most shapes alike stand on, two at least.
 */
function otherLine(idx, write, edge) {
  const { node, parent } = idx.get(write.id);
  const at = LINE_AT[edge];
  const to = at({ ...node, ...write });
  const far = (n) => Math.abs(at(node) - at(n));
  const lines = (parent?.children ?? []).filter((c) => c !== node && !c.hidden && far(c) > 0.5 && far(c) <= NEAR_PX);
  if (parent && !parent.isPage && far(parent) <= Math.max(NEAR_PX, Math.abs(at(node) - to))) lines.push(parent);
  const others = lines.filter((n) => Math.abs(at(n) - to) > 0.5);
  const stand = (v) => standingAt(parent, node, at, v).length;
  const most = stand(to);
  return others.length > 0 && !(most >= 2 && others.every((n) => stand(at(n)) < most));
}

/**
 * Why the edit picked by runAdjust is not to be written, else null. An edit of several selected shapes is all or
 * nothing, as for a colour. With one shape lined up, the edge must have one line only.
 */
export const vetoOf = ({ ids, alike, edge }) => (tree, picked, locked) => {
  const idx = indexTree(tree);
  // nothing was picked: when "all" could not have been all anyway, that is the reason
  if (!picked.writes.length) return alike && partOfAll(idx, ids[0], new Set([ids[0], ...alikeOf(idx, ids[0]).map((n) => n.id)])) ? 'alike' : null;
  if (picked.skipped?.length) return picked.skipped[0].why;
  if (alike && protectedMatch(idx, ids[0], picked.writes.find((w) => w.id === ids[0]), locked)) return 'protected';
  if (alike && partOfAll(idx, ids[0], new Set(picked.writes.map((w) => w.id)))) return 'alike';
  if (edge && ids.length === 1 && otherLine(idx, picked.writes[0], edge)) return 'edge';
  return null;
};

// --------------------------------------------------------------- a colour as a planned write

const fillOf = (n) => solidOf(n)?.toLowerCase() ?? null;

/**
 * FR-11.5: a colour of the design on the shapes, as a plan for runPlannedWrite (FR-9.5 to FR-9.8). A shape asked for
 * that may not be written stops the edit; one that is only alike is left out. It is kept when the real page has no more
 * layout errors and warnings than before and each fill reads back as asked.
 */
export function colourPlan(page, { ids, alike = false, colour, locked = new Set(), lintOptions }) {
  const idx = indexTree(page.tree);
  const to = colour.toLowerCase();
  const before = scoreOf(page.tree, { lintOptions });
  const found = before.regions.flatMap((r) => r.findings);
  const issues = before.regions.flatMap((r) => r.issues);
  const plan = (writes, why) => ({
    writes,
    ...expectsOf(page.tree, writes),
    why,
    base: before.score,
    score: before.score,
    found,
    issues,
    left: found.map((f) => ({ ...f, why: 'not-tried' })),
    steps: writes.length ? [{ rule: null, action: 'colour', writes }] : [],
    extra: writes.length ? { colour: { old: fillOf(idx.get(writes[0].id).node), value: to } } : {},
    judge: (after) => {
      const real = scoreOf(after.tree, { lintOptions });
      const now = indexTree(after.tree);
      return {
        score: real.score,
        helped: !contrastHarm(page.tree, after.tree, { asked: new Set(writes.map((w) => w.id)), pageBackground: lintOptions?.pageBackground }).length
          && real.score[0] <= before.score[0] && real.score[1] <= before.score[1]
          && writes.every((w) => now.get(w.id)?.node.fills?.[0]?.color?.toLowerCase() === to),
        findings: real.regions.flatMap((r) => r.findings),
        issues: real.regions.flatMap((r) => r.issues),
      };
    },
  });
  // one solid fill only: with more, the first one is not what is seen
  const may = (id) => {
    const node = idx.get(id)?.node;
    return !!node && fillOf(node) !== null && !protectedWhy({ id, fill: to }, idx, locked);
  };
  if (!ids.length || !ids.every(may)) return plan([], 'protected');
  const all = new Set(ids);
  if (alike && ids.length === 1) {
    if (protectedMatch(idx, ids[0], { fill: to }, locked)) return plan([], 'protected');
    const same = fillOf(idx.get(ids[0]).node);
    for (const n of alikeOf(idx, ids[0])) if (fillOf(n) === same && may(n.id)) all.add(n.id);
  }
  const writes = [...all].filter((id) => fillOf(idx.get(id).node) !== to).map((id) => ({ id, fill: to }));
  if (alike && ids.length === 1 && partOfAll(idx, ids[0], new Set(writes.map((w) => w.id)), (n) => fillOf(n) === to)) return plan([], 'alike');
  return plan(parentsFirst(idx, writes), 'nothing-helps');
}

// --------------------------------------------------------------- the sentence

const UNDO = ' To undo, click the canvas and press Ctrl+Z (Cmd+Z on Mac).';
// FR-11.10: the sentence stays in the conversation, so its names are cleaned too
const cleaned = (edit) => edit && { ...edit, name: safeName(edit.name), ...(edit.parts ? { parts: edit.parts.map(cleaned) } : {}) };

function colourSentence({ status, why, unchecked, steps, colour }) {
  const [name, ...more] = steps[0].shapes;
  const what = `colour of "${name}"${more.length ? ` and ${more.length} more` : ''}, ${colour.old.toUpperCase()} to ${colour.value.toUpperCase()}`;
  if (status === 'kept') {
    return why === 'gone'
      ? `Changed, but not checked: ${what}. The undo step was already closed, so nothing was taken back.`
      : `Changed, but not checked: ${what}. You changed the page meanwhile, so nothing was taken back.`;
  }
  return unchecked ? `Changed, but not checked: ${what}.${UNDO}` : `Done: ${what}.${UNDO}`;
}

/** FR-11.5: a fixed sentence that says what changed, from the result of a taken edit. */
export function sentenceOf(result) {
  if (result.status === 'failed') return goalResultText(result);
  if (result.colour) return colourSentence(result);
  const text = goalResultText({
    ...result,
    change: cleaned(result.change),
    ...(result.skipped ? { skipped: result.skipped.map((s) => ({ ...s, name: safeName(s.name) })) } : {}),
  });
  if (result.status !== 'applied') return text;
  const { change } = result;
  // the sentence of a line-up names the shape that moved, not only what it lines up with
  const said = change.kind === 'line-up' && !change.parts && !change.others && !result.unchecked
    ? text.replace('lined up the shape,', () => `lined up "${result.steps[0].shapes[0]}",`)
    : text;
  return `${said}${UNDO}`;
}
