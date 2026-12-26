// SRS-16 FR-9.2 to FR-9.9, FR-10.2, FR-12.2: what the judge's answers become for the agent. Pure:
// no store, no network, no Date, no random. The cascade (judgeCascade.js) reads the answers; this
// module decides which become judgements, gives them keys, folds the double tellings and writes
// the <beauty-judgements> block.
//
// The breaker outcome is the local string 'breaker' (judgeCascade exports the same value as
// BREAKER; a test asserts they are equal). judgeCascade is not imported: it pulls in the decision
// client and the picture code.
//
// SRS-20 FR-5: which items are given is decided by guardrailRouting (the (rule, level) switches of the channel);
// `toAgent` (judgeCombine.js) stays for the Lean model of SRS-16. Nothing here can take a maths finding away
// from the agent (FR-9.1): the maths block is built elsewhere and is not an input of this file.
import { QUESTION_SET } from '../assets/judgeQuestions';
import { fnv1a36 } from './judgeHash';
import { safeName } from './selectionContext';
import { cleanLine, findingShapeIds, eligibleSuggestions, allFindingsForCheck, jsonOf, plural } from './beautySuggestions';
import { highFirst } from './judgeImpact';
import { IMPACT_TEXT } from '../assets/findingTexts';
import { ruleName } from './beautyRulesInfo';
import { LEVEL_WORD, JUDGE_CHANNEL_ROUTE, lintLevel, routes, routeRequest, routedLevel, outcomeLevel } from './guardrailRouting';
import { formatCost } from './usageLedger';

export const JUDGEMENT_MAX = 8; // FR-9.4
export const JUDGEMENT_MAX_CHARS = 2000; // FR-9.4: the whole block, header and footer included
export const UNSURE_MAX = 3; // FR-9.4
export const JUDGE_LINE_MAX = 260; // one line; the maths message is cut with … to fit, the JSON never
export const JUDGE_KEY_RE = /^j[0-9a-z]{1,13}$/;
export const JUDGE_LEVEL = 'judge';
export const JUDGE_TEXT_MAX_CHARS = 4000; // SRS-24 FR-7.4: the block and the "Measured, by impact" section together
export const IMPACT_SECTION_MAX = 6;
export const LABELS = Object.freeze({ breaker: 'Breaker', confirmed: 'Confirmed', perceptual: 'Looks wrong', probablyIntended: 'Probably intended', unsureItem: 'Unsure' });
export const ORDER = Object.freeze(['breaker', 'confirmed', 'perceptual', 'probablyIntended', 'unsureItem']);
export const judgeRuleId = (question) => `J:${question}`;
export const isJudgeRule = (rule) => typeof rule === 'string' && rule.startsWith('J:');

const clean = (s) => cleanLine(safeName(s)); // FR-9.9: unit and screen names
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const p2 = (x) => Math.round(x * 100) / 100; // FR-6.5: shown rounded to 2 decimals; thresholds were applied before
const fmt = (x) => (isNum(x) ? p2(x).toFixed(2) : 'n/a');
const fmt1 = (x) => (isNum(x) ? x.toFixed(1) : 'n/a');
const lowerFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const stripStop = (s) => s.replace(/[.!?\s]+$/, '');
const num = (x) => (isNum(x) ? x : null);

