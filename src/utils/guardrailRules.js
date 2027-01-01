// SRS-20 FR-1, FR-12.2, FR-12.3, FR-13.7: the rule registry of the Guardrails panel. Panel code: no store
// imports, relative imports only (so a plain script can load it later). Lint rows are built from BEAUTY_RULES,
// Opinion rows from QUESTION_SET; only the topic of a rule and the Opinion names and summaries are written here.
import { BEAUTY_RULES } from './beautyRulesInfo';
import { QUESTION_SET } from '../assets/judgeQuestions';

const deepFreeze = (o) => {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
};

/** FR-4.2: display order Issue, Warning, Hint. */
export const LEVELS = Object.freeze(['issue', 'warning', 'hint']);
/** FR-3.1: the three switches of a rule level. */
export const COLUMNS = Object.freeze(['show', 'send', 'end']);

/** FR-1.4, D-12, SRS-26 D-6: eight topics in table order. The id is the website anchor (FR-13.2). */
export const TOPICS = deepFreeze([
  { id: 'spacing', name: 'Spacing' },
  { id: 'composition', name: 'Composition' },
  { id: 'readability', name: 'Readability' },
  { id: 'colour', name: 'Colour' },
  { id: 'consistency', name: 'Consistency' },
  { id: 'finish', name: 'Finish' },
  { id: 'reuse', name: 'Reuse' },
  { id: 'design-system', name: 'Design system' },
]);

/**
 * FR-1.3, FR-2.3, FR-2.4, FR-2.6, FR-6.1: the two rule types. `canRun(ctx)` takes
 * `{ decisionsEnabled, primaryKeyValid }` and returns `{ ok: true }` or `{ ok: false, reason }` with reason
 * 'decisions-off' or 'key' (FR-2.5; 'decisions-off' wins when both fail). It does not look at the type's own
 * On switch: the caller checks that first.
 */
export const RULE_TYPES = deepFreeze([
  {
    id: 'lint', name: 'Lint',
    purpose: 'Measures spacing, alignment, contrast and sizes in what the agent draws.',
    facts: 'Same answer every time · runs in the plugin · free',
    defaultOn: true,
    canRun: () => ({ ok: true }),
  },
  {
    id: 'opinion', name: 'Opinion',
    purpose: 'A decision model looks at a picture of one screen and answers what measuring cannot.',
    facts: 'Can be wrong · uses your decision model from Models',
    price: 'Less than 1 cent per screen',
    defaultOn: true,
    canRun: (ctx) => (ctx?.decisionsEnabled !== true ? { ok: false, reason: 'decisions-off' }
      : ctx?.primaryKeyValid !== true ? { ok: false, reason: 'key' } : { ok: true }),
  },
]);

const LINT_TOPIC = {
  'B-3': 'spacing', 'B-6': 'spacing', 'Q-1': 'spacing', 'Q-2': 'spacing', 'Q-3': 'spacing', 'Q-4': 'spacing', 'Q-5': 'spacing', 'Q-12': 'spacing',
  'B-1': 'composition', 'B-2': 'composition', 'B-7': 'composition', 'B-10': 'composition', 'B-10T': 'composition',
  'B-4': 'readability', 'B-5': 'readability', 'Q-9': 'readability',
  'B-8': 'colour',
  'B-9': 'consistency', 'B-11': 'consistency', 'Q-8': 'consistency',
  'Q-6': 'finish', 'Q-7': 'finish', 'Q-10': 'finish', 'Q-11': 'finish',
  'R-1': 'reuse', 'R-2': 'reuse', 'R-3': 'reuse', 'R-4': 'reuse', 'R-5': 'reuse', 'R-6': 'reuse',
  'H-1': 'design-system', 'H-2': 'design-system', 'H-3': 'design-system', 'H-4': 'design-system', 'H-5': 'design-system',
  'H-6': 'design-system', 'H-7': 'design-system', 'H-8': 'design-system', 'H-9': 'design-system', 'H-10': 'design-system',
};

