// SRS-15 FR-5.6, FR-21: pure helpers for what the beauty check says to the agent. No store
// imports: the tools and the tests pass state in.
import { ruleName } from './beautyRulesInfo';
import { LEVELS } from './guardrailRules';
import { LEVEL_WORD, lintLevel, routes, routeRequest } from './guardrailRouting';

export const SUGGESTION_MAX = 15;
export const SUGGESTION_MAX_CHARS = 3000;
export const CHECK_MAX = 40;
export const CHECK_MAX_CHARS = 8000;
const REASON_MAX_CHARS = 120;
const LINE_MAX_CHARS = 400;
const KEY_RE = /^k[0-9a-z]{1,13}$/;

export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

const UNIT_LEVEL_RULES = new Set(['B-7', 'B-8', 'B-10', 'B-10T']);

/** FR-21.2: the shape ids a finding is about, with its container. */
export function findingShapeIds(f) {
  return [...new Set([...(f.shapes ?? []).map((s) => s.id), ...(f.container ? [f.container.id] : [])])];
}

/** A-8: findings about a whole unit, not a few shapes. */
export function isUnitLevel(f) {
  if (typeof f.unitLevel === 'boolean') return f.unitLevel;
  if (UNIT_LEVEL_RULES.has(f.rule)) return true;
  const ids = (f.shapes ?? []).map((s) => s.id);
  return ids.length === 1 && !f.container && ids[0] === f.owner?.id;
}

/** The finding is in the shape or below it: the owner's unit path holds it, or it is one of the finding's shapes. */
export function inSubtree(f, shapeId, units = []) {
  if (findingShapeIds(f).includes(shapeId)) return true;
  const owner = units.find((u) => u.id === f.owner?.id);
  return !!owner?.pathIds?.includes(shapeId);
}

/** FR-21.2: the two turn tests of a finding. `context` must not be null. */
export function turnChecks(f, context) {
  const ids = findingShapeIds(f);
  const created = new Set(context.createdIds ?? []);
  const touched = new Set([...(context.touchedIds ?? []), ...created]);
  const inBaseline = context.baseline?.status === 'ok'
    ? (context.baseline.keys ?? []).includes(f.key)
    : !ids.every((id) => created.has(id)); // FR-21.2 fallback
  const isTouched = isUnitLevel(f) ? created.has(f.owner?.id) : ids.some((id) => touched.has(id));
  return { inBaseline, touched: isTouched };
}

/**
 * FR-21.3, SRS-20 FR-5.1, FR-5.3: which findings may go to the agent. Each failed finding is counted in the first
 * field of `leftOut` whose test it fails. `column` is 'send' (channel A, while drawing) or 'end' (end of turn).
 * `levelOf(finding)` is the level the finding is routed at (lintLevel by default). `guards` is a test option that
 * switches one guard off (the mutants of specs/quint/srs15_guardrails.qnt).
 */
export function eligibleSuggestions(findings, { v2, column = 'send', levelOf = lintLevel, ignored = {}, dismissed = {}, context = null, guards = {} } = {}) {
  const g = { toggles: true, baseline: true, touched: true, dismissed: true, ...guards };
  const route = column === 'end' ? 'end' : 'draw';
  const leftOut = { notSent: 0, stale: 0, ignored: 0, dismissed: 0, baseline: 0, untouched: 0, untracked: 0 };
  const eligible = [];
  for (const f of findings) {
    if (g.toggles && !routes(route, v2, f.rule, levelOf(f))) { leftOut.notSent += 1; continue; }
    if (f.stale) { leftOut.stale += 1; continue; }
    if (g.dismissed && (dismissed[f.key] || ignored[f.key])) {
      leftOut[dismissed[f.key] ? 'dismissed' : 'ignored'] += 1;
      continue;
    }
    // Fail closed: without the turn's context nothing is suggested (the agent is never told to
    // change shapes it may not have touched).
    if (!context) { leftOut.untracked += 1; continue; }
    const t = turnChecks(f, context);
    if (g.baseline && t.inBaseline) { leftOut.baseline += 1; continue; }
    if (g.touched && !t.touched) { leftOut.untouched += 1; continue; }
    eligible.push(f);
  }
  return { eligible, leftOut };
}

