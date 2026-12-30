/**
 * SRS-23 FR-1.8: the path of each asset in the project tree. Pure, no I/O.
 * The escaping and the " ~id" suffix are modelled in specs/lean/srs23/Srs23/Paths.lean.
 */
import { hasInvisibleOrControl } from '@/skills/text';

export const TYPE_FOLDERS = Object.freeze({ component: 'components', color: 'colors', typography: 'typography', token: 'tokens' });
export const UNTITLED = 'Untitled';

const hex = (n) => `%${n.toString(16).toUpperCase().padStart(2, '0')}`;

function escapeChar(ch) {
  // "~" too: a natural path then never holds it, so the " ~id" suffix cannot collide with a real name.
  if (ch === '/' || ch === '%' || ch === '~' || ch.charCodeAt(0) < 32) return hex(ch.charCodeAt(0));
  // Characters nobody can see must not travel to the model inside a path (as SRS-8 FR-8.4 for text).
  return hasInvisibleOrControl(ch) ? encodeURIComponent(ch) : ch;
}

/** One name as one path segment. "%" is always escaped, so different names stay different. */
export function escapeName(name) {
  const s = String(name ?? '');
  if (!s.trim()) return UNTITLED;
  if (s === '.') return '%2E';
  if (s === '..') return '%2E%2E';
  return Array.from(s, escapeChar).join('');
}

/** The folders of a Penpot path or a token set name: "/" separates them, spaces around it go. */
export function folderSegments(path) {
  return String(path ?? '')
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean)
    .map(escapeName);
}

/**
 * The path of an item inside its source, without ".md" and before any suffix.
 * @param {{ type: 'component'|'color'|'typography'|'token', path?: string, set?: string, name: string }} item
 *   for a token, `set` is the name of its token set
 */
export function naturalPath(item) {
  const folder = item.type === 'token' ? item.set : item.path;
  return [TYPE_FOLDERS[item.type], ...folderSegments(folder), escapeName(item.name)].join('/');
}

const tailOf = (id) => id.slice(-6);

/**
 * A base used once stays. Items that share one get " ~" and the last 6 characters of their id; those
 * that also share these get the full id.
 * @param {{ id: string, base: string }[]} items with different ids
 * @returns {Map<string, string>} id to path
 */
export function uniquePaths(items) {
  const count = (keyOf) => {
    const map = new Map();
    for (const item of items) map.set(keyOf(item), (map.get(keyOf(item)) ?? 0) + 1);
    return map;
  };
  const baseKey = (i) => i.base;
  const tailKey = (i) => JSON.stringify([i.base, tailOf(i.id)]);
  const bases = count(baseKey);
  const tails = count(tailKey);
  return new Map(
    items.map((i) => {
      if (bases.get(baseKey(i)) === 1) return [i.id, i.base];
      return [i.id, `${i.base} ~${tails.get(tailKey(i)) === 1 ? tailOf(i.id) : i.id}`];
    })
  );
}

/**
 * The root of each source: the file is /project, a library is /libraries/<name>.
 * @param {{ key: string, kind: 'file'|'library', id: string, name: string }[]} sources
 * @returns {Map<string, string>} source key to root
 */
export function sourceRoots(sources) {
  const libraries = sources.filter((s) => s.kind === 'library');
  const names = uniquePaths(libraries.map((s) => ({ id: s.id, base: escapeName(s.name) })));
  return new Map(sources.map((s) => [s.key, s.kind === 'library' ? `/libraries/${names.get(s.id)}` : '/project']));
}
