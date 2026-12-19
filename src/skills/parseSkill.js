/**
 * SRS-8 FR-1.6: parseSkill(files) checks a skill (FR-1.1 to FR-1.5, FR-8.4) and returns the
 * parsed skill, errors, warnings and skipped files. Pure: no storage, no hashing.
 */
import { parseFrontmatter, normalizeText } from './frontmatter';
import { checkSkillPath, normalizeSkillPath, SKILL_FILE } from './paths';
import { hasInvisibleOrControl } from './text';

export const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const MAX_NAME = 64;
export const MAX_DESCRIPTION = 1024;
export const SKILL_MD_WARN = 20000;

/** FR-1.5 size limits, in characters. */
export const LIMITS = {
  builtin: { skillMd: 24000, file: 200000, files: 500, total: 2000000 },
  user: { skillMd: 24000, file: 100000, files: 50, total: 256000 },
};

const limitsFor = (scope) => (scope === 'builtin' ? LIMITS.builtin : LIMITS.user);

const splitList = (v) => String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

function parseBool(v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (s === 'true' || s === 'yes') return true;
  if (s === 'false' || s === 'no' || s === '') return false;
  return null;
}

/** Relative Markdown link targets in `text` (no scheme, no anchor-only, no absolute path). */
export function relativeLinks(text) {
  const out = new Set();
  const re = /\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    let target = m[1];
    if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#') || target.startsWith('/')) continue;
    target = target.split('#')[0].split('?')[0];
    try {
      target = decodeURI(target);
    } catch {
      /* keep as is */
    }
    target = normalizeSkillPath(target);
    if (target) out.add(target);
  }
  return [...out];
}

/** A long file "has a contents list" when one of its first 20 lines is a Contents heading or it has 3+ links there. */
function hasContentsList(text) {
  const head = text.split('\n').slice(0, 20);
  if (head.some((l) => /^#{1,6}\s*(table of )?contents\b/i.test(l.trim()))) return true;
  const links = head.join('\n').match(/\]\([^)]+\)/g) || [];
  return links.length >= 3;
}

/**
 * @param {Record<string,string>} inputFiles path -> text (already decoded as UTF-8)
 * @param {{ scope?: 'builtin'|'personal'|'file' }} [opts]
 * @returns {{ ok: boolean, skill: object|null, errors: string[], warnings: string[], skipped: {path:string,reason:string}[] }}
 */