/**
 * FR-21.11, SRS-20 FR-5.9: every finding for beauty-check, tagged and sorted. No baseline, touched or stale
 * filter: only a rule that is off (no live switch) leaves findings out. `guards` is a test option (toggles, dismissed).
 * @returns {{ findings: Array<{ finding, age: 'new'|'older'|'unknown', closed: null|{ by: 'agent'|'user', reason: string }, stale: boolean }>,
 *             leftOut: { off: number, badKey: number },
 *             counts: { open, issues, warnings, hints, new, older, notTracked, dismissed, ignored, stale } }}
 */
export function allFindingsForCheck(findings, { v2, levelOf = lintLevel, ignored = {}, dismissed = {}, context = null, guards = {} } = {}) {
  const g = { toggles: true, dismissed: true, ...guards };
  const leftOut = { off: 0, badKey: 0 };
  const out = [];
  findings.forEach((f, index) => {
    if (!KEY_RE.test(f.key ?? '')) { leftOut.badKey += 1; return; }
    if (g.toggles && !routeRequest(v2, f.rule, levelOf(f))) { leftOut.off += 1; return; }
    let closed = null;
    if (g.dismissed && dismissed[f.key]) closed = { by: 'agent', reason: dismissed[f.key].reason ?? '' };
    else if (g.dismissed && ignored[f.key]) closed = { by: 'user', reason: ignored[f.key].reason === 'hide' ? 'hidden for now' : 'not a problem' };
    let age = 'unknown';
    if (context) {
      const t = turnChecks(f, context);
      age = !t.inBaseline && t.touched ? 'new' : 'older';
    }
    const rank = closed ? 2 * LEVELS.length : 2 * LEVELS.indexOf(levelOf(f)) + (age === 'new' ? 0 : 1);
    out.push({ finding: f, age, closed, stale: !!f.stale, rank, index });
  });
  out.sort((a, b) => a.rank - b.rank || (Number(b.finding.excess) || 0) - (Number(a.finding.excess) || 0) || a.index - b.index);
  const open = out.filter((t) => !t.closed);
  const at = (l) => open.filter((t) => levelOf(t.finding) === l).length;
  const counts = {
    open: open.length,
    issues: at('issue'),
    warnings: at('warning'),
    hints: at('hint'),
    new: open.filter((t) => t.age === 'new').length,
    older: open.filter((t) => t.age === 'older').length,
    notTracked: open.filter((t) => t.age === 'unknown').length,
    dismissed: out.filter((t) => t.closed?.by === 'agent').length,
    ignored: out.filter((t) => t.closed?.by === 'user').length,
    stale: open.filter((t) => t.stale).length,
  };
  return { findings: out.map(({ rank, index, ...t }) => t), leftOut, counts };
}

// ---------------------------------------------------------------- the block (FR-21.6, FR-21.8)

/** FR-21.8: no line break, no control character, and no angle bracket that could close the block. */
export function cleanLine(s) {
  return String(s ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]/g, ' ')
    .replace(/</g, '\u2039')
    .replace(/>/g, '\u203a')
    .replace(/ {2,}/g, ' ')
    .trim();
}

function cleanDeep(v) {
  if (typeof v === 'string') return cleanLine(v);
  if (Array.isArray(v)) return v.map(cleanDeep);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [cleanLine(k), cleanDeep(x)]));
  return v;
}

const stop = (s) => (/[.!?]$/.test(s) ? s : `${s}.`);

