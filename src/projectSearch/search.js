/**
 * SRS-23 step 2 part 2: glob, read and grep over /project and /libraries, used by the file tools
 * only while the project search switch is on. A request that reaches above /skills also searches the
 * skills. Order: the file, libraries by name, skills (FR-1.7).
 */
import { absolutePattern } from '@/skills/glob';
import { escapeSkillDelimiters } from '@/skills/text';
import { normalizeVfsPath, rootOf, MAX_GLOB_RESULTS, NOT_YET_ROOTS, ROOT } from '@/skills/vfs';
import { oneLine } from './render.js';
import { buildProjectTree, createProjectVfs } from './tree.js';

const SKILLS = Object.freeze({ key: 'skills', root: ROOT, name: 'your skills', unread: [], truncated: [] });
export const NOTHING_MATCHES_PATH = 'No file matches this path or glob, so nothing was searched.';
export const LIBRARIES_NOT_SEARCHED = '/libraries is not available yet, so it was not searched.';

const forRoot = (pattern) => normalizeVfsPath(absolutePattern(pattern));
/** The root may be written in any letter case ("/Project/x"); the rest is case-sensitive. */
const lowerRoot = (absolute) => absolute.replace(/^\/[^/]+/, (s) => (NOT_YET_ROOTS.includes(s.toLowerCase()) ? s.toLowerCase() : s));
/** "/project" or "/libraries" for those alone, "/skills" for the skills alone, "/" for anything wider. */
function reachOf(absolute) {
  const root = rootOf(absolute).toLowerCase();
  if (NOT_YET_ROOTS.includes(root)) return root;
  return root === ROOT ? ROOT : '/';
}