// Wording tables (presentation, so not in QUESTION_SET: a label change must not change `version`).
export const BREAKER_TEXT = {
  overlap: { flags: 'content is hidden by overlapping elements', ask: 'is content hidden by overlapping elements?' },
  unreadable: { flags: 'important text is hard to read on its background', ask: 'is important text hard to read on its background?' },
  clash: { flags: 'colours clash', ask: 'do any colours clash?' },
  broken: { flags: 'the layout looks broken or unfinished', ask: 'does the layout look broken or unfinished?' },
};
// name / twin: the words before each number; fail: Looks wrong; ask: Unsure; family: FR-9.6
export const PAIR_TEXT = {
  structure: { name: 'structure', twin: 'too dense', fail: 'the structure is unclear', ask: 'is the structure clear and orderly?', family: ['B-10'] },
  engagement: { name: 'engagement', twin: 'generic or boring', fail: 'the design looks generic', ask: 'is the design visually engaging?', family: [] },
  colour: { name: 'colour', twin: 'mismatched colours', fail: 'the colours do not work together', ask: 'do the colours work together?', family: ['B-8'] },
  craft: { name: 'craft', twin: 'no clear concept', fail: 'the details look rough', ask: 'do the details look carefully made?', family: ['B-9'] },
  proximity: { name: 'related elements together', twin: 'a label nearer another group', fail: 'related elements do not sit together', ask: 'do related elements sit together?', family: ['B-6'] },
  similarity: { name: 'same role looks alike', twin: 'same role looks different', fail: 'elements with the same role look different', ask: 'do elements with the same role look alike?', family: ['B-9'] },
  figure_ground: { name: 'figure and ground', twin: 'unclear foreground', fail: 'the main elements do not stand out from the background', ask: 'do the main elements stand out from the background?', family: [] },
  pragnanz: { name: 'simple structure', twin: 'unrelated pieces', fail: 'the layout does not read as one structure', ask: 'does the layout read as one simple structure?', family: [] },
  focal_point: { name: 'focal point', twin: 'competing elements', fail: 'no clear focal point', ask: 'does one element stand out first?', family: [] },
};

// ---------------------------------------------------------------- fingerprint and keys (FR-9.5)

const FINGERPRINT_MAX_NODES = 4000;
const rnd = (x) => (isNum(x) ? String(Math.round(x)) : 'x');

function findNode(tree, id) {
  const stack = [tree];
  while (stack.length) {
    const n = stack.pop();
    if (!n || typeof n !== 'object') continue;
    if (n.id === id) return n;
    const kids = Array.isArray(n.children) ? n.children : [];
    for (let i = kids.length - 1; i >= 0; i -= 1) stack.push(kids[i]);
  }
  return null;
}

/**
 * The look of a unit: geometry, fills and text of its subtree in the lint tree. Positions are
 * relative to the unit, so moving the whole unit does not change it; names are not in it.
 * null when the node is not in the tree.
 */
export function unitFingerprint(tree, unitId) {
  if (!tree || typeof tree !== 'object' || typeof unitId !== 'string') return null;
  const root = findNode(tree, unitId);
  if (!root) return null;
  const ox = isNum(root.x) ? root.x : 0;
  const oy = isNum(root.y) ? root.y : 0;
  const parts = [];
  const walk = (n, depth) => {
    if (!n || typeof n !== 'object' || n.hidden || parts.length >= FINGERPRINT_MAX_NODES) return;
    parts.push([
      depth, n.type,
      rnd(isNum(n.x) ? n.x - ox : n.x), rnd(isNum(n.y) ? n.y - oy : n.y), rnd(n.width), rnd(n.height),
      isNum(n.opacity ?? 1) ? p2(n.opacity ?? 1) : 'x', n.rotation || 0,
      JSON.stringify(n.fills ?? []),
      n.type === 'text' ? [n.characters ?? '', n.charCount ?? 0, n.fontSize ?? '', n.fontWeight ?? ''].join('~') : '',
      n.clip ? 'clip' : '',
      n.cut ? `cut-${n.cut}` : '',
    ].join(':'));
    for (const c of Array.isArray(n.children) ? n.children : []) walk(c, depth + 1);
  };
  walk(root, 0);
  return `${fnv1a36(parts.join('|'))}.${parts.length}`;
}

/** 'j' + the findingKey hash. fingerprint: unitFingerprint(), or a run nonce 'r…' when there is no tree (R-7). */
export function judgementKey({ question, unitId, outcome, version, fingerprint }) {
  return `j${fnv1a36([question, unitId, outcome, version, fingerprint].join('|'))}`;
}

/** SRS-24 FR-6.5: an ignored Opinion finding is remembered by screen and question, since its key changes with every edit. */
export const opinionIgnoreKey = (screenId, question) => `J:${question}@${screenId}`;

/** The key of a run's own judgement about `row` (a breaker or a pair) of a screen. */
export const ownKey = (run, screenId, row, fingerprint) =>
  judgementKey({ question: row.id, unitId: screenId, outcome: row.outcome, version: run.version, fingerprint });

// ---------------------------------------------------------------- collect (FR-9.1, FR-9.2, FR-9.5, FR-9.6)