/** A-1: "ids" comes first in the JSON, with the shape to fix first. */
function jsonOf(f, withMeasured = true) {
  const ids = findingShapeIds(f);
  const first = f.fix?.shapeId && ids.includes(f.fix.shapeId) ? [f.fix.shapeId, ...ids.filter((i) => i !== f.fix.shapeId)] : ids;
  const body = { ids: first.map((i) => cleanLine(i)), ...(withMeasured ? cleanDeep(f.measured ?? {}) : {}) };
  return JSON.stringify(body);
}

function lineOf(f, mode = 0, { tag = LEVEL_WORD[lintLevel(f)], keyed = true, brief = false } = {}) {
  const path = (f.owner?.path ?? []).map(cleanLine).join(' \u203a ');
  let message = stop(cleanLine(f.message));
  const fix = !brief && f.fix?.text ? ` Fix: ${stop(cleanLine(f.fix.text))}` : '';
  const head = `- ${keyed ? `[${f.key}] ` : ''}${cleanLine(ruleName(f))} (${tag}), ${path}: `;
  let line = `${head}${message}${fix} ${jsonOf(f, mode === 0 && !brief)}`;
  if (line.length > LINE_MAX_CHARS && mode === 0) return lineOf(f, 1, { tag, keyed, brief });
  if (line.length > LINE_MAX_CHARS) {
    const room = Math.max(20, message.length - (line.length - LINE_MAX_CHARS) - 1);
    message = `${message.slice(0, room)}\u2026`;
    line = `${head}${message} ${jsonOf(f, false)}`;
  }
  return line;
}

const HEADER = [
  '<beauty-suggestions>',
  'Suggestions from the beauty linter about what changed in this turn. They can be wrong.',
  'For each: fix it, or call dismiss-suggestion with its key and a short reason.',
  'To see one first, call look-at with its shape ids and overlay "findings".',
];
const FOOTER = '</beauty-suggestions>';

/**
 * `resent` (D-7): a Set of keys given earlier in this message and still open; such a line says so.
 * @returns {{ block: string, given: object[], more: number }}
 */
export function formatSuggestionsBlock(findings, { resent = null } = {}) {
  const usable = findings.filter((f) => KEY_RE.test(f.key ?? ''));
  if (!usable.length) return { block: '', given: [], more: 0 };
  const lines = [];
  const given = [];
  const fixed = HEADER.join('\n').length + FOOTER.length + 2;
  let used = fixed;
  for (const f of usable) {
    if (given.length >= SUGGESTION_MAX) break;
    const line = lineOf(f, 0, resent?.has(f.key) ? { tag: `${LEVEL_WORD[lintLevel(f)]}, given earlier, still open` } : {});
    const rest = usable.length - given.length - 1;
    const tailLen = rest > 0 ? `and ${rest} more; call beauty-check`.length + 1 : 0;
    if (used + line.length + 1 + tailLen > SUGGESTION_MAX_CHARS) break;
    lines.push(line);
    given.push(f);
    used += line.length + 1;
  }
  const more = usable.length - given.length;
  if (!given.length) return { block: '', given: [], more };
  const body = [...HEADER, ...lines, ...(more > 0 ? [`and ${more} more; call beauty-check`] : []), FOOTER];
  return { block: body.join('\n'), given, more };
}

function tagOf(t) {
  const level = LEVEL_WORD[lintLevel(t.finding)];
  if (t.closed) {
    const why = cleanLine(t.closed.reason).slice(0, REASON_MAX_CHARS);
    return t.closed.by === 'agent'
      ? `${level}, dismissed by agent${why ? `: "${why}"` : ''}`
      : `${level}, ignored by user: ${why}`;
  }
  return `${level}, ${t.age === 'unknown' ? 'not tracked' : t.age}${t.stale ? ', may be out of date' : ''}`;
}
const checkTail = (n) => `and ${n} more not listed; call beauty-check with the shapeId of one board or section to see them`;
const checkHeader = (scope, anyUnknown) => [
  '<beauty-suggestions>',
  `Every finding of the beauty linter ${scope === 'shape' ? 'in the shape you named and below it' : 'on the current page'}, also from before this turn. They can be wrong.`,
  'new: it appeared in this turn, on shapes you created or changed. older: it was there before, or is about shapes you did not change.',
  ...(anyUnknown ? ["not tracked: this turn's changes are unknown, so it may be yours or older."] : []),
  'Fix or dismiss the new ones. Change older ones only when the user asked you to review or fix that part; otherwise report them.',
  'To dismiss one: dismiss-suggestion with its key and a short reason. Lines without a key are already dismissed or ignored.',
  'To see one first, call look-at with its shape ids and overlay "findings".',
];