/** Whether a path or a glob pattern can match something under `root`. */
function canReach(absolute, root) {
  const wildcard = absolute.search(/[*?{]/);
  const fixed = wildcard < 0 ? absolute : absolute.slice(0, wildcard);
  if (fixed === '/' || fixed === root || fixed.startsWith(`${root}/`)) return true;
  return wildcard < 0 ? root.startsWith(`${fixed}/`) : root.startsWith(fixed);
}

const shownName = (name) => escapeSkillDelimiters(oneLine(name));
const label = (source) => (source.key === 'project' ? 'this file' : shownName(source.name));
const sum = (totals) => Object.values(totals).reduce((n, v) => n + v, 0);

/** What each source still has beyond the items shown (FR-1.6). */
function moreOf(sources, totals, shown, keyOf) {
  const seen = {};
  for (const item of shown) seen[keyOf(item)] = (seen[keyOf(item)] ?? 0) + 1;
  return sources
    .map((s) => ({ source: s.root, name: shownName(s.name), label: label(s), count: (totals[s.key] ?? 0) - (seen[s.key] ?? 0) }))
    .filter((m) => m.count > 0);
}

/** Parts that were not read, so that an answer never passes for "nothing exists". */
function notReadOf(sources, libraries) {
  const list = [];
  const sentences = [];
  for (const s of sources) {
    if (s.unread.length) sentences.push(`Not read: ${s.unread.join(', ')} in ${label(s)}.`);
    if (s.truncated.length) sentences.push(`Only part of the ${s.truncated.join(', ')} in ${label(s)} was read.`);
    for (const part of [...s.unread, ...s.truncated]) list.push({ source: s.root, part });
  }
  if (libraries) {
    sentences.push(LIBRARIES_NOT_SEARCHED);
    list.push({ source: '/libraries', part: 'all' });
  }
  if (list.length) sentences.push('This does not mean that nothing exists there.');
  return { list, text: sentences.map((s) => ` ${s}`).join('') };
}

const groupsText = (groups) =>
  groups
    .filter((g) => g.groups.length)
    .map((g) => ` Main groups of ${g.label}: ${g.groups.map((x) => `${x.label} (${x.count})`).join(', ')}.`)
    .join('');

/**
 * @param {{ provider: import('./source.js').ProjectSourceProvider, runner: {search: Function},
 *           fitResult: Function, notYet: Function, escapeHits: Function, readAnswer: Function,
 *           ok: Function, fail: Function, maxChars: number }} deps the file tools' own helpers and result cap
 */
export function createProjectSearch({ provider, runner, maxChars, fitResult, notYet, escapeHits, readAnswer, ok, fail }) {
  async function load() {
    try {
      const snapshot = await provider.load();
      const tree = buildProjectTree(snapshot);
      return { tree, vfs: createProjectVfs(tree), librariesNotRead: snapshot.notRead.includes('/libraries') };
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      return {
        failed: fail(`The design file could not be read (${reason}). This does not mean the asset does not exist.`, {
          unavailable: '/project',
          searched: [],
        }),
      };
    }
  }

  /** The refusal while no library can be read and only libraries were asked for. */
  const noLibraries = (loaded, roots, payload) =>
    roots.includes('/libraries') && loaded.librariesNotRead && !loaded.tree.sources.some((s) => s.kind === 'library')
      ? notYet('/libraries', payload)
      : null;

  /**
   * Nothing found: the sources searched and their main groups (FR-1.5). With many libraries, groups
   * and then names are left out until the whole result fits (FR-1.3).
   */
  function emptyAnswer({ listKey, payload, items, sources, nothing, none, advice, notRead }) {
    const grouped = nothing ? [] : sources.filter((s) => s.groups);
    const build = (withGroups, withNames) => {
      const named = sources.slice(0, withNames);
      const shown = grouped.slice(0, withGroups);
      const unnamed = sources.length - named.length;
      const ungrouped = grouped.length - shown.length;
      const cut = unnamed > 0 || ungrouped > 0;
      const names = `${named.map(label).join(', ')}${unnamed ? ` and ${unnamed} more` : ''}`;
      const left = ungrouped ? ` Main groups of ${ungrouped} sources are left out. ${advice}` : '';
      const message = nothing ?? `${none} in ${names}.${groupsText(shown.map((s) => ({ label: label(s), groups: s.groups })))}${left}`;
      return ok(`${message}${notRead.text}`, {
        ...payload,
        [listKey]: items,
        searched: nothing ? [] : named.map((s) => ({ source: s.root, name: shownName(s.name) })),
        ...(nothing ? {} : { groups: shown.map((s) => ({ source: s.root, name: shownName(s.name), groups: s.groups })) }),
        ...(notRead.list.length ? { notRead: notRead.list } : {}),
        ...(cut ? { truncated: true, narrow: advice } : {}),
      });
    };
    let withGroups = grouped.length;
    let withNames = sources.length;
    let result = build(withGroups, withNames);
    const tooLong = () => JSON.stringify(result).length > maxChars;
    while (tooLong() && withGroups > 0) result = build(--withGroups, withNames);
    while (tooLong() && withNames > 0) result = build(withGroups, --withNames);
    return result;
  }

  /**
   * Caps the list and counts what was cut per source.
   * @param {{ listKey: string, payload: object, items: object[], totals: object, keyOf: Function, sources: object[],
   *           nothing: string|null, found: Function, none: string, advice: string, wide: boolean, librariesNotRead: boolean }} a
   */
  function answer({ listKey, payload, items, totals, keyOf, sources, nothing, found, none, advice, wide, librariesNotRead }) {
    const total = sum(totals);
    const empty = !items.length;
    const notRead = notReadOf(sources, librariesNotRead && (wide || empty));
    const capped = (shown, more) =>
      `Showing ${shown} of ${total}. ${more.map((m) => `${m.count} more in ${m.label}`).join(', ')}. ${advice}${notRead.text}`;
    const plain = (more) => more.map((m) => ({ source: m.source, name: m.name, count: m.count }));

    if (empty) {
      return emptyAnswer({ listKey, payload, items, sources, nothing, none, advice, notRead });
    }

    // Counted as if nothing were shown, so that the fit leaves room for the final counts and message.
    const worst = moreOf(sources, totals, [], keyOf);
    const result = ok(capped(total, worst), {
      ...payload,
      [listKey]: items,
      more: plain(worst),
      ...(notRead.list.length ? { notRead: notRead.list } : {}),
      truncated: false,
      narrow: advice,
    });
    const fitted = fitResult(result, listKey, advice);
    const shown = fitted.payload[listKey];
    const more = moreOf(sources, totals, shown, keyOf);
    if (more.length) {
      fitted.message = capped(shown.length, more);
      fitted.payload.more = plain(more);
      fitted.payload.truncated = true;
    } else {
      fitted.message = `${total}${found(total)}.${notRead.text}`;
      delete fitted.payload.more;
      delete fitted.payload.truncated;
      delete fitted.payload.narrow;
    }
    return fitted;
  }

  const globReaches = (pattern) => reachOf(forRoot(pattern)) !== ROOT;
  const readReaches = (path) => NOT_YET_ROOTS.includes(reachOf(normalizeVfsPath(path)));
  const grepReaches = ({ path, glob }) =>
    reachOf(normalizeVfsPath(path ?? ROOT)) !== ROOT || (!!glob?.includes('/') && reachOf(forRoot(glob)) !== ROOT);

  async function glob({ pattern }, skills) {
    const absolute = lowerRoot(forRoot(pattern));
    const reach = reachOf(absolute);
    const loaded = await load();
    if (loaded.failed) return loaded.failed;
    const refused = noLibraries(loaded, [reach], { pattern });
    if (refused) return refused;
    const wide = reach === '/';
    const project = loaded.vfs.glob({ pattern: absolute });
    if (!project.ok) return fail(project.error, { pattern });
    const paths = [...project.paths];
    const totals = { ...project.totals };
    const sources = loaded.tree.sources.filter((s) => canReach(absolute, s.root));
    if (wide && canReach(absolute, ROOT)) {
      const own = skills.glob({ pattern });
      if (!own.ok) return fail(own.error, { pattern });
      paths.push(...own.paths);
      totals.skills = own.total;
      sources.push(SKILLS);
    }
    return answer({
      listKey: 'paths',
      payload: { pattern },
      items: paths.slice(0, MAX_GLOB_RESULTS),
      totals,
      keyOf: (p) => loaded.vfs.sourceOf(p.path) ?? SKILLS.key,
      sources,
      nothing: sources.length ? null : NOTHING_MATCHES_PATH,
      found: (n) => (n === 1 ? ' file matches' : ' files match'),
      none: 'No files match',
      advice: 'Use a narrower pattern.',
      wide,
      librariesNotRead: loaded.librariesNotRead,
    });
  }

  async function read({ path, offset, limit }) {
    const absolute = lowerRoot(normalizeVfsPath(path));
    const loaded = await load();
    if (loaded.failed) return loaded.failed;
    const refused = noLibraries(loaded, [reachOf(absolute)], { path });
    if (refused) return refused;
    const r = loaded.vfs.read({ path: absolute, offset, limit });
    if (r.ok) return readAnswer(r);
    if (!r.error.startsWith('No such file:')) return fail(r.error, { path });
    const notRead = notReadOf(loaded.tree.sources.filter((s) => canReach(absolute, s.root)), false);
    return fail(`${r.error}.${notRead.text}`, { path, ...(notRead.list.length ? { notRead: notRead.list } : {}) });
  }

  async function grep({ pattern, path, glob: fileGlob, outputMode, context, ignoreCase, limit }, skills) {
    const full = !!fileGlob?.includes('/');
    // A relative glob under an absolute path in /project or /libraries is taken inside that source.
    const inSource = full && !fileGlob.trim().startsWith('/') && !!path?.trim().startsWith('/') && NOT_YET_ROOTS.includes(reachOf(normalizeVfsPath(path)));
    const globPath = full && !inSource ? lowerRoot(forRoot(fileGlob)) : null;
    // No path, and a glob that names another root: the glob says where to look.
    const p = path === undefined && globPath && reachOf(globPath) !== ROOT ? '/' : lowerRoot(normalizeVfsPath(path ?? ROOT));
    const loaded = await load();
    if (loaded.failed) return loaded.failed;
    const reaches = [reachOf(p), ...(globPath ? [reachOf(globPath)] : [])];
    const refused = noLibraries(loaded, reaches, { pattern, path: p });
    if (refused) return refused;
    const wide = reaches.every((r) => r === '/');
    const project = loaded.vfs.grepFiles({ path: p, glob: globPath ?? fileGlob, inSource });
    if (!project.ok) return fail(project.error, { pattern });
    const inRange = (root) => canReach(p, root) && (!globPath || canReach(globPath, root));
    const files = [...project.files];
    const sources = loaded.tree.sources.filter((s) => inRange(s.root));
    if (inRange(ROOT)) {
      const own = skills.grepFiles({ path: p === '/' ? ROOT : p, glob: fileGlob });
      if (!own.ok) return fail(own.error, { pattern });
      files.push(...own.files.map((f) => ({ ...f, group: SKILLS.key })));
      sources.push(SKILLS);
    }
    const r = files.length
      ? await runner.search({ files, pattern, ignoreCase, outputMode, context, limit })
      : { ok: true, mode: 'regex', results: [], totals: {} };
    if (!r.ok) return fail(r.error, { pattern });
    const groupOf = new Map(files.map((f) => [f.path, f.group]));
    const unit = outputMode === 'content' ? ['matching line', 'matching lines'] : ['result', 'results'];
    return answer({
      listKey: 'results',
      payload: {
        pattern,
        outputMode,
        mode: r.mode,
        ...(r.notice ? { notice: r.notice } : {}),
        ...(outputMode === 'count' ? { total: r.total ?? 0 } : {}),
      },
      items: escapeHits(r.results),
      totals: r.totals ?? {},
      keyOf: (x) => groupOf.get(x.path),
      sources,
      nothing: files.length ? null : NOTHING_MATCHES_PATH,
      found: (n) => ` ${unit[n === 1 ? 0 : 1]}`,
      none: 'No matches',
      advice: 'Use a smaller limit, a path or a more specific pattern.',
      wide,
      librariesNotRead: loaded.librariesNotRead,
    });
  }

  return { globReaches, readReaches, grepReaches, glob, read, grep };
}