// an answer's probability of the reading shown: p for a yes reading, 1 - p for a no reading
const side = (p, yesReading) => (isNum(p) ? (yesReading ? p : 1 - p) : null);
const againOf = (values) => `, then ${values.map(fmt).join(' and ')} when asked again`;

function breakerItem(b, base) {
  const first = num(b.answer?.p);
  const more = b.confirm ? b.confirm.answers.map((a) => num(a?.p)) : [];
  const numbers = `${fmt(first)}${b.confirm ? againOf(more) : ''}`;
  const text = b.outcome === 'breaker' ? `${BREAKER_TEXT[b.id]?.flags ?? b.id} (${numbers})` : `${BREAKER_TEXT[b.id]?.ask ?? b.id} (${numbers})`;
  return { ...base, kind: 'breaker', question: b.id, text, data: { ids: base.ids, p: [first, ...more] } };
}

function pairItem(p, base) {
  const t = PAIR_TEXT[p.id];
  const score = p.type === 'score';
  const q = score ? num(p.answer?.score) : num(p.answer?.p);
  const tw = num(p.twinAnswer?.p);
  const show = (x) => (score ? (isNum(x) ? `${fmt1(x)} of 3` : 'n/a') : fmt(x));
  const reasked = p.confirm
    ? p.confirm.answers.map((a, i) => [score ? num(a?.score) : num(a?.p), num(p.confirm.twinAnswers?.[i]?.p)])
    : null;
  const again = reasked ? `, then ${reasked.map(([x]) => (score ? fmt1(x) : fmt(x))).join(' and ')} when asked again` : '';
  const numbers = `${t?.name ?? p.id} ${show(q)}, ${t?.twin ?? `${p.id} twin`} ${fmt(tw)}${again}`;
  const text = `${p.outcome === 'perceptual' ? (t?.fail ?? p.id) : (t?.ask ?? p.id)} (${numbers})`;
  return { ...base, kind: 'pair', question: p.id, text, data: { ids: base.ids, q, twin: tw, ...(reasked ? { again: reasked } : {}) } };
}

function mathsItem(x, f, run, age, folded = []) {
  const reading = x.outcome === 'confirmed' ? 'flags' : 'fine';
  const unit = run.units?.find((u) => u.unitId === x.unitId);
  const chk = unit?.checks?.find((c) => c.id === x.checkId);
  const row = QUESTION_SET.checks.find((c) => c.id === x.checkId);
  const first = chk?.answer ?? null;
  const last = chk?.confirm?.answers?.at(-1) ?? first;
  let word = null;
  let number = null;
  let judge = null;
  let again = '';
  if (row?.type === 'choice') {
    const validOf = (a) => (typeof a?.value === 'string' && a.value !== 'other' && Object.hasOwn(row.criteria, a.value) ? a.value : null);
    const valid = validOf(last) ?? validOf(first);
    word = valid ? valid.replace(/_/g, ' ') : null;
    number = num(first?.confidence); // the first reading, like the yes/no branch; the re-asked ones follow
    judge = { value: valid, confidence: number === null ? null : p2(number) };
    if (chk?.confirm) again = againOf(chk.confirm.answers.map((a) => num(a?.confidence)));
  } else if (row) {
    const yes = row.yes === reading;
    number = side(num(first?.p), yes);
    judge = number === null ? null : p2(number);
    if (chk?.confirm) again = againOf(chk.confirm.answers.map((a) => side(num(a?.p), yes)));
  }
  const note = row ? (reading === 'flags' ? row.notes.flags : (row.notes.fine ?? 'sees no problem')) : (reading === 'flags' ? 'sees a problem' : 'sees no problem');
  const message = stripStop(cleanLine(f.message));
  const text = `maths: ${lowerFirst(clean(ruleName(f)))}, ${message}; judge: ${word ?? note} (${fmt(number)}${again})`;
  const ids = findingShapeIds(f);
  const firstIds = f.fix?.shapeId && ids.includes(f.fix.shapeId) ? [f.fix.shapeId, ...ids.filter((i) => i !== f.fix.shapeId)] : ids;
  return {
    key: x.key, kind: 'finding', outcome: x.outcome, own: false, question: x.checkId ?? f.rule,
    rule: f.rule, level: routedLevel(f, x), unitId: f.owner?.id ?? null, path: (f.owner?.path ?? []).map(clean), ids: firstIds,
    age, text, message, data: { ids: firstIds, judge }, finding: f, folded,
    impact: x.impact ?? null, // SRS-24 FR-4.9
  };
}

