/**
 * Built-in skills registry (SRS-8 FR-2.1, FR-2.5, FR-12).
 *
 * Every SKILL.md is bundled eagerly, because the listing needs names and descriptions. Each skill's
 * other files live in its own lazy chunk (`<folder>/index.js`), loaded whole the first time the
 * skill becomes visible to an agent, then cached for the session.
 */
import { parseSkill } from './parseSkill.js';
import { hashInput } from './hash.js';

const SKILL_MDS = import.meta.glob('../assets/skills/*/SKILL.md', { query: '?raw', import: 'default', eager: true });
const LOADERS = import.meta.glob('../assets/skills/*/index.js', { import: 'default' });

export const BUILTIN_PREFIX = 'builtin:';

const folderOf = (globPath) => globPath.split('/').at(-2);

/** FNV-1a, 32 bit, as hex. Enough to tell two plugin builds' SKILL.md apart. */
function fnv1a(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * Headers of all built-in skills, from SKILL.md only. A built-in whose SKILL.md does not parse, or
 * whose folder name differs from its `name`, is left out and reported in `broken`.
 */
function buildHeaders(skillMds = SKILL_MDS) {
  const headers = [];
  const broken = [];
  for (const [globPath, text] of Object.entries(skillMds)) {
    const folder = folderOf(globPath);
    const parsed = parseSkill({ 'SKILL.md': text }, { scope: 'builtin' });
    if (!parsed.ok) {
      broken.push({ folder, errors: parsed.errors });
      continue;
    }
    if (parsed.skill.name !== folder) {
      broken.push({ folder, errors: [`folder "${folder}" must match the skill name "${parsed.skill.name}"`] });
      continue;
    }
    const { name, description, agents, disableModelInvocation, metadata, body } = parsed.skill;
    headers.push({
      id: BUILTIN_PREFIX + name,
      scope: 'builtin',
      name,
      description,
      agents,
      disableModelInvocation,
      metadata,
      body,
      hash: BUILTIN_PREFIX + fnv1a(hashInput({ 'SKILL.md': text })),
    });
  }
  headers.sort((a, b) => a.name.localeCompare(b.name));
  return { headers, broken };
}

const { headers: HEADERS, broken: BROKEN } = buildHeaders();

/** @returns {object[]} built-in skill headers, sorted by name */
export function builtinSkillHeaders() {
  return HEADERS;
}

/** Built-ins that failed to parse at build time (should be empty; AC-2 checks it). */
export function brokenBuiltinSkills() {
  return BROKEN;
}

export function isBuiltinId(id) {
  return typeof id === 'string' && id.startsWith(BUILTIN_PREFIX);
}

const loaded = new Map(); // id → parsed skill
const pending = new Map(); // id → Promise

/** The loaded skill (with all files), or undefined if its chunk has not been loaded. */
export function getLoadedBuiltin(id) {
  return loaded.get(id);
}

/**
 * Loads a built-in skill's chunk and parses all its files. Cached for the session.
 * @returns {Promise<object>} the parsed skill, plus `id`, `scope` and `hash`
 * @throws if the id is unknown, the chunk fails to load or the files do not parse
 */
export function loadBuiltinSkill(id) {
  if (loaded.has(id)) return Promise.resolve(loaded.get(id));
  if (pending.has(id)) return pending.get(id);
  const header = HEADERS.find((h) => h.id === id);
  const loader = header && LOADERS[`../assets/skills/${header.name}/index.js`];
  if (!loader) return Promise.reject(new Error(`Unknown built-in skill: ${id}`));
  const p = loader()
    .then((raw) => {
      const files = {};
      for (const [k, v] of Object.entries(raw)) files[k.replace(/^\.\//, '')] = v;
      const parsed = parseSkill(files, { scope: 'builtin' });
      if (!parsed.ok) throw new Error(`Built-in skill ${header.name} does not parse: ${parsed.errors.join('; ')}`);
      const skill = { ...parsed.skill, id, scope: 'builtin', hash: header.hash };
      loaded.set(id, skill);
      return skill;
    })
    .finally(() => pending.delete(id));
  pending.set(id, p);
  return p;
}

/**
 * Loads every listed id that is not loaded yet (FR-7.1). Never throws.
 * @returns {Promise<{loaded: string[], failed: {id:string, error:string}[]}>}
 */
export async function ensureBuiltinsLoaded(ids) {
  const want = [...new Set(ids)].filter(isBuiltinId);
  const results = await Promise.allSettled(want.map((id) => loadBuiltinSkill(id)));
  const out = { loaded: [], failed: [] };
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') out.loaded.push(want[i]);
    else out.failed.push({ id: want[i], error: r.reason?.message || String(r.reason) });
  });
  return out;
}

// Exposed for tests.
export const __test = { buildHeaders, fnv1a, resetCache: () => loaded.clear() };
