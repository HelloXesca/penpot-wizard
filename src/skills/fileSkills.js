/**
 * File skills as stored in the Penpot file (SRS-8 FR-5.1, FR-5.3, FR-5.7). Pure, except for the
 * SHA-256 of the content.
 *
 * Each skill is one shared plugin data key `skill.<id>` whose value is JSON:
 * `{ v: 1, id, name, files: { path: text }, sizes: { path: chars }, suggestedAgents,
 *    createdAt, createdBy, updatedAt, updatedBy, hash }`.
 * The id comes from the key, the name from the parsed SKILL.md, and the hash is computed here.
 * `name`, `hash`, `updatedBy` and `updatedAt` in the value are only hints (FR-5.3).
 */
import { parseSkill } from './parseSkill.js';
import { computeSkillHash } from './hash.js';

export const FILE_SKILL_PREFIX = 'skill.';
export const FILE_MAX_SKILLS = 30;
export const FILE_LIMIT = 512000;
const ID_RE = /^f-[A-Za-z0-9_-]{1,78}$/;

export const fileSkillKey = (id) => `${FILE_SKILL_PREFIX}${id}`;

export function newFileSkillId() {
  const uuid = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `f-${uuid}`;
}

const filesSize = (files) => Object.values(files).reduce((n, t) => n + t.length, 0);

/**
 * The value written for a skill. `files` must be the parsed (normalised) files that were hashed.
 * @returns {string}
 */
export function encodeFileSkill({ id, name, files, hash, suggestedAgents = [], createdAt, createdBy, updatedAt, updatedBy }) {
  const sizes = Object.fromEntries(Object.entries(files).map(([p, t]) => [p, t.length]));
  return JSON.stringify({ v: 1, id, name, files, sizes, suggestedAgents, createdAt, createdBy, updatedAt, updatedBy, hash });
}

/** Why a stored value is not a complete skill, or null (FR-5.3). */
function problemOf(record, id) {
  if (!record || typeof record !== 'object') return 'not readable';
  if (record.id !== id) return 'id does not match its key';
  if (!record.files || typeof record.files !== 'object') return 'no files';
  if (!record.sizes || typeof record.sizes !== 'object') return 'no file list';
  for (const [path, size] of Object.entries(record.sizes)) {
    if (typeof record.files[path] !== 'string') return `missing ${path}`;
    if (record.files[path].length !== size) return `${path} has the wrong size`;
  }
  for (const path of Object.keys(record.files)) {
    if (!(path in record.sizes)) return `${path} is not in the file list`;
    if (typeof record.files[path] !== 'string') return `${path} is not text`;
  }
  return null;
}

/**
 * Decodes what GET_FILE_SKILLS returned. Every entry gives one skill; a value that is not a
 * complete, valid skill gives an `incomplete` one, which is never usable (FR-5.3).
 * @param {{key:string, value:string}[]} entries
 * @returns {Promise<object[]>} resolver-shaped file skills, plus `raw`, `size` and `hint`
 */
export async function decodeFileSkills(entries = []) {
  const out = [];
  // PYA VULN-015: decode and hash a bounded number of entries of bounded size, whatever the
  // file holds (the plugin side applies the same bounds).
  for (const { key, value } of entries.slice(0, FILE_MAX_SKILLS * 2)) {
    if (typeof key !== 'string' || !key.startsWith(FILE_SKILL_PREFIX) || !value) continue;
    if (typeof value !== 'string' || value.length > FILE_LIMIT) continue;
    const id = key.slice(FILE_SKILL_PREFIX.length);
    if (!ID_RE.test(id)) continue;
    let record = null;
    try {
      record = JSON.parse(value);
    } catch {
      record = null;
    }
    const hint = {
      name: typeof record?.name === 'string' ? record.name : null,
      hash: typeof record?.hash === 'string' ? record.hash : null,
      createdBy: typeof record?.createdBy === 'string' ? record.createdBy : null,
      createdAt: typeof record?.createdAt === 'string' ? record.createdAt : null,
      updatedBy: typeof record?.updatedBy === 'string' ? record.updatedBy : null,
      updatedAt: typeof record?.updatedAt === 'string' ? record.updatedAt : null,
      suggestedAgents: Array.isArray(record?.suggestedAgents) ? record.suggestedAgents.filter((a) => typeof a === 'string') : [],
    };
    const base = { id, scope: 'file', source: 'user', raw: value, hint };

    const problem = problemOf(record, id);
    const parsed = problem ? null : parseSkill(record.files, { scope: 'file' });
    if (problem || !parsed.ok) {
      out.push({
        ...base,
        name: (parsed?.skill?.name ?? hint.name ?? id).slice(0, 64),
        description: '',
        body: '',
        files: null,
        hash: null,
        size: problem ? 0 : filesSize(record.files),
        incomplete: true,
        problem: problem ?? parsed.errors[0],
      });
      continue;
    }
    out.push({
      ...parsed.skill,
      ...base,
      hash: await computeSkillHash(parsed.skill.files),
      size: filesSize(parsed.skill.files),
      incomplete: false,
    });
  }
  return out;
}

/** Space a file's skills use, optionally without one of them (FR-5.7). */
export function fileSpaceUsed(skills, exceptId = null) {
  let count = 0;
  let chars = 0;
  for (const s of skills) {
    if (s.id === exceptId) continue;
    count += 1;
    chars += s.raw?.length ?? 0;
  }
  return { count, chars };
}