/**
 * SRS-20 FR-4.3, FR-5.1, FR-5.3, FR-5.6, FR-5.9: what a run gives the agent. `channel` 'A' is the beauty-judge tool
 * (on request), 'B' the review round (end of turn); JUDGE_CHANNEL_ROUTE maps them to the routes.
 * @param {object} run  a RunResult (judgeCascade.runCascade)
 * @param {{ channel: 'A'|'B', v2: object,                  // the value of $guardrailsV2
 *           ignored?: object, dismissed?: object,          // $beautyFile maps
 *           context?: object|null,                         // the turn's suggestion context (null: fail closed in B, age unknown in A)
 *           givenThisMessage?: string[],                   // channel B: own keys already given in this message
 *           screen: { id: string, name: string },          // name: raw; cleaned here
 *           fingerprint: string }} o
 * @returns {{ items: object[], leftOut: { closed, notEligible, notSent, folded } }}
 */
export function collectJudgements(run, o) {
  const { channel, v2, ignored = {}, dismissed = {}, context = null, screen, fingerprint } = o;
  const route = JUDGE_CHANNEL_ROUTE[channel];
  const givenNow = new Set(o.givenThisMessage ?? []);
  const leftOut = { closed: 0, notEligible: 0, notSent: 0, folded: 0 };
  if (!run || run.status === 'aborted' || run.status === 'off') return { items: [], leftOut };
  const findings = Array.isArray(run.findings) ? run.findings : [];

  // 1. maths items: a note goes where the lint level goes, a confirmed hint as a Warning of its rule (FR-5.6)
  const noted = findings.filter((x) => x.finding && (x.outcome === 'confirmed' || x.outcome === 'probablyIntended'));
  const outcomeOf = new Map(noted.map((x) => [x.finding, x.outcome]));
  const levelOf = (f) => routedLevel(f, { outcome: outcomeOf.get(f) });
  const notedFindings = noted.map((x) => x.finding);
  const items = [];
  if (channel === 'B') {
    const E = new Set(eligibleSuggestions(notedFindings, { v2, column: 'end', levelOf, ignored, dismissed, context }).eligible.map((f) => f.key));
    for (const x of noted) {
      if (E.has(x.key)) items.push(mathsItem(x, x.finding, run, null));
      else if (dismissed[x.key] || ignored[x.key]) leftOut.closed += 1;
      else leftOut.notEligible += 1;
    }
  } else {
    const tagged = new Map(allFindingsForCheck(notedFindings, { v2, levelOf, ignored, dismissed, context }).findings.map((t) => [t.finding, t]));
    for (const x of noted) {
      const t = tagged.get(x.finding);
      if (!t) leftOut.notEligible += 1;
      else if (t.closed) leftOut.closed += 1;
      else items.push(mathsItem(x, x.finding, run, t.age));
    }
  }

  // 2. own items: the level comes from the outcome (FR-4.3), the switch of the channel decides (FR-5.1, FR-5.3, FR-5.9)
  const sname = clean(screen.name);
  const own = [];
  const consider = (row, make) => {
    const outcome = row.outcome;
    const level = outcomeLevel(outcome);
    if (!level) return;
    if (!routes(route, v2, judgeRuleId(row.id), level)) { leftOut.notSent += 1; return; }
    const key = ownKey(run, screen.id, row, fingerprint);
    // SRS-24 FR-6.5: what the user ignored in the list is not given either
    if (dismissed[key] || ignored[key] || ignored[opinionIgnoreKey(screen.id, row.id)]) { leftOut.closed += 1; return; }
    own.push(make({
      key, outcome, own: true, rule: judgeRuleId(row.id), level, unitId: screen.id,
      path: [sname], ids: [screen.id], age: null, finding: null, folded: [],
      ...(channel === 'B' && givenNow.has(key) ? { resent: true } : {}), // D-7: still open, given earlier in this message
    }));
  };
  for (const b of run.breakers ?? []) consider(b, (base) => breakerItem(b, base));
  for (const p of run.pairs ?? []) consider(p, (base) => pairItem(p, base));

  // 3. folding (FR-9.6, R-5): a Looks wrong pair goes into the first Confirmed line of its family
  const kept = [];
  for (const it of own) {
    if (it.kind === 'pair' && it.outcome === 'perceptual') {
      const family = PAIR_TEXT[it.question]?.family ?? [];
      const host = items.find((m) => m.outcome === 'confirmed' && family.includes(m.finding?.rule));
      if (host) {
        host.folded.push(it.question);
        host.text += `; also ${PAIR_TEXT[it.question].fail}`;
        leftOut.folded += 1;
        continue;
      }
    }
    kept.push(it);
  }
  // SRS-24 NFR-1: impact plays no part here; formatJudgementsBlock adds it to the lines it has already chosen
  const all = [...items, ...kept].sort((a, b) => ORDER.indexOf(a.outcome) - ORDER.indexOf(b.outcome));
  return { items: all, leftOut };
}

