/**
 * SRS-23 FR-1.7 to FR-1.9: the project tree built from one snapshot (source.js), and the search
 * over it. Pure. The open file comes first, then the libraries by name; assets are never merged.
 */
import { globToRegExp, absolutePattern } from '@/skills/glob';
import { normalizeVfsPath, readLines } from '@/skills/vfs';
import { naturalPath, sourceRoots, uniquePaths, PART_FOLDERS, TYPE_FOLDERS } from './paths.js';
import { mainGroups, renderItem, renderOverview } from './render.js';
import { commentEntries } from './commentsTree.js';
import { screenEntries, screenFolders } from './screensTree.js';

/** The files of a source beyond its assets, after them in this order (D-11: assets first). */
const EXTRA = [['screens', screenEntries], ['comments', commentEntries]];
const RANK = { assets: 0, screens: 1, comments: 2 };

const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export const sourceOrder = (a, b) => (a.kind === b.kind ? compare(a.name, b.name) || compare(a.id, b.id) : a.kind === 'file' ? -1 : 1);

/** The items of one source; variants of a set make one item, named after its first member. */
function itemsOf(source, dropped) {
  const usable = (list, part) =>
    (list ?? []).filter((i) => {
      if (typeof i?.id === 'string' && i.id) return true;
      dropped.add(part);
      return false;
    });
  const { components, colors, typographies, tokens } = source.assets;
  const out = [];
  const sets = new Map();
  for (const c of usable(components, 'components')) {
    if (!c.set) {
      out.push({ kind: 'component', item: { ...c, type: 'component' } });
      continue;
    }
    let set = sets.get(c.set);
    if (!set) {
      set = { type: 'component set', id: c.set, path: c.path, name: c.name, members: [] };
      sets.set(c.set, set);
      out.push({ kind: 'component', item: set });
    }
    set.members.push(c);
  }
  for (const c of usable(colors, 'colors')) out.push({ kind: 'color', item: { ...c, type: 'colour' } });
  for (const t of usable(typographies, 'typographies')) out.push({ kind: 'typography', item: { ...t, type: 'typography' } });
  for (const t of usable(tokens, 'tokens')) {
    const { type: tokenKind, ...rest } = t;
    out.push({ kind: 'token', item: { ...rest, type: 'token', kind: tokenKind } });
  }
  return out;
}

/** The files of one source: overview.md first, then one per item. */
function sourceEntries(source, root) {
  const dropped = new Set();
  const items = itemsOf(source, dropped);
  const used = new Set();
  for (const x of items) {
    x.base = naturalPath({ ...x.item, type: x.kind });
    // Two token sets may hold the same token id: keep the ids apart.
    let key = x.item.id;
    while (used.has(key)) key = `${x.base}:${key}`;
    used.add(key);
    x.key = key;
  }
  const paths = uniquePaths(items.map((x) => ({ id: x.key, base: x.base })));
  const entries = items.map((x) => {
    const rel = `${paths.get(x.key)}.md`;
    const text = renderItem(x.item, source.name);
    // D-9: `grep` searches long notes in full; `read` shows them cut.
    const whole = renderItem(x.item, source.name, { whole: true });
    const full = whole === text ? {} : { full: whole };
    return { rel, path: `${root}/${rel}`, text, ...full, size: text.length, sourceKey: source.key, part: 'assets', id: x.item.id, type: x.item.type, name: x.item.name };
  });
  const counts = {};
  for (const e of entries) {
    const folder = e.rel.split('/')[0];
    counts[folder] = (counts[folder] ?? 0) + 1;
  }
  const groups = mainGroups(entries);
  const extra = EXTRA.flatMap(([part, make]) => make(source, root).map((e) => ({ ...e, sourceKey: source.key, part })));
  for (const e of extra) {
    const folder = e.rel.split('/')[0];
    counts[folder] = (counts[folder] ?? 0) + 1;
  }
  // From here on a part goes by the name of its folder. One with items left out is read in part.
  const folders = (parts) => [...new Set(parts.map((p) => PART_FOLDERS[p]))];
  const unread = folders(source.unread ?? []);
  const truncated = folders([...(source.truncated ?? []), ...dropped]);
  // The overview is judged with the assets only: it does not speak of the screens or comments, whose
  // read may be older. A search that reaches them does.
  const ofAssets = truncated.filter((f) => f !== 'pages' && f !== 'comments');
  const text = renderOverview({ name: source.name, unread, truncated: ofAssets }, counts, groups);
  entries.push({ rel: 'overview.md', path: `${root}/overview.md`, text, size: text.length, sourceKey: source.key, part: 'assets', id: source.id, type: 'overview', name: source.name });
  for (const e of extra) entries.push(e);
  entries.sort((a, b) => RANK[a.part] - RANK[b.part] || compare(a.path, b.path));
  const emptyOk = screenFolders(source, root);
  return { entries, source: { key: source.key, kind: source.kind, name: source.name, root, counts, groups, unread, truncated, folders: emptyOk } };
}

