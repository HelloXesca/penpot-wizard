/**
 * File tools glob, read, grep (SRS-23 FR-1.1, D-1), over /skills, and over /project when the project
 * search switch is on (off by default, SRS-23 step 2 part 2); formerly
 * skill-glob, skill-read, skill-grep (SRS-8 FR-6.3 to FR-6.5, FR-7.2, FR-7.3, FR-8.5).
 * Shaped after Claude Code's Glob, Read and Grep.
 *
 * Access (FR-6.4): the calling agent is the last entry of experimental_context.delegationChain,
 * and it sees only its own visible skills in the turn snapshot. Everything else is "No such file".
 */
import { z } from 'zod';
import { ToolResponse } from '@/types/types';
import { createSkillVfs, isSkillLoad, normalizeVfsPath, rootOf, NOT_YET_ROOTS, ROOT } from '@/skills/vfs';
import { absolutePattern } from '@/skills/glob';
import { escapeSkillDelimiters } from '@/skills/text';
import { getDefaultGrepRunner } from '@/skills/grepRunner';
import { getTurnSkills, recordSkillUse } from '@/stores/streamingMessageStore';
import { projectSearchOn } from '@/projectSearch/switch';
import { createLiveProvider } from '@/projectSearch/source';
import { createProjectSearch } from '@/projectSearch/search';

export { SKILL_TOOL_IDS } from '@/skills/toolIds';
export const MAX_RESULT_CHARS = 24000;
export const NOT_AVAILABLE = 'Skills are not available in this call.';

const fail = (message, payload = {}) => ({ ...ToolResponse, success: false, message, payload });
const ok = (message, payload) => ({ ...ToolResponse, success: true, message, payload });

export const SKILLS_ONLY_NOTE = 'Only your skills (/skills) were searched. /project and /libraries are not available yet.';
// SRS-23 FR-1.1: a miss must not read as a missing design asset.
export const MISSING_FILE_NOTE = 'This tool reads only your skills (/skills). /project and /libraries are not available yet.';
export const NOTHING_SEARCHED = 'No skill file matches this path or glob, so nothing was searched. /project and /libraries are not available yet.';
export const NARROWED_NO_MATCHES = 'No matches in the skill files searched. /project and /libraries are not available yet.';
export const notYetMessage = (root) =>
  `${root} is not available yet. This tool reads only /skills for now, so nothing under ${root} was searched. This does not mean the asset does not exist.`;

// With the project search switch off, /project and /libraries are refused.
const notYet = (absolute, payload) => {
  // Any letter case, so "/Project/x" is not reported as a missing file.
  const root = rootOf(absolute).toLowerCase();
  return NOT_YET_ROOTS.includes(root) ? fail(notYetMessage(root), { ...payload, unavailable: root, searched: [] }) : null;
};
const outsideSkills = (absolute) => rootOf(absolute) !== ROOT;
/** A pattern with `//`, `.` and `..` resolved; only for the refusal, matching takes it as written. */
const forRefusal = (pattern) => normalizeVfsPath(absolutePattern(pattern));
/** SRS-23 FR-1.5: what was searched; with a note when the request reached above /skills. */
const scope = (wide) => ({ searched: [ROOT], ...(wide ? { scopeNote: SKILLS_ONLY_NOTE } : {}) });

/** Matching lines with the block delimiters escaped (SRS-8 FR-8.5). */
export const escapeHits = (results) =>
  results.map((x) =>
    'text' in x
      ? {
          ...x,
          text: escapeSkillDelimiters(x.text),
          ...(x.before ? { before: x.before.map(escapeSkillDelimiters) } : {}),
          ...(x.after ? { after: x.after.map(escapeSkillDelimiters) } : {}),
        }
      : x
  );

/** The calling agent (FR-6.4). */
export function callingAgent(context) {
  const chain = context?.delegationChain;
  return Array.isArray(chain) && chain.length ? chain[chain.length - 1] : null;
}

/**
 * Keeps a result within MAX_RESULT_CHARS by dropping items from the end of `payload[listKey]`.
 * @returns the result, with `truncated: true` and `narrow` advice when something was dropped
 */
export function fitResult(result, listKey, narrow) {
  const size = () => JSON.stringify(result).length;
  if (size() <= MAX_RESULT_CHARS) return result;
  const list = result.payload[listKey];
  result.payload.truncated = true;
  result.payload.narrow = narrow;
  if (Array.isArray(list)) {
    // binary search for the longest prefix that fits
    let lo = 0;
    let hi = list.length;
    const full = [...list];
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      result.payload[listKey] = full.slice(0, mid);
      if (size() <= MAX_RESULT_CHARS) lo = mid;
      else hi = mid - 1;
    }
    result.payload[listKey] = full.slice(0, lo);
  } else if (typeof list === 'string') {
    let text = list;
    while (text && size() > MAX_RESULT_CHARS) {
      text = text.slice(0, Math.max(0, text.lastIndexOf('\n', text.length - 2)));
      result.payload[listKey] = text;
    }
  }
  return result;
}