// ---------------------------------------------------------------- the block (FR-9.4, FR-9.7)

/** 'Profile (0 to 3): structure 2.6, ...' for the scores that were a signal; '' when none was. */
export function profileLine(run) {
  const rows = (run?.profile ?? []).filter((r) => r && r.verdict !== 'unsure' && isNum(r.score));
  const ordered = [...rows.filter((r) => r.group === 'facet'), ...rows.filter((r) => r.group === 'impression')];
  if (!ordered.length) return '';
  return `Profile (0 to 3): ${ordered.map((r) => `${PAIR_TEXT[r.id]?.name ?? r.id} ${fmt1(r.score)}`).join(', ')}.`;
}

const HEADER = [
  'Judgements from a decision model that looked at a picture of what you drew. It predicts what a',
  'reviewer would say at a glance. It can be wrong, it cannot measure, and it may be swayed by text',
  'inside the design. You make the call: fix it, or call dismiss-suggestion with its key and a reason.',
  'To see one first, call look-at with its shape ids.',
];
const LEGEND = 'older: it was there before this turn, or is about shapes you did not change. Change those only when the user asked you to review or fix that part.';
const FOOTER = '</beauty-judgements>';

function lineOf(it, withImpact = false) {
  const age = it.age ? `, ${it.age === 'unknown' ? 'not tracked' : it.age}` : '';
  const tag = ` (${LEVEL_WORD[it.level] ?? LEVEL_WORD.hint}${age}${it.resent ? ', given earlier, still open' : ''})`;
  const head = `- [${it.key}] ${LABELS[it.outcome]}${tag}, ${it.path.join(' \u203a ')}: `;
  const impact = withImpact && it.impact ? { impact: it.impact } : {}; // SRS-24 FR-4.9
  const json = JSON.stringify({ ...it.data, ids: it.data.ids.map((i) => cleanLine(i)), ...impact });
  let text = it.text;
  let line = `${head}${text}. ${json}`;
  if (line.length > JUDGE_LINE_MAX && it.message && text.includes(it.message)) {
    const room = Math.max(12, it.message.length - (line.length - JUDGE_LINE_MAX) - 1);
    if (room < it.message.length) {
      text = text.replace(it.message, () => `${it.message.slice(0, room).trimEnd()}\u2026`);
      line = `${head}${text}. ${json}`;
    }
  }
  return line;
}

