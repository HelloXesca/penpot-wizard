/**
 * Read-only skill file system for one agent and one turn (SRS-8 FR-6.3, FR-6.4, FR-8.5).
 * Built from the agent's visible skills in the turn snapshot; it cannot see anything else.
 * Paths look like `/skills/<name>/SKILL.md` and `/skills/<name>/<path>`.
 * Tools: glob, read, grep (SRS-23 D-1).
 */
import { globToRegExp, absolutePattern } from './glob.js';
import { escapeSkillDelimiters, stripInvisible } from './text.js';
import { SKILL_FILE } from './paths.js';

export const ROOT = '/skills';
// SRS-23 FR-1.1: the tree has three roots. This file serves /skills; src/projectSearch serves the
// two below, behind its switch.
export const NOT_YET_ROOTS = ['/project', '/libraries'];
/** First segment of an absolute path or pattern, as "/name" ("" for "/"). */
export const rootOf = (absolute) => {
  const s = String(absolute).split('/')[1] ?? '';
  return s ? `/${s}` : '';
};
export const MAX_GLOB_RESULTS = 200;
export const READ_LINES = 400;
export const READ_CHARS = 24000;
export const MAX_READ_LINE = 2000;

/** Normalises a user path: absolute under /skills, no `.`/`..`, no trailing slash. */
export function normalizeVfsPath(p) {
  let s = String(p ?? '').trim();
  if (!s) return ROOT;
  if (!s.startsWith('/')) s = `${ROOT}/${s}`;
  const parts = [];
  for (const part of s.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return `/${parts.join('/')}`;
}

/**
 * The lines of a file with their numbers, capped as `read` caps them. Block delimiters are escaped.
 * @returns {{ totalLines:number, startLine:number, endLine:number, content:string, nextOffset?:number }}
 */
export function readLines(text, { offset = 1, limit = READ_LINES } = {}) {
  const lines = text.split('\n');
  if (lines.length > 1 && lines.at(-1) === '') lines.pop();
  const start = Math.max(1, Math.floor(offset) || 1);
  const maxLines = Math.max(1, Math.min(READ_LINES, Math.floor(limit) || READ_LINES));
  const out = [];
  let chars = 0;
  let n = start;
  for (; n <= lines.length && n < start + maxLines; n++) {
    let line = lines[n - 1];
    if (line.length > MAX_READ_LINE) line = `${line.slice(0, MAX_READ_LINE)}… [line cut at ${MAX_READ_LINE} characters]`;
    const row = `${String(n).padStart(6)}\t${line}`;
    if (chars + row.length + 1 > READ_CHARS && out.length) break;
    out.push(row);
    chars += row.length + 1;
  }
  const endLine = n - 1;
  const result = {
    totalLines: lines.length,
    startLine: start,
    endLine,
    content: escapeSkillDelimiters(stripInvisible(out.join('\n'))),
  };
  if (start > lines.length) result.content = '';
  if (endLine < lines.length) result.nextOffset = endLine + 1;
  return result;
}

/**
 * @param {{id:string, name:string, scope:string, files:Record<string,string>}[]} skills
 */
export function createSkillVfs(skills) {
  const entries = [];
  for (const skill of skills) {
    for (const [rel, text] of Object.entries(skill.files ?? {})) {
      entries.push({ path: `${ROOT}/${skill.name}/${rel}`, size: text.length, text, skill, rel });
    }
  }
  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const byPath = new Map(entries.map((e) => [e.path, e]));

  const isFolder = (p) => p === '/' || p === ROOT || entries.some((e) => e.path.startsWith(`${p}/`));

  function glob({ pattern }) {
    let re;
    try {
      re = globToRegExp(absolutePattern(pattern));
    } catch (e) {
      return { ok: false, error: e.message };
    }
    const all = entries.filter((e) => re.test(e.path));
    return {
      ok: true,
      paths: all.slice(0, MAX_GLOB_RESULTS).map((e) => ({ path: e.path, size: e.size })),
      total: all.length,
      truncated: all.length > MAX_GLOB_RESULTS,
    };
  }

  function read({ path, offset = 1, limit = READ_LINES }) {
    const p = normalizeVfsPath(path);
    const e = byPath.get(p);
    if (!e) {
      if (isFolder(p)) return { ok: false, error: `${p} is a folder. Use glob to list its files.` };
      return { ok: false, error: `No such file: ${p}` };
    }
    return { ok: true, path: p, ...readLines(e.text, { offset, limit }), skillId: e.skill.id, file: e.rel };
  }

  /** The files a grep covers: under `path` (a folder or a file) and matching `glob`. */
  function grepFiles({ path, glob: fileGlob }) {
    const p = normalizeVfsPath(path ?? ROOT);
    let files = entries.filter((e) => e.path === p || e.path.startsWith(`${p}/`));
    if (fileGlob) {
      let re;
      try {
        // Without a slash, the glob matches file names (like `*.md`); with one, full paths.
        re = globToRegExp(fileGlob.includes('/') ? absolutePattern(fileGlob) : fileGlob);
      } catch (e) {
        return { ok: false, error: e.message };
      }
      files = files.filter((e) => re.test(fileGlob.includes('/') ? e.path : e.path.split('/').at(-1)));
    }
    return { ok: true, files: files.map((e) => ({ path: e.path, text: e.text })) };
  }

  return { glob, read, grepFiles, size: entries.length, paths: () => entries.map((e) => e.path) };
}

/** True when this read counts as loading the skill (FR-6.7): SKILL.md from line 1. */
export function isSkillLoad(readResult) {
  return !!readResult?.ok && readResult.file === SKILL_FILE && readResult.startLine === 1;
}