export function parseSkill(inputFiles, { scope = 'personal' } = {}) {
  const errors = [];
  const warnings = [];
  const skipped = [];
  const limits = limitsFor(scope);
  const files = {};

  for (const [rawPath, rawText] of Object.entries(inputFiles || {})) {
    const path = normalizeSkillPath(rawPath);
    const check = checkSkillPath(path);
    if (!check.ok) {
      if (check.kind === 'skipped') skipped.push({ path, reason: check.reason });
      else errors.push(`"${path || rawPath}": ${check.reason}`);
      continue;
    }
    if (typeof rawText !== 'string') {
      errors.push(`"${path}": the file is not UTF-8 text`);
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(files, path)) {
      errors.push(`"${path}": the skill has this file twice`);
      continue;
    }
    files[path] = normalizeText(rawText);
  }

  if (!Object.prototype.hasOwnProperty.call(files, SKILL_FILE)) {
    errors.push('The skill has no SKILL.md');
    return { ok: false, skill: null, errors, warnings, skipped };
  }

  const skillMd = files[SKILL_FILE];
  const fm = parseFrontmatter(skillMd);
  for (const e of fm.errors) errors.push(`${SKILL_FILE} line ${e.line}: ${e.message}`);

  const name = fm.data.name ?? '';
  const description = (fm.data.description ?? '').trim();
  if (!name) errors.push('`name` is missing');
  else if (!NAME_RE.test(name)) errors.push('`name` must use lowercase letters, digits and hyphens, with no hyphen at the start or end and no two in a row');
  else if (name.length > MAX_NAME) errors.push(`\`name\` may have at most ${MAX_NAME} characters`);
  if (!description) errors.push('`description` is missing');
  else if (description.length > MAX_DESCRIPTION) errors.push(`\`description\` may have at most ${MAX_DESCRIPTION} characters (it has ${description.length})`);
  for (const [field, value] of [['name', name], ['description', description]]) {
    if (/[<>]/.test(value)) errors.push(`\`${field}\` may not contain "<" or ">"`);
    if (hasInvisibleOrControl(value)) errors.push(`\`${field}\` may not contain control or invisible characters`);
  }

  // Sizes (FR-1.5).
  if (skillMd.length > limits.skillMd) errors.push(`SKILL.md has ${skillMd.length} characters; the limit is ${limits.skillMd}`);
  else if (skillMd.length > SKILL_MD_WARN) warnings.push(`SKILL.md has ${skillMd.length} characters; keep it under ${SKILL_MD_WARN} (about 5,000 tokens) and move detail to reference files`);
  const refPaths = Object.keys(files).filter((p) => p !== SKILL_FILE).sort();
  if (refPaths.length > limits.files) errors.push(`The skill has ${refPaths.length} reference files; the limit is ${limits.files}`);
  for (const p of refPaths) {
    if (files[p].length > limits.file) errors.push(`"${p}" has ${files[p].length} characters; the limit is ${limits.file}`);
  }
  const total = Object.values(files).reduce((n, t) => n + t.length, 0);
  if (total > limits.total) errors.push(`The skill has ${total} characters in all; the limit is ${limits.total}`);

  // Frontmatter keys (FR-1.4).
  const known = new Set(['name', 'description', 'disable-model-invocation', 'agents', 'suggested-agents']);
  const metadata = {};
  for (const [k, v] of Object.entries(fm.data)) if (!known.has(k)) metadata[k] = v;
  let disableModelInvocation = false;
  if ('disable-model-invocation' in fm.data) {
    const b = parseBool(fm.data['disable-model-invocation']);
    if (b === null) errors.push('`disable-model-invocation` must be true or false');
    else disableModelInvocation = b;
  }
  const agents = splitList(fm.data.agents);
  const suggestedAgents = splitList(fm.data['suggested-agents']);
  if (agents.length && scope !== 'builtin') warnings.push('`agents` is only used by built-in skills; use `suggested-agents`');
  const requestedTools = metadata['allowed-tools'] ? splitList(String(metadata['allowed-tools']).replace(/\s+/g, ',')) : [];

  // Links (FR-1.6, FR-11.3).
  const fromSkillMd = relativeLinks(fm.body);
  for (const target of fromSkillMd) {
    if (!Object.prototype.hasOwnProperty.call(files, target) && !skipped.some((s) => s.path === target)) {
      warnings.push(`SKILL.md links to "${target}", which is not in the skill`);
    }
  }
  const linkedFromSkillMd = new Set(fromSkillMd);
  for (const p of refPaths) {
    const dir = p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '';
    for (const target of relativeLinks(files[p])) {
      const resolved = normalizeSkillPath(dir + target);
      if (Object.prototype.hasOwnProperty.call(files, resolved) && resolved !== SKILL_FILE && !linkedFromSkillMd.has(resolved)) {
        warnings.push(`"${resolved}" is linked from "${p}" but not from SKILL.md; keep links one level deep`);
      }
    }
    if (files[p].split('\n').length > 100 && p.endsWith('.md') && !hasContentsList(files[p])) {
      warnings.push(`"${p}" has over 100 lines; start it with a contents list`);
    }
  }

  const ok = errors.length === 0;
  const skill = ok
    ? {
        name,
        description,
        disableModelInvocation,
        agents,
        suggestedAgents,
        requestedTools,
        metadata,
        body: fm.body,
        files,
        size: total,
      }
    : null;
  return { ok, skill, errors, warnings: [...new Set(warnings)], skipped };
}
