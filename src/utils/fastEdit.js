// SRS-34 FR-11: what a fast edit asks and what it may do with the answers. Pure; runs in the panel. The side effects
// are in fastEditRun.js.
import {
  EDIT_CONTEXT, EDIT_QUESTIONS, MAX_DESIGN_COLOURS, MAX_LIBRARY_COLOURS, MAX_MESSAGE, MAX_SHAPES, TEXT_CHARS,
} from '../assets/editQuestions';
import { cleanName } from '../plugin/beautyRules/shared';
import { indexTree } from './fixCopy';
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

/** FR-11.3 "a colour from the design": the board's most used solid colours, then the named library colours. */
export function colourList(tree, boardId, libraryColours) {
  const board = indexTree(tree).get(boardId)?.node;
  if (!board) return {};
  const uses = new Map();
  for (const n of shapesOf(board, new Set())) {
    const c = solidOf(n);
    if (c) uses.set(c, (uses.get(c) ?? 0) + 1);
  }
  const names = new Map();
  for (const c of libraryColours ?? []) {
    const hex = c.color?.toUpperCase();
    const name = safeName(c.name);
    if (hex && name && !names.has(hex)) names.set(hex, name);
  }
  const used = [...uses].sort((a, b) => b[1] - a[1]).slice(0, MAX_DESIGN_COLOURS).map(([c]) => c);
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
