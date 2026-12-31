/**
 * SRS-23 FR-1.9: the text of one item, which `read` returns and `grep` searches. Pure.
 * Text goes through stripInvisible here; block delimiters are escaped on output, as for skills.
 */
import { stripInvisible } from '@/skills/text';
import { TYPE_FOLDERS } from './paths.js';
import { MAX_NOTE, longNoteKept, longNoteLine, noteLength, splitNote } from './notes.js';

export const MAX_OVERVIEW_CHARS = 1000;
const MAX_LABEL = 60;

/** A value on one line. */
export const oneLine = (value) => stripInvisible(value).replace(/[\r\n]+/g, ' ');
const field = (name, value) => (value === undefined || value === null || value === '' ? [] : [`${name}: ${oneLine(value)}`]);

/**
 * `note:` with its further lines indented, so they cannot pass for fields. A long note is cut (D-9).
 * With `whole`, for `grep`, the rest follows on the line where the cut is, so every line keeps its number
 * and a word across the cut is found. "Too long" and the length are those of the stored note.
 */
function noteLines(note, indent, whole) {
  if (!note) return [];
  const { shown, rest } = splitNote(stripInvisible(note));
  const [first, ...more] = shown.split(/\r\n|\r|\n/);
  const lines = [`${indent}note: ${first}`, ...more.map((l) => `${indent}  ${l}`)];
  if (whole && rest) lines[lines.length - 1] += rest.replace(/[\r\n]+/g, ' ');
  const length = noteLength(note);
  if (length > MAX_NOTE) lines.push(`${indent}  ${rest ? longNoteLine(length) : longNoteKept(length)}`);
  return lines;
}

const propsText = (props) => Object.entries(props ?? {}).map(([k, v]) => `${oneLine(k)}=${oneLine(v)}`).join(', ');

function variantsLine(members) {
  const values = new Map();
  for (const m of members) {
    for (const [k, v] of Object.entries(m.props ?? {})) {
      if (!values.has(k)) values.set(k, new Set());
      if (v !== '' && v !== null && v !== undefined) values.get(k).add(String(v));
    }
  }
  return field('variants', [...values].map(([k, v]) => `${k} = ${[...v].join(', ')}`).join('; '));
}

const stopText = (s) => `${s.color}${(s.opacity ?? 1) !== 1 ? ` (opacity ${s.opacity})` : ''} at ${s.offset}`;

function colourLines(item) {
  if (item.gradient) return field('value', [`gradient ${item.gradient.type}`, ...(item.gradient.stops ?? []).map(stopText)].join(', '));
  if (item.image) return field('value', 'image');
  return [
    ...field('value', item.color ? String(item.color).toUpperCase() : ''),
    ...((item.opacity ?? 1) !== 1 ? field('opacity', item.opacity) : []),
  ];
}

const BODY = {
  component: (i, whole) => [...field('path', i.path), ...noteLines(i.note, '', whole)],
  'component set': (i, whole) => [
    ...field('path', i.path),
    ...variantsLine(i.members),
    ...field('components', i.members.length),
    ...i.members.flatMap((m) => [`- ${oneLine(m.id)}   ${propsText(m.props)}`.trimEnd(), ...noteLines(m.note, '  ', whole)]),
  ],
  colour: (i) => [...field('path', i.path), ...colourLines(i)],
  typography: (i) => [...field('path', i.path), ...field('font family', i.fontFamily), ...field('font size', i.fontSize)],
  token: (i) => [...field('set', i.set), ...field('kind', i.kind), ...field('value', i.value)],
};

/**
 * @param {{ type: 'component'|'component set'|'colour'|'typography'|'token', id: string, name: string }} item
 * @param {string} sourceName
 * @param {{ whole?: boolean }} [options] `whole`: long notes in full, for `grep` (D-9)
 */
export function renderItem(item, sourceName, { whole = false } = {}) {
  return [`# ${oneLine(item.name)}`, `id: ${oneLine(item.id)}   type: ${item.type}   source: ${oneLine(sourceName)}`, ...BODY[item.type](item, whole)].join('\n') + '\n';
}

/**
 * SRS-23 §4 "Main groups": the first-level folders with the most items. The label is the type folder
 * and the first folder, so that an agent can glob it.
 * @param {{ rel: string }[]} entries asset files, as paths inside their source
 * @returns {{ label: string, count: number }[]}
 */
export function mainGroups(entries, max = 10) {
  const counts = new Map();
  for (const { rel } of entries) {
    const parts = rel.split('/');
    const label = parts.length > 2 ? `${parts[0]}/${parts[1]}` : parts[0];
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0))
    .slice(0, max);
}

const cut = (text, max) => (text.length > max ? `${text.slice(0, max)}…` : text);

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What the file holds beyond its assets, as far as it was read: "43 screens on 8 pages", "20 comment threads". */
export function partCounts({ pages, comments } = {}) {
  return [
    ...(pages ? [`${count(pages.reduce((n, p) => n + p.boards.length, 0), 'screen')} on ${count(pages.length, 'page')}`] : []),
    ...(comments ? [count(comments.length, 'comment thread')] : []),
  ];
}

/**
 * The overview.md of a source, at most 1,000 characters.
 * @param {{ name: string, unread?: string[], truncated?: string[], pages?: object[], comments?: object[] }} source
 * @param {Record<string, number>} counts files per type folder
 * @param {{ label: string, count: number }[]} groups
 */
export function renderOverview(source, counts, groups) {
  const lines = [
    `# ${cut(oneLine(source.name), MAX_LABEL)}`,
    'type: overview',
    ...Object.values(TYPE_FOLDERS).map((folder) => `${folder}: ${counts[folder] ?? 0}${source.unread?.includes(folder) ? ' (not read)' : ''}`),
    ...(source.truncated?.length ? [`Read in part only: ${source.truncated.join(', ')}`] : []),
    ...partCounts(source),
    ...(groups.length ? ['main groups:'] : []),
  ];
  let text = `${lines.join('\n')}\n`;
  for (const g of groups) {
    const line = `- ${cut(g.label, MAX_LABEL)} (${g.count})\n`;
    if (text.length + line.length > MAX_OVERVIEW_CHARS) break;
    text += line;
  }
  return text;
}
