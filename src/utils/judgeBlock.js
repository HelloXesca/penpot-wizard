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
import { QUESTION_SET, questionVersion } from '../assets/judgeQuestions';
import { fnv1a36 } from './judgeHash';
import { safeName } from './selectionContext';
import { cleanLine, findingShapeIds, eligibleSuggestions, allFindingsForCheck, jsonOf, plural } from './beautySuggestions';
import { highFirst } from './judgeImpact';
import { IMPACT_TEXT, findingText, causeText, generalAdvice } from '../assets/findingTexts';
import { INFO_MAX } from './judgeInventory';
import { ruleName } from './beautyRulesInfo';
import { LEVEL_WORD, JUDGE_CHANNEL_ROUTE, lintLevel, routes, routeRequest, routedLevel, outcomeLevel } from './guardrailRouting';
import { formatCost } from './usageLedger';

export const JUDGEMENT_MAX = 8; // FR-9.4
// FR-9.4: the whole block, header and footer included; the information lines of SRS-24 FR-7.4 have 600 more
export const JUDGEMENT_MAX_CHARS = 2000;
export const UNSURE_MAX = 3; // FR-9.4
export const JUDGE_LINE_MAX = 260; // one line; the maths message is cut with … to fit, the JSON never
export const JUDGE_DETAIL_LINE_MAX = 420; // SRS-24 FR-7.4: a line with its cause, place, impact and advice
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
  broken: { flags: 'the layout looks broken', ask: 'does the layout look broken?' },
};
// SRS-24 FR-9.8: the question of an Unsure line about a finding question (`main_action`: by the option both chose)
export const FINDING_ASK = {
  placeholder: 'is placeholder content left in the design?',
  cut_off: 'is a text or picture cut off by its box?',
  uneven: 'does one part look less finished than the rest?',
  stray: 'is something left behind by accident?',
  stretched: 'is a picture stretched or squashed?',
  main_action: { several_compete: 'do several actions look equally important?', hard_to_find: 'is the main action hard to find?' },
};
// SRS-24 FR-9.7: [dropped, host]: one fault that two questions see is told once, by the host. These cases need no
// follow-up; judgeFollowUp leaves their dropped problem out of J-5.
export const MERGES = [
  ['main_action', 'focal_point'], ['cut_off', 'overlap'], ['stray', 'overlap'], ['colour', 'clash'], ['craft', 'uneven'],
];
// the cases that need a place or a cause: [dropped, host, holds(droppedDetail, hostDetail)]
const samePlace = (a, b) => !!a?.place?.id && a.place.id === b?.place?.id;
export const DETAIL_MERGES = [
  ['stray', 'uneven', samePlace], ['placeholder', 'uneven', samePlace], ['pragnanz', 'stray', (a) => a?.cause === 'stray_parts'],
];

/**
 * SRS-24 FR-9.7: a problem goes into its host when both are in `items` (the ones that are given in this channel or
 * shown in the list, so a host that is off or closed merges nothing). An unsure judgement is no problem. `detailOf`:
 * what J-5 found about an item. A host that is itself merged hands on to its own host.
 * @returns {{ kept: object[], merged: { dropped: object, host: object }[] }}
 */
export function mergeProblems(items, questionOf, isProblem, detailOf = (i) => i.detail) {
  const problems = new Map(items.filter(isProblem).map((i) => [questionOf(i), i]));
  const into = new Map();
  for (const [from, to, holds] of [...MERGES, ...DETAIL_MERGES]) {
    const dropped = problems.get(from);
    const host = problems.get(to);
    if (dropped && host && !into.has(dropped) && (!holds || holds(detailOf(dropped), detailOf(host)))) into.set(dropped, host);
  }
  const merged = [...into].map(([dropped, first]) => {
    let host = first;
    while (into.has(host)) host = into.get(host);
    return { dropped, host };
  });
  return { kept: items.filter((i) => !into.has(i)), merged };
}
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

