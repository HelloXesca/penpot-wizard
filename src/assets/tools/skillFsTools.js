/**
 * Skill file system tools: skill-glob, skill-read, skill-grep (SRS-8 FR-6.3 to FR-6.5, FR-7.2,
 * FR-7.3, FR-8.5). Shaped after Claude Code's Glob, Read and Grep.
 *
 * Access (FR-6.4): the calling agent is the last entry of experimental_context.delegationChain,
 * and it sees only its own visible skills in the turn snapshot. Everything else is "No such file".
 */
import { z } from 'zod';
import { ToolResponse } from '@/types/types';
import { createSkillVfs, isSkillLoad, ROOT } from '@/skills/vfs';
import { escapeSkillDelimiters } from '@/skills/text';
import { getDefaultGrepRunner } from '@/skills/grepRunner';
import { getTurnSkills, recordSkillUse } from '@/stores/streamingMessageStore';

export { SKILL_TOOL_IDS } from '@/skills/toolIds';
export const MAX_RESULT_CHARS = 24000;
export const NOT_AVAILABLE = 'Skills are not available in this call.';

const fail = (message, payload = {}) => ({ ...ToolResponse, success: false, message, payload });
const ok = (message, payload) => ({ ...ToolResponse, success: true, message, payload });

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

/**
 * @param {{ getSnapshot: () => any, recordUse: (u:object) => void, runner: {search: Function} }} deps
 */
export function createSkillFsTools({ getSnapshot, recordUse, runner }) {
  const cache = new WeakMap(); // snapshot → Map(agentId → vfs)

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
    id: 'skill-glob',
    name: 'SkillGlob',
    description: `List files in your skills by glob pattern, sorted by path, with sizes.
Paths look like /skills/<name>/SKILL.md. Supports *, **, ? and {a,b}. "/skills/*/SKILL.md" lists all your skills; "/skills/<name>/**" lists one skill's files. At most 200 results.`,
    inputSchema: z.object({
      pattern: z.string().min(1).max(200).describe('Glob pattern, for example "/skills/*/SKILL.md" or "icon-libraries/libraries/*.md".'),
    }),
    function: async ({ pattern }, options = {}) => {
      const ctx = vfsFor(options.experimental_context);
      if (!ctx) return fail(NOT_AVAILABLE);
      const r = ctx.vfs.glob({ pattern });
      if (!r.ok) return fail(r.error, { pattern });
      const result = ok(r.paths.length ? `${r.total} files match.` : 'No files match.', {
        pattern,
        paths: r.paths,
        ...(r.truncated ? { truncated: true, narrow: 'Use a narrower pattern.' } : {}),
      });
      return fitResult(result, 'paths', 'Use a narrower pattern.');
    },
    toStoredOutput: (output) => output,
  };

  const read = {
    id: 'skill-read',
    name: 'SkillRead',
    description: `Read a file from your skills, with line numbers. Read a skill's SKILL.md when the task matches its description; open other files only when SKILL.md points to them.
Returns at most 400 lines or 24,000 characters; when there is more, use offset = nextOffset.`,
    inputSchema: z.object({
      path: z.string().min(1).describe('File path, for example "/skills/penpot-naming/SKILL.md".'),
      offset: z.number().int().min(1).optional().describe('First line to read (default 1).'),
      limit: z.number().int().min(1).max(400).optional().describe('Most lines to read (default 400).'),
    }),
    function: async ({ path, offset, limit }, options = {}) => {
      const ctx = vfsFor(options.experimental_context);
      if (!ctx) return fail(NOT_AVAILABLE);
      const r = ctx.vfs.read({ path, offset, limit });
      if (!r.ok) return fail(r.error, { path });
      if (isSkillLoad(r)) recordUse({ agentId: ctx.agentId, skillId: r.skillId, by: 'read' });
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
    },
    // FR-7.3: stored outputs keep the line range, not the file text.
    toStoredOutput: (output) => {
      if (!output?.payload || !('content' in output.payload)) return output;
      const { content, ...rest } = output.payload;
      return { ...output, payload: rest };
    },
  };

  const grep = {
    id: 'skill-grep',
    name: 'SkillGrep',
    description: `Search the text of your skills with a JavaScript regular expression.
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
      const sel = ctx.vfs.grepFiles({ path: path ?? ROOT, glob: fileGlob });
      if (!sel.ok) return fail(sel.error, { pattern });
      const r = sel.files.length
        ? await runner.search({ files: sel.files, pattern, ignoreCase, outputMode, context, limit })
        : { ok: true, mode: 'regex', outputMode, results: [], truncated: false, total: 0 };
      if (!r.ok) return fail(r.error, { pattern });
      const results = r.results.map((x) =>
        'text' in x
          ? {
              ...x,
              text: escapeSkillDelimiters(x.text),
              ...(x.before ? { before: x.before.map(escapeSkillDelimiters) } : {}),
              ...(x.after ? { after: x.after.map(escapeSkillDelimiters) } : {}),
            }
          : x
      );
      const result = ok(results.length ? `${results.length} results.` : 'No matches.', {
        pattern,
        outputMode,
        mode: r.mode,
        ...(r.notice ? { notice: r.notice } : {}),
        ...(outputMode === 'count' ? { total: r.total } : {}),
        results,
        ...(r.truncated ? { truncated: true, narrow: 'Use a smaller limit, a path or a more specific pattern.' } : {}),
      });
      return fitResult(result, 'results', 'Use a smaller limit, a path, or skill-read with an offset.');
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
});