// Names from Appendix A. Summaries: draft copy, to be reviewed by the product owner (SRS-20 P1).
const OPINION_INFO = {
  proximity: { topic: 'spacing', name: 'Related items apart', summary: 'Related items do not sit closer to each other than to unrelated ones.' },
  structure: { topic: 'composition', name: 'Unclear structure', summary: 'The layout has no clear, orderly structure, or looks too dense.' },
  pragnanz: { topic: 'composition', name: 'Hard to read at a glance', summary: 'The layout does not read as one simple structure at a glance.' },
  focal_point: { topic: 'composition', name: 'No focal point', summary: 'No single element stands out as the place to look first.' },
  unreadable: { topic: 'readability', name: 'Unreadable text', summary: 'Important text is hard to read against its background.' },
  figure_ground: { topic: 'readability', name: 'Blends into the background', summary: 'The main elements do not stand out clearly from the background.' },
  clash: { topic: 'colour', name: 'Colours clash', summary: 'Some colours clash with each other.' },
  colour: { topic: 'colour', name: 'Mismatched colours', summary: 'The colours do not work together or do not fit the mood.' },
  similarity: { topic: 'consistency', name: 'Inconsistent look for the same role', summary: 'Elements with the same role, such as buttons or headings, look different.' },
  overlap: { topic: 'finish', name: 'Hidden content', summary: 'Elements overlap so that content is hidden.' },
  broken: { topic: 'finish', name: 'Broken layout', summary: 'The layout looks broken.' },
  engagement: { topic: 'finish', name: 'Generic look', summary: 'The design looks generic, with nothing that draws the eye.' },
  craft: { topic: 'finish', name: 'Rough details', summary: 'The details look rough instead of carefully made.' },
  // SRS-24 FR-9.9: the finding questions of the first look
  placeholder: { topic: 'finish', name: 'Placeholder content', summary: 'Filler text or an empty image box is still there.' },
  cut_off: { topic: 'readability', name: 'Cut-off content', summary: 'A text or picture is cut off by its box.' },
  uneven: { topic: 'finish', name: 'One part less finished', summary: 'One part looks less finished than the rest.' },
  main_action: { topic: 'composition', name: 'Unclear main action', summary: 'Several actions look equally important, or the main action is hard to find.' },
  stray: { topic: 'finish', name: 'Something left behind', summary: 'Something looks left behind by accident.' },
  stretched: { topic: 'finish', name: 'Distorted picture', summary: 'A picture looks stretched or squashed.' },
};

/** FR-12.2: lower case, runs of characters outside a-z0-9 become one '-', no '-' at either end. */
export const ruleSlug = (id) => String(id).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** D-19, FR-4.2: the lint rules whose Warning is confirmed by the judge (a J-3 check); the tests tie the list to the sources. */
export const CONFIRMED_WARNING_RULES = Object.freeze(['B-5', 'B-7', 'B-8', 'B-10']);

function buildLint() {
  return BEAUTY_RULES.map((r) => {
    const topic = LINT_TOPIC[r.id];
    if (!topic) throw new Error(`guardrailRules: lint rule ${r.id} has no topic`);
    const confirmed = CONFIRMED_WARNING_RULES.includes(r.id) ? ['warning'] : [];
    const reports = LEVELS.filter((l) => r.levels.includes(l) || confirmed.includes(l));
    // FR-11.7, FR-4.4: defaults for every level, reported or not
    const defaults = Object.fromEntries(LEVELS.map((l) => [l, confirmed.includes(l)
      ? { show: true, send: r.suggest, end: false }
      : { show: l === 'hint' ? r.showHint ?? r.show : r.show, send: (l !== 'hint' || r.sendHint === true) && r.suggest, end: false }]));
    return { id: r.id, type: 'lint', topic, name: r.name, summary: r.description, reports, confirmed, defaults, slug: ruleSlug(r.id) };
  });
}

