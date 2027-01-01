// SRS-15 FR-5.6, FR-21: pure helpers for what the beauty check says to the agent. No store
// imports: the tools and the tests pass state in.
import { TYPE_WORDS } from '../assets/healthTexts';
import { HEALTH_NOT_SENT, isHealthRule, isReuseRule, ruleName } from './beautyRulesInfo';
import { safeName } from './selectionContext';
import { effectOf, IMPACT_TEXT } from '../assets/findingTexts';
import { highFirst } from './judgeImpact';
import { askLabel } from '../assets/reviewTexts';
import { LEVELS } from './guardrailRules';
import { LEVEL_WORD, lintLevel, routes, routeRequest, routeShow } from './guardrailRouting';

export const SUGGESTION_MAX = 15;
export const SUGGESTION_MAX_CHARS = 5000;
export const CHECK_MAX = 40;
export const CHECK_MAX_CHARS = 12000;
const REASON_MAX_CHARS = 120;
export const LINE_MAX_CHARS = 480;
const WHY = ' Why it matters: ';
const IMPACT = ' Impact: ';
// The limits from before SRS-24. A block with effects must not list fewer findings than these gave (SRS-24 FR-7.4).
const OLD_LINE_MAX_CHARS = 400;
const OLD_SUGGESTION_MAX_CHARS = 3000;
const OLD_CHECK_MAX_CHARS = 8000;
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
  const notAllMade = !ids.every((id) => created.has(id));
  // SRS-26 FR-6.6: the baseline says nothing about a library it was not compared with (not read, or still indexed)
  const compared = context.baseline?.compared;
  const unknown = !!compared && !!f.asset && isReuseRule(f.rule) && !compared.some((name) => safeName(name) === f.asset.libraryName);
  const inBaseline = context.baseline?.status === 'ok'
    ? (context.baseline.keys ?? []).includes(f.key) || (unknown && notAllMade)
    : notAllMade; // FR-21.2 fallback
  const isTouched = isUnitLevel(f) ? created.has(f.owner?.id) : ids.some((id) => touched.has(id));
  return { inBaseline, touched: isTouched };
}

export const REUSE_LINE_RULES = ['R-1', 'R-3', 'R-5'];

/**
 * SRS-26 FR-4.3: what a turn left that does not use the library: new findings on layers the agent touched, of the
 * rules with "Show me" on (R-3 only when it is strong, a Warning). Without the turn's context nothing is counted.
 * `shows` is a test option (routeShow).
 */