export function findNode(tree, id) {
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

/**
 * The key of a run's own judgement about `row` (a breaker, a pair or a finding question) of a screen. It holds the
 * version of that question only (SRS-24 FR-9.10), so a new wording brings back only what was closed for it.
 */
export const ownKey = (run, screenId, row, fingerprint) =>
  judgementKey({ question: row.id, unitId: screenId, outcome: row.outcome, version: questionVersion(row.id), fingerprint });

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

// SRS-24 FR-9: a finding question. `main_action` carries its option and no numbers: two confidences say little.
function findingItem(q, base) {
  const sure = q.outcome === 'perceptual';
  const words = sure ? lowerFirst(findingText(q.id, q.option)?.what ?? q.id) : (FINDING_ASK[q.id] ?? q.id);
  if (q.type === 'choice') {
    const text = sure ? words : `${FINDING_ASK.main_action[q.option] ?? q.id} (two readings agree, neither is sure)`;
    return { ...base, kind: 'look', question: q.id, text, data: { ids: base.ids, choice: q.option } };
  }
  const first = num(q.answer?.p);
  const more = q.confirm ? q.confirm.answers.map((a) => num(a?.p)) : [];
  const numbers = `${fmt(first)}${q.confirm ? againOf(more) : ''}`;
  return { ...base, kind: 'look', question: q.id, text: `${words} (${numbers})`, data: { ids: base.ids, p: [first, ...more] } };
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
      ...(row.detail ? { detail: row.detail } : {}), ...(row.option ? { option: row.option } : {}),
      path: [sname], ids: [screen.id], age: null, finding: null, folded: [],
      ...(channel === 'B' && givenNow.has(key) ? { resent: true } : {}), // D-7: still open, given earlier in this message
    }));
  };
  for (const b of run.breakers ?? []) consider(b, (base) => breakerItem(b, base));
  for (const p of run.pairs ?? []) consider(p, (base) => pairItem(p, base));
  for (const q of run.findingQuestions ?? []) consider(q, (base) => findingItem(q, base));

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
  // FR-9.7: cut-off content and an open lint finding Q-6 (text that does not fit) may be the same fault; both are given
  const cutOff = kept.find((i) => i.question === 'cut_off' && i.outcome === 'perceptual');
  const q6 = findings.filter((x) => x.finding?.rule === 'Q-6' && !x.finding.stale && !dismissed[x.key] && !ignored[x.key])
    .sort((a, b) => (a.finding.level === 'warning' ? 0 : 1) - (b.finding.level === 'warning' ? 0 : 1))[0];
  if (cutOff && q6) cutOff.text += `; possibly the same fault as [${q6.key}]`;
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

/**
 * SRS-24 FR-7.1: the line of a judgement with what the follow-up found: the place in its path and first in its ids,
 * then cause, impact and advice. 'general' adds to 'full' the general advice of a problem whose cause is unclear (also
 * with no detail) and gives way first; 'noAdvice' and 'short' give way for a full block or a long line; null: nothing to add.
 */
function detailLine(it, mode) {
  if (!it.own) return null;
  const d = it.detail ?? {};
  const cause = causeText(it.question, d.cause);
  const general = mode === 'general' && !cause && isProblem(it) ? generalAdvice(it.question) : null;
  const advice = cause?.fix ?? (it.kind === 'look' ? findingText(it.question, it.option)?.fix : null) ?? general;
  const place = d.place?.id ? cleanLine(d.place.id) : null;
  const impact = IMPACT_TEXT[d.impact];
  if (!cause && !place && !impact && !general) return null;
  const extra = [
    cause ? ` Cause: ${lowerFirst(cause.what)}.` : '',
    impact ? ` Impact: ${mode === 'short' ? impact.split(',')[0] : impact}.` : '',
    advice && (mode === 'general' || mode === 'full') && it.outcome !== 'unsureItem' ? ` Try: ${advice}.` : '',
  ].join('');
  const path = [...it.path, ...(place ? (d.place.path ?? []).map(clean).filter(Boolean) : [])];
  const tag = ` (${LEVEL_WORD[it.level] ?? LEVEL_WORD.hint}${it.resent ? ', given earlier, still open' : ''})`;
  const ids = it.data.ids.map((i) => cleanLine(i));
  const json = JSON.stringify({ ...it.data, ids: place ? [place, ...ids.filter((i) => i !== place)] : ids, ...(place ? { place } : {}) });
  return `- [${it.key}] ${LABELS[it.outcome]}${tag}, ${path.join(' \u203a ')}: ${it.text}.${extra} ${json}`;
}