/** @returns {{ block: string, given: object[], listed: number, more: number }} given = listed open findings */
export function formatCheckBlock(tagged, { scope = 'page' } = {}) {
  if (!tagged.length) return { block: '', given: [], listed: 0, more: 0 };
  const header = checkHeader(scope, tagged.some((t) => !t.closed && t.age === 'unknown'));
  const lines = [];
  const given = [];
  let used = header.join('\n').length + FOOTER.length + 2;
  for (const t of tagged) {
    if (lines.length >= CHECK_MAX) break;
    const line = lineOf(t.finding, 0, { tag: tagOf(t), keyed: !t.closed, brief: !!t.closed });
    const rest = tagged.length - lines.length - 1;
    const tailLen = rest > 0 ? checkTail(rest).length + 1 : 0;
    if (used + line.length + 1 + tailLen > CHECK_MAX_CHARS) break;
    lines.push(line);
    if (!t.closed) given.push(t.finding);
    used += line.length + 1;
  }
  const more = tagged.length - lines.length;
  if (!lines.length) return { block: '', given: [], listed: 0, more };
  return { block: [...header, ...lines, ...(more > 0 ? [checkTail(more)] : []), FOOTER].join('\n'), given, listed: lines.length, more };
}

/** FR-21.1: one sentence that counts what check-layout did not list, by kind. Parts sum to the total. */
export function leftOutNote(leftOut = {}) {
  const n = (k) => leftOut[k] ?? 0;
  const parts = [];
  const older = n('baseline') + n('untouched');
  const closed = n('dismissed') + n('ignored');
  if (older) parts.push(`${older} from before this turn or about shapes you did not change`);
  if (n('notSent')) parts.push(`${n('notSent')} set not to be sent`);
  if (closed) parts.push(`${closed} already dismissed or ignored`);
  if (n('stale')) parts.push(`${n('stale')} that may be out of date`);
  if (n('untracked')) parts.push(`${n('untracked')} not tracked (this turn's changes are unknown)`);
  const total = older + n('notSent') + closed + n('stale') + n('untracked');
  if (!total) return '';
  return `${total} other ${total === 1 ? 'finding is' : 'findings are'} not listed here: ${parts.join(', ')}. Call beauty-check to see every finding.`;
}

// ---------------------------------------------------------------- FR-5.6 "Ask the agent to fix these"

const safeId = (s) => String(s ?? '').replace(/[^A-Za-z0-9_-]/g, '');

/** The text for the message box: the warnings with their shape ids. Never hints. */
export function buildFixRequest(warnings) {
  const list = warnings.filter((f) => f.level === 'warning').slice(0, 20);
  if (!list.length) return '';
  const lines = list.map((f) => {
    const path = (f.owner?.path ?? []).join(' \u203a ');
    const fix = f.fix?.text ? ` Fix: ${stop(f.fix.text)}` : '';
    const shapes = [...(f.shapes ?? []), ...(f.container ? [f.container] : [])]
      .map((s) => `"${s.name}" (id ${safeId(s.id)})`)
      .join(', ');
    return `- ${ruleName(f)}, ${path}: ${stop(f.message)}${fix} Shapes: ${shapes}`;
  });
  return `Fix these beauty check warnings:\n${lines.join('\n')}`;
}
