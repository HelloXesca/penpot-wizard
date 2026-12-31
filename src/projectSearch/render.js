/**
 * SRS-23 FR-1.9: the text of one item, which `read` returns and `grep` searches. Pure.
 * Text goes through stripInvisible here; block delimiters are escaped on output, as for skills.
 */
import { stripInvisible } from '@/skills/text';
import { TYPE_FOLDERS } from './paths.js';
import { longNoteLine, splitNote } from './notes.js';

export const MAX_OVERVIEW_CHARS = 1000;
export const NOT_COVERED = Object.freeze(['screens', 'comments']);
const MAX_LABEL = 60;

/** A value on one line. */
export const oneLine = (value) => stripInvisible(value).replace(/[\r\n]+/g, ' ');
const field = (name, value) => (value === undefined || value === null || value === '' ? [] : [`${name}: ${oneLine(value)}`]);

/** `note:` with its further lines indented, so they cannot pass for fields. A long note is cut (D-9). */
function noteLines(note, indent = '') {
  if (!note) return [];
  const { shown, rest, length } = splitNote(stripInvisible(note));
  const [first, ...more] = shown.split(/\r\n|\r|\n/);
  return [`${indent}note: ${first}`, ...more.map((l) => `${indent}  ${l}`), ...(rest ? [`${indent}  ${longNoteLine(length)}`] : [])];
}

/**
 * SRS-23 D-9: what `read` cuts from the notes of an item, one line per long note, for `grep` to search
 * after the last line of the file.
 */
export function noteRests(item) {
  const holders = item?.type === 'component set' ? item.members : item?.type === 'component' ? [item] : [];
  return holders.flatMap((h) => {
    const { shown, rest } = splitNote(stripInvisible(h.note ?? ''));
    return rest ? [`note, from character ${shown.length + 1} (${oneLine(h.id)}): ${oneLine(rest)}`] : [];
  });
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
  component: (i) => [...field('path', i.path), ...noteLines(i.note)],
  'component set': (i) => [
    ...field('path', i.path),
    ...variantsLine(i.members),
    ...field('components', i.members.length),
    ...i.members.flatMap((m) => [`- ${oneLine(m.id)}   ${propsText(m.props)}`.trimEnd(), ...noteLines(m.note, '  ')]),
  ],
  colour: (i) => [...field('path', i.path), ...colourLines(i)],
  typography: (i) => [...field('path', i.path), ...field('font family', i.fontFamily), ...field('font size', i.fontSize)],
  token: (i) => [...field('set', i.set), ...field('kind', i.kind), ...field('value', i.value)],
};

/**
 * @param {{ type: 'component'|'component set'|'colour'|'typography'|'token', id: string, name: string }} item
 * @param {string} sourceName
 */
export function renderItem(item, sourceName) {
  return [`# ${oneLine(item.name)}`, `id: ${oneLine(item.id)}   type: ${item.type}   source: ${oneLine(sourceName)}`, ...BODY[item.type](item)].join('\n') + '\n';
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

/**
 * The overview.md of a source, at most 1,000 characters.
 * @param {{ name: string, unread?: string[], truncated?: string[] }} source
 * @param {Record<string, number>} counts files per type folder
 * @param {{ label: string, count: number }[]} groups
 */
export function renderOverview(source, counts, groups, notCovered = NOT_COVERED) {
  const lines = [
    `# ${cut(oneLine(source.name), MAX_LABEL)}`,
    'type: overview',
    ...Object.values(TYPE_FOLDERS).map((folder) => `${folder}: ${counts[folder] ?? 0}${source.unread?.includes(folder) ? ' (not read)' : ''}`),
    ...(source.truncated?.length ? [`Read in part only: ${source.truncated.join(', ')}`] : []),
    `Not covered yet: ${notCovered.join(', ')}`,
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
