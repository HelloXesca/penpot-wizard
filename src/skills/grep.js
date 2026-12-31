/**
 * Grep core for the skill file system (SRS-8 FR-6.3). Pure and synchronous: it runs inside the
 * grep Worker, and on the main thread only in literal mode (no regular expression, so no
 * catastrophic backtracking).
 */

export const MAX_GREP_PATTERN = 200;
export const MAX_GREP_RESULTS = 100;
export const MAX_GREP_LINE = 300;
export const MAX_CONTEXT = 5;

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** At most `max` characters of a line: its start, or the part around a match that ends further on. */
export function cutLine(line, max = MAX_GREP_LINE, match = null) {
  if (line.length <= max) return line;
  const late = match && match.index + match[0].length > max;
  const start = late ? Math.max(0, Math.min(match.index - Math.floor(max / 3), line.length - max)) : 0;
  return `${start ? '…' : ''}${line.slice(start, start + max)}${start + max < line.length ? '…' : ''}`;
}

/**
 * @param {object} req
 * @param {{path:string, text:string, group?:string}[]} req.files
 * @param {string} req.pattern
 * @param {boolean} [req.ignoreCase]
 * @param {boolean} [req.literal]     search for the exact text instead of a regex
 * @param {'files'|'content'|'count'} [req.outputMode]
 * @param {number} [req.context]
 * @param {number} [req.limit]
 * @returns {{ ok:true, mode:'regex'|'literal', outputMode:string, results:object[], truncated:boolean,
 *            totals?:Record<string, number> }
 *          (totals, when files have a group: per group, matching lines in content mode, else files
 *          with a match; counted past the cap, SRS-23 FR-1.6)
 *          | { ok:false, error:string }}
 */
export function grepFiles({ files, pattern, ignoreCase = false, literal = false, outputMode = 'files', context = 0, limit = MAX_GREP_RESULTS }) {
  if (typeof pattern !== 'string' || !pattern) return { ok: false, error: 'The pattern is empty' };
  if (pattern.length > MAX_GREP_PATTERN) return { ok: false, error: `The pattern may have at most ${MAX_GREP_PATTERN} characters` };
  let re;
  try {
    re = new RegExp(literal ? escapeRegExp(pattern) : pattern, ignoreCase ? 'i' : '');
  } catch (e) {
    return { ok: false, error: `Invalid regular expression: ${e.message}` };
  }
  const max = Math.max(1, Math.min(MAX_GREP_RESULTS, Math.floor(limit) || MAX_GREP_RESULTS));
  const ctx = Math.max(0, Math.min(MAX_CONTEXT, Math.floor(context) || 0));
  const results = [];
  let truncated = false;
  const totals = files.some((f) => f.group !== undefined) ? {} : null;

  for (const { path, text, group } of files) {
    const lines = text.split('\n');
    const hits = [];
    for (let i = 0; i < lines.length; i++) if (re.test(lines[i])) hits.push(i);
    if (!hits.length) continue;
    if (totals && group !== undefined) totals[group] = (totals[group] ?? 0) + (outputMode === 'content' ? hits.length : 1);

    if (outputMode === 'content') {
      // one result per matching line, with its context
      for (const i of hits) {
        if (results.length >= max) {
          truncated = true;
          break;
        }
        const entry = { path, line: i + 1, text: cutLine(lines[i], MAX_GREP_LINE, re.exec(lines[i])) };
        if (ctx) {
          entry.before = lines.slice(Math.max(0, i - ctx), i).map((l) => cutLine(l));
          entry.after = lines.slice(i + 1, i + 1 + ctx).map((l) => cutLine(l));
        }
        results.push(entry);
      }
    } else if (results.length >= max) {
      truncated = true;
    } else {
      results.push({ path, count: hits.length });
    }
    // With groups the search goes on past the cap, to count what each one has.
    if (truncated && !totals) break;
  }

  const out = { ok: true, mode: literal ? 'literal' : 'regex', outputMode, results, truncated };
  if (outputMode === 'count') {
    out.total = results.reduce((n, r) => n + r.count, 0);
  }
  if (totals) out.totals = totals;
  return out;
}