// Keyed on the list of sources: the index gives the same list until one of them changes, so a change of
// status alone does not build the tree again.
const cache = new WeakMap(); // snapshot.sources → tree

/**
 * Roots come from every connected library, read or not (`snapshot.refs`), so a path does not change
 * when a second library of the same name is read. `unindexed` are the libraries with nothing read yet.
 * @param {import('./source.js').ProjectSnapshot & { refs?: object[] }} snapshot
 * @returns {{ entries: object[], sources: object[], unindexed: object[] }}
 */
export function buildProjectTree(snapshot) {
  let tree = cache.get(snapshot.sources);
  if (tree) return tree;
  const ordered = [...snapshot.sources].sort(sourceOrder);
  const have = new Set(ordered.map((s) => s.key));
  const waiting = (snapshot.refs ?? []).filter((r) => r.kind === 'library' && !have.has(r.key));
  const roots = sourceRoots([...ordered, ...waiting]);
  const built = ordered.map((s) => sourceEntries(s, roots.get(s.key)));
  tree = {
    entries: built.flatMap((b) => b.entries),
    sources: built.map((b) => b.source),
    unindexed: waiting.map((r) => ({ key: r.key, kind: r.kind, name: r.name, root: roots.get(r.key), unread: [], truncated: [] })),
  };
  cache.set(snapshot.sources, tree);
  return tree;
}

export const TYPE_FOLDER_NAMES = Object.freeze(Object.values(TYPE_FOLDERS));

/** glob, read and grep over the tree. Paths and patterns here are absolute. */
export function createProjectVfs(tree) {
  const byPath = new Map(tree.entries.map((e) => [e.path, e]));
  const isFolder = (p) => p === '/project' || p === '/libraries' || tree.entries.some((e) => e.path.startsWith(`${p}/`));

  /** Not capped: the tool caps, after it has merged the roots. */
  function glob({ pattern }) {
    let re;
    try {
      re = globToRegExp(absolutePattern(pattern));
    } catch (e) {
      return { ok: false, error: e.message };
    }
    const all = tree.entries.filter((e) => re.test(e.path));
    const totals = {};
    for (const e of all) totals[e.sourceKey] = (totals[e.sourceKey] ?? 0) + 1;
    return { ok: true, paths: all.map((e) => ({ path: e.path, size: e.size })), totals };
  }

  function read({ path, offset, limit }) {
    const p = normalizeVfsPath(path);
    const e = byPath.get(p);
    if (!e) return { ok: false, error: isFolder(p) ? `${p} is a folder. Use glob to list its files.` : `No such file: ${p}` };
    return { ok: true, path: p, ...readLines(e.text, { offset, limit }) };
  }

  /** The index record a file comes from: 'project', 'project#screens', 'lib:<id>'. */
  const recordOf = (path) => {
    const e = byPath.get(path);
    return e && (e.part === 'assets' ? e.sourceKey : `${e.sourceKey}#${e.part}`);
  };

  /** With `inSource`, a glob with a slash is matched against the path inside each source. */
  function grepFiles({ path, paths, glob: fileGlob, inSource = false }) {
    const under = (paths ?? [path]).map(normalizeVfsPath);
    let files = tree.entries.filter((e) => under.some((p) => p === '/' || e.path === p || e.path.startsWith(`${p}/`)));
    if (fileGlob) {
      const full = fileGlob.includes('/');
      let re;
      try {
        re = globToRegExp(full && !inSource ? absolutePattern(fileGlob) : fileGlob);
      } catch (e) {
        return { ok: false, error: e.message };
      }
      files = files.filter((e) => re.test(!full ? e.path.split('/').at(-1) : inSource ? e.rel : e.path));
    }
    return { ok: true, files: files.map((e) => ({ path: e.path, text: e.full ?? e.text, group: e.sourceKey })) };
  }

  return {
    glob,
    read,
    grepFiles,
    sourceOf: (path) => byPath.get(path)?.sourceKey,
    recordOf,
    paths: () => tree.entries.map((e) => e.path),
  };
}