function buildOpinion() {
  const pairs = QUESTION_SET.main.filter((q) => q.twin);
  const entries = [
    ...QUESTION_SET.breakers.map((q) => ({ q, kind: 'breaker', reports: ['issue', 'hint'] })),
    ...pairs.map((q) => ({ q, kind: 'pair', reports: ['warning', 'hint'] })),
    ...QUESTION_SET.firstLook.findings.map((q) => ({ q, kind: 'finding', reports: ['warning', 'hint'] })),
  ];
  const known = new Set(entries.map((e) => e.q.id));
  for (const k of Object.keys(OPINION_INFO)) if (!known.has(k)) throw new Error(`guardrailRules: ${k} is not a breaker, a pair or a finding question`);
  return entries.map(({ q, kind, reports }) => {
    const info = OPINION_INFO[q.id];
    if (!info) throw new Error(`guardrailRules: opinion rule ${q.id} has no info`);
    const id = `J:${q.id}`; // same as judgeRuleId(q.id)
    const defaults = Object.fromEntries(LEVELS.map((l) => [l, { show: l !== 'hint', send: true, end: false }]));
    return { id, type: 'opinion', kind, question: q.id, topic: info.topic, name: info.name, summary: info.summary, reports, confirmed: [], defaults, slug: ruleSlug(id) };
  });
}

const lint = buildLint();
const opinion = buildOpinion();

/** FR-1.2, SRS-24 FR-9.9, SRS-28, SRS-26: 59 rules, 40 Lint, eight topics, in table order (topic, lint before opinion). */
export const GUARDRAIL_RULES = deepFreeze(
  TOPICS.flatMap((t) => [...lint.filter((r) => r.topic === t.id), ...opinion.filter((r) => r.topic === t.id)]),
);

const BY_ID = new Map(GUARDRAIL_RULES.map((r) => [r.id, r]));

export const ruleById = (id) => BY_ID.get(id);
export const isReported = (ruleId, level) => !!BY_ID.get(ruleId)?.reports.includes(level);
export const isConfirmedWarning = (ruleId, level) => !!BY_ID.get(ruleId)?.confirmed.includes(level);

export const GUARDRAILS_INDEX_URL = 'https://aipenpotwizard.app/guardrails';
/** FR-12.2 */
export const ruleUrl = (id) => `${GUARDRAILS_INDEX_URL}/rules/${ruleSlug(id)}`;

/** FR-13.7, D-20: add a slug when its page is approved and published; drop the list when every rule has a page. */
// D-20: all 43 rules are listed, the same list as the website's content/guardrails/published.json. The first 35 pages went
// live on 2026-12-21; the six of SRS-24 FR-9.9 and q-11 and q-12 (SRS-28) are on the website's develop branch (2026-12-29).
export const PUBLISHED_RULE_SLUGS = Object.freeze([
  'b-3',
  'b-6',
  'q-1',
  'q-2',
  'q-3',
  'q-4',
  'q-5',
  'j-proximity',
  'b-1',
  'b-2',
  'b-7',
  'b-10',
  'b-10t',
  'j-structure',
  'j-pragnanz',
  'j-focal-point',
  'j-main-action',
  'b-4',
  'b-5',
  'q-9',
  'j-unreadable',
  'j-figure-ground',
  'j-cut-off',
  'b-8',
  'j-clash',
  'j-colour',
  'b-9',
  'b-11',
  'q-8',
  'j-similarity',
  'q-6',
  'q-7',
  'q-10',
  'q-11',
  'q-12',
  'j-overlap',
  'j-broken',
  'j-engagement',
  'j-craft',
  'j-placeholder',
  'j-uneven',
  'j-stray',
  'j-stretched',
]);

/** The link a rule's info icon opens: its own page when published, else its topic on the index. */
export function ruleLinkUrl(id, published = PUBLISHED_RULE_SLUGS) {
  const rule = BY_ID.get(id);
  if (!rule) return GUARDRAILS_INDEX_URL;
  return published.includes(rule.slug) ? ruleUrl(id) : `${GUARDRAILS_INDEX_URL}#${rule.topic}`;
}