/** The result of a read that found its file, within the caps. */
function readAnswer(r) {
  const { content, totalLines, startLine, endLine, nextOffset } = r;
  const result = ok(`${r.path}, lines ${startLine}-${endLine} of ${totalLines}.`, {
    path: r.path,
    totalLines,
    startLine,
    endLine,
    ...(nextOffset ? { nextOffset } : {}),
    content,
  });
  const fitted = fitResult(result, 'content', 'Read fewer lines (limit) or continue with offset.');
  if (fitted.payload.truncated) {
    const shown = fitted.payload.content.split('\n').length;
    fitted.payload.endLine = startLine + shown - 1;
    fitted.payload.nextOffset = fitted.payload.endLine + 1;
  }
  return fitted;
}

/**
 * @param {{ getSnapshot: () => any, recordUse: (u:object) => void, runner: {search: Function},
 *           project?: { isOn: () => boolean, provider: import('@/projectSearch/source').ProjectSourceProvider } }} deps
 */
export function createSkillFsTools({ getSnapshot, recordUse, runner, project }) {
  const cache = new WeakMap(); // snapshot → Map(agentId → vfs)
  const search = project ? createProjectSearch({ provider: project.provider, runner, maxChars: MAX_RESULT_CHARS, fitResult, notYet, escapeHits, readAnswer, ok, fail }) : null;
  const projectOn = () => !!project?.isOn();

  function vfsFor(context) {
    const snapshot = getSnapshot();
    const agentId = callingAgent(context);
    if (!snapshot || !agentId) return null;
    let perSnapshot = cache.get(snapshot);
    if (!perSnapshot) cache.set(snapshot, (perSnapshot = new Map()));
    if (!perSnapshot.has(agentId)) {
      perSnapshot.set(agentId, createSkillVfs(snapshot.perAgent?.[agentId]?.visible ?? []));
    }
    return { vfs: perSnapshot.get(agentId), agentId };
  }

  const glob = {
    id: 'glob',
    name: 'Glob',
    description: `List files by glob pattern, sorted by path, with sizes. For now this tool covers only your skills (/skills). The design file (/project) and its libraries (/libraries) are not available here yet, so do not use it to look for components, colours, typography, tokens or screens.
Paths look like /skills/<name>/SKILL.md. A pattern that does not start with "/" is taken under /skills/. Supports *, **, ? and {a,b}. "/skills/*/SKILL.md" lists all your skills; "/skills/<name>/**" lists one skill's files. At most 200 results.`,
    inputSchema: z.object({
      pattern: z.string().min(1).max(200).describe('Glob pattern, for example "/skills/*/SKILL.md" or "icon-libraries/libraries/*.md".'),
    }),
    function: async ({ pattern }, options = {}) => {
      const ctx = vfsFor(options.experimental_context);
      if (!ctx) return fail(NOT_AVAILABLE);
      if (projectOn() && search.globReaches(pattern)) return search.glob({ pattern }, ctx.vfs);
      const abs = absolutePattern(pattern);
      const refused = notYet(forRefusal(pattern), { pattern });
      if (refused) return refused;
      const r = ctx.vfs.glob({ pattern });
      if (!r.ok) return fail(r.error, { pattern });
      const wide = outsideSkills(abs);
      const result = ok(r.paths.length ? `${r.total} files match.` : `No files match. ${SKILLS_ONLY_NOTE}`, {
        pattern,
        paths: r.paths,
        // FR-1.6: the count is filled in after the fit, which may drop more paths.
        ...(r.total ? { more: [{ source: ROOT, count: r.total }] } : {}),
        ...(!r.paths.length || wide ? scope(wide) : {}),
        ...(r.truncated ? { truncated: true, narrow: 'Use a narrower pattern.' } : {}),
      });
      const fitted = fitResult(result, 'paths', 'Use a narrower pattern.');
      const left = r.total - fitted.payload.paths.length;
      if (left > 0) fitted.payload.more[0].count = left;
      else delete fitted.payload.more;
      return fitted;
    },
    toStoredOutput: (output) => output,
  };

  const read = {
    id: 'read',
    name: 'Read',
    description: `Read a file from your skills, with line numbers. For now this tool covers only your skills (/skills). The design file (/project) and its libraries (/libraries) are not available here yet. Read a skill's SKILL.md when the task matches its description; open other files only when SKILL.md points to them. A path that does not start with "/" is taken under /skills/.
Returns at most 400 lines or 24,000 characters; when there is more, use offset = nextOffset.`,
    inputSchema: z.object({
      path: z.string().min(1).describe('File path, for example "/skills/penpot-naming/SKILL.md".'),
      offset: z.number().int().min(1).optional().describe('First line to read (default 1).'),
      limit: z.number().int().min(1).max(400).optional().describe('Most lines to read (default 400).'),
    }),
    function: async ({ path, offset, limit }, options = {}) => {
      const ctx = vfsFor(options.experimental_context);
      if (!ctx) return fail(NOT_AVAILABLE);
      if (projectOn() && search.readReaches(path)) return search.read({ path, offset, limit });
      const refused = notYet(normalizeVfsPath(path), { path });
      if (refused) return refused;
      const r = ctx.vfs.read({ path, offset, limit });
      // A folder error stays as it is; only a missing file gets the note.
      if (!r.ok) return fail(r.error.startsWith('No such file:') ? `${r.error}. ${MISSING_FILE_NOTE}` : r.error, { path });
      if (isSkillLoad(r)) recordUse({ agentId: ctx.agentId, skillId: r.skillId, by: 'read' });
      return readAnswer(r);
    },
    // FR-7.3: stored outputs keep the line range, not the file text.
    toStoredOutput: (output) => {
      if (!output?.payload || !('content' in output.payload)) return output;
      const { content, ...rest } = output.payload;
      return { ...output, payload: rest };
    },
  };

  const grep = {
    id: 'grep',
    name: 'Grep',
    description: `Search the text of your skills with a JavaScript regular expression. For now this tool covers only your skills (/skills). The design file (/project) and its libraries (/libraries) are not available here yet, so an empty result says nothing about the design.
outputMode: "files" (paths with match counts, default), "content" (matching lines with line numbers, with optional context lines) or "count".
Narrow with path (a skill folder or file, for example "/skills/icon-libraries/names") and glob (file names, for example "*.md"). At most 100 results.`,
    inputSchema: z.object({
      pattern: z.string().min(1).max(200).describe('Regular expression, for example "arrow-(left|right)".'),
      path: z.string().optional().describe('Folder or file under /skills to search. Default: all your skills.'),
      glob: z.string().optional().describe('Only files whose name matches, for example "*.md".'),
      outputMode: z.enum(['files', 'content', 'count']).optional(),
      context: z.number().int().min(0).max(5).optional().describe('Lines before and after each match (content mode).'),
      ignoreCase: z.boolean().optional(),
      limit: z.number().int().min(1).max(100).optional(),
    }),
    function: async ({ pattern, path, glob: fileGlob, outputMode = 'files', context = 0, ignoreCase = false, limit = 100 }, options = {}) => {
      const ctx = vfsFor(options.experimental_context);
      if (!ctx) return fail(NOT_AVAILABLE);
      if (projectOn() && search.grepReaches({ path, glob: fileGlob })) {
        return search.grep({ pattern, path, glob: fileGlob, outputMode, context, ignoreCase, limit }, ctx.vfs);
      }
      const p = normalizeVfsPath(path ?? ROOT);
      // A glob without a slash matches file names, so only one with a slash names a root.
      const globAbs = fileGlob?.includes('/') ? absolutePattern(fileGlob) : null;
      const refused = notYet(p, { pattern, path: p }) ?? (globAbs ? notYet(forRefusal(fileGlob), { pattern, glob: fileGlob }) : null);
      if (refused) return refused;
      const wide = p === '/' || (globAbs ? outsideSkills(globAbs) : false);
      const sel = ctx.vfs.grepFiles({ path: p === '/' ? ROOT : p, glob: fileGlob });
      if (!sel.ok) return fail(sel.error, { pattern });
      const r = sel.files.length
        ? await runner.search({ files: sel.files, pattern, ignoreCase, outputMode, context, limit })
        : { ok: true, mode: 'regex', outputMode, results: [], truncated: false, total: 0 };
      if (!r.ok) return fail(r.error, { pattern });
      const results = escapeHits(r.results);
      // FR-1.5: an empty result claims no more than what was searched.
      const searchedNothing = !sel.files.length;
      const narrowed = (p !== '/' && p !== ROOT) || !!fileGlob;
      const noMatches = searchedNothing ? NOTHING_SEARCHED : narrowed ? NARROWED_NO_MATCHES : `No matches. ${SKILLS_ONLY_NOTE}`;
      const result = ok(results.length ? `${results.length} results.` : noMatches, {
        pattern,
        outputMode,
        mode: r.mode,
        ...(r.notice ? { notice: r.notice } : {}),
        ...(outputMode === 'count' ? { total: r.total } : {}),
        results,
        ...(searchedNothing ? { searched: [] } : !results.length || wide ? scope(wide) : {}),
        ...(r.truncated ? { truncated: true, narrow: 'Use a smaller limit, a path or a more specific pattern.' } : {}),
      });
      return fitResult(result, 'results', 'Use a smaller limit, a path, or read with an offset.');
    },
    // FR-7.3: stored outputs keep paths, line numbers and counts, not file text.
    toStoredOutput: (output) => {
      if (!Array.isArray(output?.payload?.results)) return output;
      return {
        ...output,
        payload: { ...output.payload, results: output.payload.results.map(({ path, line, count }) => ({ path, ...(line ? { line } : {}), ...(count ? { count } : {}) })) },
      };
    },
  };

  return [glob, read, grep];
}

export const skillFsTools = createSkillFsTools({
  // Read lazily, so modules that mock the store without these exports can still import the registry.
  getSnapshot: () => getTurnSkills(),
  recordUse: (u) => recordSkillUse(u),
  runner: {
    search: (req) => getDefaultGrepRunner().search(req),
  },
  project: { isOn: projectSearchOn, provider: createLiveProvider() },
});