const MODES = ['general', 'full', 'noAdvice', 'short'];

/** The longest form of a detailed line, from `mode` down, that fits a line; null: the line of before. */
function fittingLine(it, mode) {
  for (const m of MODES.slice(MODES.indexOf(mode))) {
    const line = detailLine(it, m);
    if (line === null) return null;
    if (line.length <= JUDGE_DETAIL_LINE_MAX) return line;
  }
  return null;
}

/** The information lines of a run (SRS-24 FR-7.4) that fit in `room` characters; the last ones are cut first. */
function infoOf(run, room = INFO_MAX) {
  const lines = (run?.firstLook?.lines ?? []).map((l) => cleanLine(l));
  while (lines.length && lines.join('\n').length > Math.min(room, INFO_MAX)) lines.pop();
  return lines;
}

// SRS-24: what a finding question adds; every other item is one that was given before SRS-24 too
const isLook = (it) => it.kind === 'look';
const isProblem = (it) => it.own && (it.outcome === 'breaker' || it.outcome === 'perceptual');
// SRS-24 D-22: the Hint of `main_action`; a run has at most one
const isMainActionHint = (it) => isLook(it) && it.question === 'main_action' && it.outcome === 'unsureItem';

/** SRS-24 D-22: `cand` is `before` with `hint` for the lines of `out`: the opening and every other line are equal. */
function sameBut(cand, before, out, hint) {
  const stay = before.rows.filter((i) => !out.has(i));
  return cand.top === before.top && cand.rows.length === stay.length + 1 && cand.rows.includes(hint)
    && stay.every((i) => cand.lineBy.get(i) === before.lineBy.get(i));
}

/**
 * The one layout of a run's text: the block, and on request the "Measured, by impact" section after it.
 *
 * The items of before SRS-24 are laid out alone, as then (8 lines, 2,000 characters, their impacts, their own "more"),
 * and the section gets the room they leave of the 4,000 characters of FR-7.4. That is frozen (NFR-1). What SRS-24 adds
 * goes into the room that is then left, and gives way in this order: the information lines first, then the finding
 * questions from the last, then the added words of `main_action`, then the longer "more" line. A merge (FR-9.7) only
 * makes the text shorter; when its host gives way, the item keeps its frozen line.
 *
 * `section(listed, room)` -> { text, given }: asked once, with the lint keys of the older lines. `olderMore`: the
 * count of the frozen layout. `absorbed`: the items a host tells.
 * `general`: a test turns the general advice off to compare; the product never passes it.
 * `hintFirst` (D-22): a test turns it off to compare; the product never passes it.
 *
 * @returns {{ block: string, given: object[], more: number, olderMore?: number, info?: string[], absorbed?: object[],
 *   section?: object }} block '' when no item fits
 */
