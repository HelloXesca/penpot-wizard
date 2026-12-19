/**
 * SRS-8 FR-1.3: paths of files inside a skill.
 */

export const SKILL_FILE = 'SKILL.md';
export const ALLOWED_EXTENSIONS = ['.md', '.txt', '.json', '.csv', '.yaml', '.yml', '.svg'];
export const MAX_PATH_PARTS = 4;

/** Normalises separators: backslashes become `/`, and a leading `./` is dropped. */
export function normalizeSkillPath(path) {
  return String(path ?? '').replace(/\\/g, '/').replace(/^(\.\/)+/, '');
}

export function extensionOf(path) {
  const base = path.split('/').pop() || '';
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot).toLowerCase() : '';
}

/**
 * Checks a path against FR-1.3.
 * @returns {{ ok: true } | { ok: false, kind: 'invalid' | 'skipped', reason: string }}
 *   `invalid` paths are errors; `skipped` files are left out of the skill and listed as not imported.
 */
export function checkSkillPath(rawPath) {
  const path = normalizeSkillPath(rawPath);
  if (!path) return { ok: false, kind: 'invalid', reason: 'the path is empty' };
  if (path.startsWith('/')) return { ok: false, kind: 'invalid', reason: 'paths must be relative to the skill folder' };
  const parts = path.split('/');
  if (parts.some((p) => p === '')) return { ok: false, kind: 'invalid', reason: 'the path has an empty part' };
  if (parts.some((p) => p === '..' || p === '.')) return { ok: false, kind: 'invalid', reason: 'paths may not contain "." or ".." parts' };
  if (parts.length > MAX_PATH_PARTS) return { ok: false, kind: 'invalid', reason: `paths may have at most ${MAX_PATH_PARTS} parts` };
  if (path === SKILL_FILE) return { ok: true };
  const ext = extensionOf(path);
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return { ok: false, kind: 'skipped', reason: "Skills can't run scripts or contain binary files here." };
  }
  return { ok: true };
}

/**
 * Finds the skill root in an imported set of paths: the folder of the SKILL.md closest to the
 * root (FR-3.2). Returns the paths re-rooted at that folder; files outside it are dropped.
 * @param {string[]} paths
 * @returns {{ root: string | null, mapping: Array<{ from: string, to: string }>, outside: string[] }}
 */
export function rerootAtSkill(paths) {
  const norm = paths.map((p) => normalizeSkillPath(p));
  const skillMds = norm.filter((p) => p === SKILL_FILE || p.endsWith('/' + SKILL_FILE));
  if (!skillMds.length) return { root: null, mapping: [], outside: norm };
  skillMds.sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  const root = skillMds[0].slice(0, -SKILL_FILE.length); // '' or 'folder/'
  const mapping = [];
  const outside = [];
  norm.forEach((p, i) => {
    if (p.startsWith(root)) mapping.push({ from: paths[i], to: p.slice(root.length) });
    else outside.push(p);
  });
  return { root, mapping, outside };
}