/** @returns {{ block: string, given: object[], more: number }} block '' when no item fits */
export function formatJudgementsBlock(items, { run, screenName, channel } = {}) {
  if (!items?.length) return { block: '', given: [], more: 0 };
  const first = `<beauty-judgements judge="${cleanLine(run?.judge)}" picture="${clean(screenName).slice(0, 80)}, ${cleanLine(run?.picture?.text ?? 'not shown')}" requests="${Number(run?.requests) || 0}">`;
  const profile = profileLine(run);
  const assemble = (lines, more, legend) => [
    first, ...HEADER, ...(legend ? [LEGEND] : []), ...(profile ? [profile] : []),
    ...lines, ...(more > 0 ? [`and ${more} more not listed.`] : []), FOOTER,
  ].join('\n');
  const lines = [];
  const given = [];
  let unsure = 0;
  let legend = false;
  for (const it of items) {
    if (given.length >= JUDGEMENT_MAX) break;
    if (it.outcome === 'unsureItem' && unsure >= UNSURE_MAX) continue;
    const needs = channel === 'A' && !!it.age && it.age !== 'new';
    const line = lineOf(it);
    const notListed = items.filter((i) => i !== it && !given.includes(i));
    const tail = notListed.length + notListed.reduce((n, i) => n + i.folded.length, 0);
    if (assemble([...lines, line], tail, legend || needs).length > JUDGEMENT_MAX_CHARS) break;
    lines.push(line);
    given.push(it);
    legend = legend || needs;
    if (it.outcome === 'unsureItem') unsure += 1;
  }
  // a fold into a line that is not listed is lost: it counts in `more`
  const lost = items.filter((i) => !given.includes(i)).reduce((n, i) => n + i.folded.length, 0);
  if (!given.length) return { block: '', given: [], more: items.length + lost };
  const more = items.length - given.length + lost;
  const block = assemble(lines, more, legend);
  // SRS-24 FR-4.6, NFR-1: the lines chosen above, then with their impacts, High first among those of one outcome and
  // level. When that does not fit, the block stays as without impact.
  if (given.some((it) => it.impact)) {
    const order = highFirst(given, (it) => `${it.outcome}|${it.level}`, (it) => it.impact === 'high');
    const sorted = assemble(order.map((it) => lineOf(it, true)), more, legend);
    if (sorted.length <= JUDGEMENT_MAX_CHARS) return { block: sorted, given: order, more };
  }
  return { block, given, more };
}

// ---------------------------------------------------------------- measured, by impact (SRS-24 FR-4.9)

const IMPACT_ORDER = ['high', 'medium', 'low'];
const LINT_KEY_RE = /^k[0-9a-z]{1,13}$/;
const IMPACT_HEADER = 'Measured, by impact (how visible each is, not whether to fix it):';
const impactTail = (n) => `and ${n} more; call beauty-check`;

/**
 * The lint findings of a run whose impact is known and that the block does not list: at most 6 lines, High first,
 * within `room` characters. `listed`: the lint keys the block gave.
 * @returns {{ text: string, given: object[] }} text '' when no line fits
 */