export function formatJudgementsBlock(items, { run, screenName, channel, section = null, general = true, hintFirst = true } = {}) {
  if (!items?.length) {
    return { block: '', given: [], more: 0, ...(section ? { section: section(new Set(), JUDGE_TEXT_MAX_CHARS) } : {}) };
  }
  const header = (requests) => `<beauty-judgements judge="${cleanLine(run?.judge)}" picture="${clean(screenName).slice(0, 80)}, ${cleanLine(run?.picture?.text ?? 'not shown')}" requests="${requests}">`;
  // SRS-24 NFR-1: the lines are chosen with the count of before J-5, so its requests cannot push a line out
  const requests = Number(run?.requests) || 0;
  const first = header(requests - (Number(run?.followSent) || 0));
  const profile = profileLine(run);
  const assemble = (lines, more, legend, about = []) => [
    first, ...HEADER, ...about, ...(legend ? [LEGEND] : []), ...(profile ? [profile] : []),
    ...lines, ...(more > 0 ? [`and ${more} more not listed.`] : []), FOOTER,
  ].join('\n');
  const foldsOf = (rows) => rows.reduce((n, i) => n + i.folded.length, 0);

  // ---- the frozen layout: the older items alone
  const older = items.filter((i) => !isLook(i));
  let order = [];
  let unsure = 0;
  let legend = false;
  const chosen = [];
  for (const it of older) {
    if (order.length >= JUDGEMENT_MAX) break;
    if (it.outcome === 'unsureItem' && unsure >= UNSURE_MAX) continue;
    const needs = channel === 'A' && !!it.age && it.age !== 'new';
    const line = lineOf(it);
    const notListed = older.filter((i) => i !== it && !order.includes(i));
    const tail = notListed.length + foldsOf(notListed);
    if (assemble([...chosen, line], tail, legend || needs).length > JUDGEMENT_MAX_CHARS) break;
    chosen.push(line);
    order.push(it);
    legend = legend || needs;
    if (it.outcome === 'unsureItem') unsure += 1;
  }
  // a fold into a line that is not listed is lost: it counts in `more`
  const notListed = older.filter((i) => !order.includes(i));
  const olderMore = notListed.length + foldsOf(notListed);
  // SRS-24 FR-4.6, NFR-1: the lines chosen above, then with their impacts, High first among those of one outcome and
  // level. When that does not fit, the lines stay as without impact.
  let withImpact = false;
  if (order.some((it) => it.impact)) {
    const sorted = highFirst(order, (it) => `${it.outcome}|${it.level}`, (it) => it.impact === 'high');
    if (assemble(sorted.map((i) => lineOf(i, true)), olderMore, legend).length <= JUDGEMENT_MAX_CHARS) {
      order = sorted;
      withImpact = true;
    }
  }
  const base = order.length ? assemble(order.map((i) => lineOf(i, withImpact)), olderMore, legend).length : 0;
  const after = section ? section(new Set(order.filter((i) => !i.own).map((i) => i.key)), JUDGE_TEXT_MAX_CHARS - base) : null;
  const limit = JUDGE_TEXT_MAX_CHARS - (after?.text ? after.text.length + 1 : 0);

  // ---- what SRS-24 adds, in the room that is left
  const hostIn = (rows, question) => rows.find((i) => isProblem(i) && i.question === question);
  const looks = items.filter(isLook);
  const told = []; // finding questions that an older line tells
  const words = new Map();
  for (const [from, to] of MERGES) {
    const dropped = looks.find((i) => isProblem(i) && i.question === from);
    const host = dropped && hostIn(order, to);
    if (!host) continue;
    told.push(dropped);
    if (from === 'main_action') words.set(host, `; also ${dropped.text}`);
  }
  const view = (shown, added, kept = order) => { // `kept`: the older lines that stay
    // FR-9.7: a question goes into its host when the host has a line (`craft` into `uneven`, `colour` into `clash`)
    const { merged } = mergeProblems([...kept, ...told, ...shown], (i) => i.question, isProblem);
    const isGone = new Set(merged.map((m) => m.dropped));
    const gone = [...kept, ...shown].filter((i) => isGone.has(i));
    // one part, two faults: the line of `uneven` also tells what the other sees
    const also = new Map(added);
    for (const { dropped, host } of merged) {
      if (host.question !== 'uneven' || dropped.kind !== 'look') continue;
      also.set(host, `${also.get(host) ?? ''}; also ${lowerFirst(findingText(dropped.question)?.what ?? dropped.question)}`);
    }
    const rows = [...kept, ...shown].filter((i) => !isGone.has(i)).sort((a, b) => ORDER.indexOf(a.outcome) - ORDER.indexOf(b.outcome));
    const worded = (i) => (also.has(i) ? { ...i, text: `${i.text}${also.get(i)}` } : i);
    const lines = rows.map((i) => lineOf(worded(i), withImpact));
    const left = looks.filter((i) => !told.includes(i) && !shown.includes(i));
    const full = olderMore + (order.length - kept.length) + left.length;
    const fits = assemble(lines, full, legend).length <= limit;
    const more = fits ? full : olderMore;
    return { rows, worded, lines, more, fits, absorbed: [...told, ...gone], length: assemble(lines, more, legend).length };
  };
  const added = view([], words).fits ? words : new Map();
  const shown = [];
  for (const it of looks) {
    if (told.includes(it)) continue;
    if (it.outcome === 'unsureItem' && unsure >= UNSURE_MAX) continue;
    if (!view([...shown, it], added).fits) break;
    shown.push(it);
    if (it.outcome === 'unsureItem') unsure += 1;
  }
  // the text of one choice of lines; `hint`: the Unsure line that goes first among the Unsure ones
  const finish = (last, hint) => {
    const out = { more: last.more, olderMore, ...(after ? { section: after } : {}) };
    if (!last.rows.length) return { result: { block: '', given: [], ...out }, rows: [], top: '', lineBy: new Map() };
    // the information lines have their own room, after the opening text
    const info = infoOf(run, limit - last.length - 1);

    // SRS-24 FR-4.6: a High impact goes first among the judgements of one outcome and level
    const rows = [...highFirst(last.rows, (i) => `${i.outcome}|${i.level}`, (i) => i.own && i.detail?.impact === 'high')];
    if (rows.includes(hint)) {
      rows.splice(rows.indexOf(hint), 1);
      const at = rows.findIndex((i) => i.outcome === 'unsureItem');
      rows.splice(at < 0 ? rows.length : at, 0, hint);
    }
    const plain = rows.map((i) => last.lines[last.rows.indexOf(i)]);
    // SRS-24 FR-7.1, FR-7.4: cause, place, impact and advice only where everything chosen above still fits: first all
    // of it, then without the general advice, then without the advice, then with the short impact; else the lines stay
    let block = assemble(plain, last.more, legend, info);
    let given = rows;
    let used = plain;
    for (const mode of general ? MODES : MODES.slice(1)) {
      const placed = new Map();
      const lines = rows.map((i, n) => {
        // `main_action` stands for the cause of `focal_point` only while that is unclear (FR-9.7)
        const line = fittingLine(i.question === 'focal_point' && i.detail?.cause ? i : last.worded(i), mode);
        const at = line ? i.detail?.place?.id : null;
        if (at) placed.set(i, { ...i, ids: [at, ...i.ids.filter((x) => x !== at)] });
        return line ?? plain[n];
      });
      const detailed = assemble(lines, last.more, legend, info);
      // SRS-24 FR-7.4: the general advice is taken only when the opening line with every request still fits too
      const slack = mode === 'general' ? Math.max(0, header(requests).length - first.length) : 0;
      if (detailed.length + slack <= limit) {
        block = detailed;
        given = rows.map((i) => placed.get(i) ?? i);
        used = lines;
        break;
      }
    }
    const real = header(requests) + block.slice(first.length);
    const fits = real.length <= limit;
    return {
      result: { block: fits ? real : block, info, given, absorbed: last.absorbed, ...out },
      rows,
      top: [fits ? header(requests) : first, ...info].join('\n'),
      lineBy: new Map(rows.map((i, n) => [i, used[n]])),
    };
  };

  const before = finish(view(shown, added), null);
  // SRS-24 D-22, FR-7.4: the Hint of `main_action` comes first among the Unsure lines. Only Unsure lines give way to
  // it, the last ones first and as few as needed; when that changes anything else, the text stays as it is.
  const hint = hintFirst ? looks.find(isMainActionHint) : null;
  if (!hint || !before.rows.length) return before.result;
  if (shown.includes(hint)) return finish(view(shown, added), hint).result;
  const unsureRows = before.rows.filter((i) => i.outcome === 'unsureItem'); // as displayed
  for (let k = 0; k <= unsureRows.length; k += 1) {
    if (unsureRows.length - k + 1 > UNSURE_MAX) continue;
    const out = new Set(unsureRows.slice(unsureRows.length - k));
    const next = view([...shown.filter((i) => !out.has(i)), hint], added, order.filter((i) => !out.has(i)));
    if (!next.fits) continue; // with the right "and N more"
    const cand = finish(next, hint);
    if (sameBut(cand, before, out, hint)) return cand.result;
  }
  return before.result;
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

const LIMIT_WORDS = {
  'tokens-per-minute': 'tokens per minute', 'requests-per-minute': 'requests per minute', 'requests-per-day': 'requests per day',
  quota: "the account's quota", rate: 'requests',
};

export const JUDGE_MESSAGES = {
  off: 'Opinion rules are off. The user can turn them on in Settings > Guardrails.',
  noneAsked: 'No Opinion rule is set for this run.',
  decisionsOff: 'Decisions is off in Settings > Models.',
  key: (provider) => `Opinion rules need a valid ${provider} key. The user can add it in Settings > Models.`, // 'OpenRouter' | 'OpenAI' | 'provider'
  rulesOff: (names) => `Not checked, turned off in Settings > Guardrails: ${names.join(', ')}.`,
  otherPage: (name) => `That shape is on page ${name}; only the current page can be judged.`,
  notFound: 'That shape is not on the current page.',
  needsId: 'beauty-judge needs the id of the screen or of a shape in it, not its name.',
  notAScreen: 'That shape is not inside a board; only screens (top-level boards) can be judged.',
  limit: (n) => `Limit reached: ${n} judge runs per message.`,
  // SRS-24 R-17: the provider's limit, in fixed words
  limited: (limit) => `The decision model's provider refused the request: its limit on ${LIMIT_WORDS[limit] ?? LIMIT_WORDS.rate} was reached. The provider account needs a payment method or a higher tier. The measurements are unaffected.`,
  failed: (stage) => `The judge did not answer (${stage}). The measurements are unaffected; call beauty-check.`,
  // the browser gives no reason: with OpenAI a refused key looks the same as a network failure
  noReply: (stage, provider) => `The judge could not be reached (${stage}).${provider === 'OpenAI' ? ' With OpenAI this also happens when the key is wrong or may not use Decisions: the user can check it in Settings > Models.' : ''} The measurements are unaffected; call beauty-check.`,
  stopped: 'The judge run was stopped.',
  nothing: 'The judge found nothing to add.',
  categoryIgnored: 'The category was ignored: it is the name of the screen, not a kind of product.',
};

/** The line of a failed run: no reply, a refused key, or any other failure. */
function failureLine(run) {
  const { stage = 'error', kind, status = null } = run.failure ?? {};
  const provider = run.route === 'openai' ? 'OpenAI' : 'OpenRouter';
  // on OpenRouter a 403 can also be a moderation refusal, so only 401 blames the key there
  if (status === 401 || (status === 403 && run.route === 'openai')) return `${JUDGE_MESSAGES.key(provider)} ${JUDGE_MESSAGES.failed(stage)}`;
  if (kind === 'http' && status === null) return JUDGE_MESSAGES.noReply(stage, provider);
  return JUDGE_MESSAGES.failed(stage);
}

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
  if (run?.categoryIgnored) notes.push(JUDGE_MESSAGES.categoryIgnored); // SRS-24 FR-9.15
  // SRS-24 FR-9.4, FR-9.5: an empty picture gets its one line; a run with nothing to add still says what was seen
  // with no block the information lines take only what the section leaves of the 4,000 characters
  const bare = [JUDGE_MESSAGES.nothing, profile].filter(Boolean).join('\n');
  const info = infoOf(run, run?.notJudged ? INFO_MAX : JUDGE_TEXT_MAX_CHARS - bare.length - impact.length - 2);
  const nothing = run?.notJudged ? info.join('\n') : [bare, ...info].filter(Boolean).join('\n');
  const body = block || (failed ? '' : nothing);
  // SRS-24 R-17: a limit is said also when only a soft first request met it
  const limit = run?.failure?.limit ?? run?.limit;
  const why = limit ? JUDGE_MESSAGES.limited(limit) : failed ? failureLine(run) : '';
  return [body, impact, ...notes, why].filter(Boolean).join('\n');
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