export function reuseLeft(findings, { v2, ignored = {}, dismissed = {}, context = null, shows = routeShow } = {}) {
  if (!context) return [];
  return findings.filter((f) => {
    const level = lintLevel(f);
    if (!REUSE_LINE_RULES.includes(f.rule) || (f.rule === 'R-3' && level !== 'warning')) return false;
    if (!shows(v2, f.rule, level) || ignored[f.key] || dismissed[f.key]) return false;
    const t = turnChecks(f, context);
    return !t.inBaseline && t.touched;
  });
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
export function jsonOf(f, withMeasured = true) {
  const ids = findingShapeIds(f);
  const first = f.fix?.shapeId && ids.includes(f.fix.shapeId) ? [f.fix.shapeId, ...ids.filter((i) => i !== f.fix.shapeId)] : ids;
  const body = { ids: first.map((i) => cleanLine(i)), ...(withMeasured ? cleanDeep(f.measured ?? {}) : {}) };
  return JSON.stringify(body);
}

/** SRS-25 FR-6.5: the asset of a health finding, by type, name, id and library. '' for the file's library itself. */
export function subjectPart(f) {
  const a = f.subject;
  const type = TYPE_WORDS[a?.assetType];
  if (!type) return '';
  const label = a.assetType !== 'token' && a.path ? `${a.path} / ${a.name}` : a.name;
  return ` ${type} "${cleanLine(label)}" (id ${safeId(a.id)}, ${cleanLine(a.libraryName)}).`;
}

const TOOL_OF_ASSET = { colour: 'replace-color', token: 'apply-tokens', component: 'place-component', typography: 'apply-typography' };

/** SRS-26 FR-5.6, FR-6.6: the asset of a Reuse finding, its ids and the tool that links it. '' without an asset. */
function assetPart(f) {
  const a = f.asset;
  const tool = TOOL_OF_ASSET[a?.type];
  return tool ? ` Asset: "${cleanLine(a.name)}" (id ${safeId(a.id)}, library id ${safeId(a.libraryId)}). Tool: ${tool}.` : '';
}

/**
 * One finding. SRS-24 FR-7.4: a line over its limit loses the effect, then the measured numbers, then the fix, then
 * the impact, and last the end of its message. The ids and the asset are never cut. `rich` false is the line from before SRS-24: a
 * lower limit, no effect, and a message cut as if the fix were still there.
 */
function lineOf(f, { tag = LEVEL_WORD[lintLevel(f)], keyed = true, brief = false, rich = true, withEffect = false, impact = null } = {}) {
  const limit = rich ? LINE_MAX_CHARS : OLD_LINE_MAX_CHARS;
  // SRS-25: a finding about an asset has library and folder for a path, and names the asset in place of shape ids
  const path = (f.subject ? [f.subject.libraryName, ...String(f.subject.path ?? '').split('/').filter(Boolean)] : f.owner?.path ?? [])
    .map(cleanLine).join(' \u203a ');
  const message = stop(cleanLine(f.message));
  const fix = !brief && f.fix?.text ? ` Fix: ${stop(cleanLine(f.fix.text))}` : '';
  const effect = withEffect && !brief ? effectOf(f) : '';
  const why = effect ? `${WHY}${effect}` : '';
  const imp = !brief && impact ? `${IMPACT}${IMPACT_TEXT[impact]}.` : '';
  const head = `- ${keyed ? `[${f.key}] ` : ''}${cleanLine(ruleName(f))} (${tag}), ${path}: `;
  const asset = assetPart(f);
  const full = f.subject ? subjectPart(f).trimStart() : `${asset} ${jsonOf(f, !brief)}`.trimStart();
  const ids = f.subject ? full : `${asset} ${jsonOf(f, false)}`.trimStart();
  const tries = [
    `${message}${why}${imp}${fix} ${full}`, `${message}${imp}${fix} ${full}`, `${message}${imp}${fix} ${ids}`,
    ...(rich || imp ? [`${message}${imp} ${ids}`] : []),
    rich ? `${message} ${ids}` : `${message}${fix} ${ids}`,
  ];
  const fits = tries.find((t) => head.length + t.length <= limit);
  if (fits) return head + fits;
  const over = head.length + `${message}${rich ? '' : fix} ${ids}`.length - limit;
  return `${head}${message.slice(0, Math.max(20, message.length - over - 1))}\u2026 ${ids}`;
}

// SRS-24 FR-7.3
const MEASURED = 'These are measured, so the numbers are exact. A difference can still be intended.';
const OPENING_GROWTH = MEASURED.length - 'They can be wrong.'.length;

/**
 * SRS-24 FR-7.4: as many lines as fit under `cap`, at most `max`. The lines have effects, unless the block would then
 * list fewer findings than before SRS-24 (the old lines under `oldCap`, with the shorter opening text). It is then
 * built from the old lines, and the new cap has room for at least as many of those.
 *
 * FR-4.6, FR-4.9, NFR-1: which findings are listed is chosen as without impact. They are then written with their
 * impacts, the High ones first within their group; when they do not all fit, the effects go, and when they still do
 * not fit, the block is written as without impact.
 *
 * `optsOf(item)` gives lineOf's options, `tailOf(n)` the last line when n are not listed.
 * @returns {{ lines: string[], order: object[] }} order: the listed items, as written
 */
function layLines(items, { fixed, max, cap, oldCap, tailOf, findingOf, optsOf, impactOf, groupOf }) {
  const lay = (list, { rich, room, withImpact = false, beyond = 0 }) => {
    const lines = [];
    const explained = new Set();
    let used = fixed;
    for (const item of list) {
      if (lines.length >= max) break;
      const f = findingOf(item);
      const impact = withImpact ? impactOf(f) : null;
      const line = lineOf(f, { ...optsOf(item), rich, withEffect: rich && !explained.has(f.rule), impact });
      const rest = list.length - lines.length - 1 + beyond;
      const tailLen = rest > 0 ? tailOf(rest).length + 1 : 0;
      if (used + line.length + 1 + tailLen > room) break;
      lines.push(line);
      if (line.includes(WHY)) explained.add(f.rule); // a line without room for it leaves the effect to the next one
      used += line.length + 1;
    }
    return lines;
  };
  let rich = true;
  let base = lay(items, { rich, room: cap });
  if (base.length < lay(items, { rich: false, room: oldCap + OPENING_GROWTH }).length) {
    rich = false;
    base = lay(items, { rich, room: cap });
  }
  const n = base.length;
  const listed = items.slice(0, n);
  const impactOfItem = (item) => (item.closed ? null : impactOf(findingOf(item)));
  if (!listed.some((item) => impactOfItem(item))) return { lines: base, order: listed };
  const order = highFirst(listed, groupOf, (item) => impactOfItem(item) === 'high');
  for (const full of rich ? [true, false] : [false]) {
    const lines = lay(order, { rich: full, room: cap, withImpact: true, beyond: items.length - n });
    if (lines.length === n && lines.some((l) => l.includes(IMPACT))) return { lines, order };
  }
  return { lines: base, order: listed };
}

const HEADER = [
  '<beauty-suggestions>',
  `Suggestions from the beauty linter about what changed in this turn. ${MEASURED}`,
  'For each: fix it, or call dismiss-suggestion with its key and a short reason.',
  'To see one first, call look-at with its shape ids and overlay "findings".',
];
const FOOTER = '</beauty-suggestions>';
const suggestionsTail = (n) => `and ${n} more; call beauty-check`;

/**
 * `resent` (D-7): a Set of keys given earlier in this message and still open; such a line says so.
 * `impactOf(finding)` (SRS-24 FR-7.2): the impact that is known, or null. `given` has the written order.
 * @returns {{ block: string, given: object[], more: number }}
 */
export function formatSuggestionsBlock(findings, { resent = null, impactOf = () => null } = {}) {
  const usable = findings.filter((f) => KEY_RE.test(f.key ?? ''));
  if (!usable.length) return { block: '', given: [], more: 0 };
  const { lines, order: given } = layLines(usable, {
    fixed: HEADER.join('\n').length + FOOTER.length + 2,
    max: SUGGESTION_MAX,
    cap: SUGGESTION_MAX_CHARS,
    oldCap: OLD_SUGGESTION_MAX_CHARS,
    tailOf: suggestionsTail,
    findingOf: (f) => f,
    optsOf: (f) => (resent?.has(f.key) ? { tag: `${LEVEL_WORD[lintLevel(f)]}, given earlier, still open` } : {}),
    impactOf,
    groupOf: lintLevel,
  });
  const more = usable.length - given.length;
  if (!given.length) return { block: '', given: [], more };
  const body = [...HEADER, ...lines, ...(more > 0 ? [suggestionsTail(more)] : []), FOOTER];
  return { block: body.join('\n'), given, more };
}

export const HEALTH_MAX = 15;
export const HEALTH_MAX_CHARS = 3000;
const HEALTH_HEADER = [
  '<design-system-findings>',
  'New since this turn began, about this file\'s library, not about the page. They are measured.',
  'For each: fix it with your tools, or call dismiss-suggestion with its key and a short reason.',
];
const HEALTH_FOOTER = '</design-system-findings>';

/** SRS-25 FR-6.5: the health findings for the review round. It refuses a rule that is never sent. */
export function formatHealthBlock(findings) {
  if (findings.some((f) => HEALTH_NOT_SENT.includes(f.rule))) throw new Error('This health rule is never sent to the agent');
  const lines = [];
  const given = [];
  const explained = new Set();
  let used = HEALTH_HEADER.join('\n').length + HEALTH_FOOTER.length + 2;
  for (const f of findings) {
    if (given.length >= HEALTH_MAX || !KEY_RE.test(f.key ?? '')) continue;
    const line = lineOf(f, { withEffect: !explained.has(f.rule) });
    if (used + line.length + 1 > HEALTH_MAX_CHARS) break;
    if (line.includes(WHY)) explained.add(f.rule);
    used += line.length + 1;
    lines.push(line);
    given.push(f);
  }
  return { block: given.length ? [...HEALTH_HEADER, ...lines, HEALTH_FOOTER].join('\n') : '', given };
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
const checkHeader = (scope, anyUnknown, partial) => [
  '<beauty-suggestions>',
  `Every finding of the beauty linter ${partial ? 'in the part that was read, ' : ''}${scope === 'shape' ? 'in the shape you named and below it' : 'on the current page'}, also from before this turn. ${MEASURED}`,
  'new: it appeared in this turn, on shapes you created or changed. older: it was there before, or is about shapes you did not change.',
  ...(anyUnknown ? ["not tracked: this turn's changes are unknown, so it may be yours or older."] : []),
  'Fix or dismiss the new ones. Change older ones only when the user asked you to review or fix that part; otherwise report them.',
  'To dismiss one: dismiss-suggestion with its key and a short reason. Lines without a key are already dismissed or ignored.',
  'To see one first, call look-at with its shape ids and overlay "findings".',
];

/** @returns {{ block: string, given: object[], listed: number, more: number }} given = listed open findings */
export function formatCheckBlock(tagged, { scope = 'page', partial = false, impactOf = () => null } = {}) {
  if (!tagged.length) return { block: '', given: [], listed: 0, more: 0 };
  const header = checkHeader(scope, tagged.some((t) => !t.closed && t.age === 'unknown'), partial);
  const { lines, order } = layLines(tagged, {
    fixed: header.join('\n').length + FOOTER.length + 2,
    max: CHECK_MAX,
    cap: CHECK_MAX_CHARS,
    oldCap: OLD_CHECK_MAX_CHARS,
    tailOf: checkTail,
    findingOf: (t) => t.finding,
    optsOf: (t) => ({ tag: tagOf(t), keyed: !t.closed, brief: !!t.closed }),
    impactOf,
    // a High older finding never passes a new one, and closed lines do not move
    groupOf: (t) => (t.closed ? 'closed' : `${lintLevel(t.finding)}|${t.age}`),
  });
  const given = order.filter((t) => !t.closed).map((t) => t.finding);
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

const levelOfCard = (f) => f.shownLevel ?? f.level; // SRS-24 FR-6.7: a confirmed hint is listed as a Warning

export const FIX_REQUEST_MAX = 20;

// SRS-25 FR-6.5: the agent has no safe way to move a main, so H-1 is never in a request
const askable = (f) => !f.unconfirmed && f.rule !== 'H-1';
const classOf = (f) => (isHealthRule(f.rule) ? 2 : Number(isReuseRule(f.rule)));

/** SRS-24 FR-6.5, D-16: the cards the fix request holds: Issues, then Warnings, never one that is not confirmed (FR-6.6). */
export function fixRequestCards(cards) {
  const open = cards.filter(askable);
  // SRS-26 FR-4.1, SRS-25 FR-6.5: inside a level the page rules come first, then Reuse, then the design system
  const at = (level) => open.filter((f) => levelOfCard(f) === level).sort((a, b) => classOf(a) - classOf(b));
  return [...at('issue'), ...at('warning')].slice(0, FIX_REQUEST_MAX);
}

/**
 * SRS-24 FR-10.10, FR-11.7: the button and its text, from one call, so the number on the button is the number of places
 * in the request. `label` is '' when there is nothing to ask.
 */
export function fixRequest(cards, place = 'page') {
  const total = cards.filter((f) => askable(f) && ['issue', 'warning'].includes(levelOfCard(f))).length;
  const list = fixRequestCards(cards);
  return { list, total, label: askLabel(total, list.length, FIX_REQUEST_MAX), text: buildFixRequest(cards, place) };
}

/** One finding as a line of a fix request. */
function requestLine(f) {
  const path = (f.owner?.path ?? []).join(' \u203a ');
  if (f.opinion) {
    // SRS-24 FR-6.5: with the cause (the message), the impact, the advice and the place
    const words = [f.message, ...(f.also ?? [])].map(stop).join(' ');
    const impact = f.impact ? ` Impact: ${f.impact.charAt(0).toUpperCase()}${f.impact.slice(1)}.` : '';
    const fix = f.fix?.text ? ` Try: ${stop(f.fix.text)}` : '';
    const at = f.place ? `Place: "${f.place.name}" (id ${safeId(f.place.id)})` : `Screen: "${f.owner.name}" (id ${safeId(f.owner.id)})`;
    return `- ${f.name} (opinion, can be wrong), ${path}: ${words}${impact}${fix} ${at}`;
  }
  const fix = f.fix?.text ? ` Fix: ${stop(f.fix.text)}` : '';
  if (f.subject) return `- ${ruleName(f)}: ${stop(cleanLine(f.message))}${fix}${subjectPart(f)}`;
  const impact = f.impact ? ` Impact: ${f.impact.charAt(0).toUpperCase()}${f.impact.slice(1)}.` : '';
  const shapes = [...(f.shapes ?? []), ...(f.container ? [f.container] : [])]
    .map((s) => `"${s.name}" (id ${safeId(s.id)})`)
    .join(', ');
  return `- ${ruleName(f)}, ${path}: ${stop(f.message)}${fix}${impact} Shapes: ${shapes}${assetPart(f) && `.${assetPart(f)}`}`;
}

/** One line per finding; the Reuse findings about one asset share a line, with all their layers. */
function requestLines(list) {
  const groups = new Map();
  for (const f of list) {
    const key = isReuseRule(f.rule) && f.asset ? `${f.rule}|${f.asset.libraryId}|${f.asset.id}|${f.fix?.text}|${levelOfCard(f)}` : f;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  return [...groups.values()].map((g) => requestLine(g.length === 1 ? g[0] : {
    ...g[0], shapes: g.flatMap((f) => [...(f.shapes ?? []), ...(f.container ? [f.container] : [])]), container: null, owner: { path: [`${g.length} places`] },
  })).join('\n');
}

/** SRS-26 FR-5.6: "Ask the agent" on findings of any level, so a Hint too. */
export function singleFixRequest(findings) {
  const list = [].concat(findings).slice(0, FIX_REQUEST_MAX);
  if (!list.length) return '';
  const about = !isHealthRule(list[0].rule) ? 'Page check finding' : `design system finding${list.length > 1 ? 's' : ''}`;
  return `Fix ${list.length > 1 && isHealthRule(list[0].rule) ? 'these' : 'this'} ${about}:\n${requestLines(list)}`;
}

/**
 * The text for the message box: fixRequestCards with their shape ids. Never hints (SRS-24 FR-6.5). `place` is where the
 * button is: 'page' (Page check) or 'review' (the AI review card).
 */
export function buildFixRequest(cards, place = 'page') {
  const list = fixRequestCards(cards);
  if (!list.length) return '';
  return `Fix these ${place === 'review' ? 'AI review' : 'Page check'} ${levelOfCard(list[0]) === 'issue' ? 'issues and warnings' : 'warnings'}:\n${requestLines(list)}`;
}