export function impactSection(run, { v2, ignored = {}, dismissed = {}, listed = new Set(), room = JUDGE_TEXT_MAX_CHARS } = {}) {
  const rows = (run?.findings ?? []).filter((x) => x.impact && x.finding && LINT_KEY_RE.test(x.key ?? '')
    && routeRequest(v2, x.finding.rule, lintLevel(x.finding)) && !ignored[x.key] && !dismissed[x.key] && !listed.has(x.key))
    .map((x) => ({ f: x.finding, impact: x.impact }));
  const rank = (r) => [IMPACT_ORDER.indexOf(r.impact), lintLevel(r.f) === 'hint' ? 1 : 0, -(Number(r.f.excess) || 0)];
  rows.sort((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
  const lineFor = ({ f, impact }) => `- [${f.key}] ${cleanLine(ruleName(f))} (${LEVEL_WORD[lintLevel(f)]}), ${(f.owner?.path ?? []).map(clean).join(' \u203a ')}: Impact: ${IMPACT_TEXT[impact]}. ${jsonOf(f, false)}`;
  const assemble = (lines) => [IMPACT_HEADER, ...lines, ...(rows.length > lines.length ? [impactTail(rows.length - lines.length)] : [])].join('\n');
  const lines = [];
  const given = [];
  for (const r of rows.slice(0, IMPACT_SECTION_MAX)) {
    const line = lineFor(r);
    if (assemble([...lines, line]).length + 1 > room) break; // + the line break before the section
    lines.push(line);
    given.push(r.f);
  }
  return lines.length ? { text: assemble(lines), given } : { text: '', given: [] };
}

// ---------------------------------------------------------------- what the agent gets (FR-10, FR-12.2)

export const JUDGE_MESSAGES = {
  off: 'Opinion rules are off. The user can turn them on in Settings > Guardrails.',
  noneAsked: 'No Opinion rule is set for this run.',
  decisionsOff: 'Decisions is off in Settings > Models.',
  key: (provider) => `Opinion rules need a valid ${provider} key. The user can add it in Settings > Models.`, // 'OpenRouter' | 'OpenAI' | 'provider'
  rulesOff: (names) => `Not checked, turned off in Settings > Guardrails: ${names.join(', ')}.`,
  otherPage: (name) => `That shape is on page ${name}; only the current page can be judged.`,
  notFound: 'That shape is not on the current page.',
  notAScreen: 'That shape is not inside a board; only screens (top-level boards) can be judged.',
  limit: (n) => `Limit reached: ${n} judge runs per message.`,
  failed: (stage) => `The judge did not answer (${stage}). The measurements are unaffected; call beauty-check.`,
  stopped: 'The judge run was stopped.',
  nothing: 'The judge found nothing to add.',
};

/** The text the agent gets for a finished run (channel A). Pure. `rulesOff`: names of the Opinion rules that are off (FR-5.9). */
export function judgeResultText({ run, block = '', rulesOff = [], impact = '' }) {
  if (run?.status === 'off') {
    return run.offReason === 'decisions-off' ? JUDGE_MESSAGES.decisionsOff
      : run.offReason === 'key' ? JUDGE_MESSAGES.key(run.offProvider ?? 'provider')
      : run.offReason === 'none-asked' ? JUDGE_MESSAGES.noneAsked : JUDGE_MESSAGES.off;
  }
  if (run?.status === 'aborted') return JUDGE_MESSAGES.stopped;
  const failed = run?.status === 'failed';
  const profile = profileLine(run);
  const left = run?.leftOut ?? {};
  const notes = [];
  const units = left.units ?? 0;
  if (units) notes.push(`${units} more flagged ${units === 1 ? 'unit was' : 'units were'} not checked.`);
  const small = (left.tooSmall ?? 0) + (left.pictureFailed ?? 0);
  if (small) notes.push(`${small} too small to picture.`);
  if (run?.lint && !run.lint.ok) notes.push('The measurements could not be read, so none was checked.');
  if (rulesOff.length) notes.push(JUDGE_MESSAGES.rulesOff(rulesOff));
  const body = block || (failed ? '' : JUDGE_MESSAGES.nothing + (profile ? `\n${profile}` : ''));
  return [body, impact, ...notes, failed ? JUDGE_MESSAGES.failed(run.failure?.stage ?? 'error') : ''].filter(Boolean).join('\n');
}

/** FR-12.2: the one line of the tool's message. P5 replaces the cost part with SRS-14's estimate. */
export function summaryLine(run, count, cost) {
  const requests = run?.requests ?? 0;
  const who = run?.judge === 'jev' ? 'Jev' : 'Luna';
  // SRS-16 FR-12.2: with `cost` (judgeRunCost of the run's priced requests) the part is the run's one number
  const costPart = cost ? costText(cost)
    : requests === 0 ? '' : (run?.cost?.unknown ?? 0) === 0 ? `, $${(run?.cost?.reported ?? 0).toFixed(4)}` : ', cost unknown';
  return `Design judge (${who}): ${plural(requests, 'request')}${(run?.cached ?? 0) > 0 && !requests ? ' (from the cache)' : ''}, ${plural(count, 'judgement')}${costPart}`;
}

/** SRS-16 FR-12.2: ', $0.0008' | ', about $0.0008' | ', cost unknown' | '' (cost: judgeRunCost of a run; judgeLog re-exports this). */
export function costText(cost) {
  if (!cost || cost.source === 'none') return '';
  if (cost.source === 'unknown') return ', cost unknown';
  return `, ${formatCost(cost.usd, { estimated: cost.source === 'estimate', precise: true })}`;
}

/** The object recordGiven takes for an item. */
export function givenRecord(item) {
  if (!item.own) return item.finding;
  return {
    key: item.key, rule: item.rule, level: JUDGE_LEVEL, shapes: [{ id: item.unitId }],
    label: `${LABELS[item.outcome]}, ${item.path.join(' \u203a ')}: ${item.text}`.slice(0, 160),
    screen: item.path.join(' \u203a '), // an own item's path is its screen; the card of a dismissal shows it
  };
}
