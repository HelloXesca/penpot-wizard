// SRS-20 FR-13.3: the content of guardrail-rules.json, built from the code (registry, tolerances, question set)
// and from the real block formatters run on fixture findings. Pure: no store, no network, no Date, no random.
// Only reported levels get an entry (D-3, D-13). The script scripts/exportGuardrailRules.js adds the plugin commit.
import { GUARDRAIL_RULES, RULE_TYPES, TOPICS, LEVELS } from './guardrailRules';
import { QUESTION_SET, questionSetVersion } from '../assets/judgeQuestions';
import { TOLERANCES } from '../plugin/beautyRules/shared';
import { formatSuggestionsBlock } from './beautySuggestions';
import { collectJudgements, formatJudgementsBlock } from './judgeBlock';
import { isHealthRule } from './beautyRulesInfo';
import { FEW_UNITS, GAP_MIN, SYSTEM_ASSETS, SYSTEM_SHARE } from './health/rules';
import { lintFixture, confirmedRun, confirmedOpts, opinionRun, SAMPLE_OPTS } from './guardrailExportFixtures';

const clone = (v) => JSON.parse(JSON.stringify(v));

/** The one line of a block that starts with "- [" (a finding or a judgement). Throws unless there is exactly one. */
export function sampleLine(block) {
  const lines = String(block ?? '').split('\n').filter((l) => l.startsWith('- ['));
  if (lines.length !== 1) throw new Error(`sampleLine: expected one line, found ${lines.length}`);
  return lines[0];
}

/** The line the agent gets for a lint finding of this rule and level (a Warning or Hint the lint reported). */
export function lintSample(ruleId, level) {
  const f = lintFixture(ruleId, level);
  if (!f) throw new Error(`lintSample: no fixture for ${ruleId} ${level}`);
  return sampleLine(formatSuggestionsBlock([f]).block);
}

/** The judgements block of one run, built the way the tool does it: collect, then format. */
export function judgementBlock(run, opts = SAMPLE_OPTS) {
  const { items } = collectJudgements(run, opts);
  return formatJudgementsBlock(items, { run, screenName: opts.screen.name, channel: opts.channel }).block;
}

const judgementSample = (run, opts) => sampleLine(judgementBlock(run, opts));

/** The Warning line of a lint hint the judge confirmed. */
export const confirmedSample = (ruleId) => judgementSample(confirmedRun(ruleId), confirmedOpts(ruleId));

/** The line of an opinion rule: breaker issue, pair warning (Looks wrong), or the Unsure hint. */
export function opinionSample(rule, level) {
  const outcome = level === 'hint' ? 'unsureItem' : rule.kind === 'breaker' ? 'breaker' : 'perceptual'; // a finding question is 'perceptual'
  return judgementSample(opinionRun(rule.question, outcome));
}

// B-10T reads only these keys of the b10 block (b10AlignmentLines.js, the thirds check)
const THIRDS_KEYS = ['thirds', 'centre', 'minShare', 'maxShare'];

// SRS-25 FR-6.2, FR-6.6: what the health rules measure against; they have no tolerances of the lint
const HEALTH_THRESHOLDS = {
  'H-1': { minUnits: FEW_UNITS }, 'H-3': { minUnits: FEW_UNITS }, 'H-4': { minUnits: FEW_UNITS },
  'H-6': {}, 'H-8': { minUnits: FEW_UNITS, normal: 4.5, large: 3 }, 'H-10': {},
  'H-2': { minUnits: FEW_UNITS, share: SYSTEM_SHARE, minAssets: SYSTEM_ASSETS }, 'H-5': { minUnits: FEW_UNITS, gapMin: GAP_MIN },
  'H-7': { minUnits: FEW_UNITS }, 'H-9': { minUnits: FEW_UNITS },
};

/** The TOLERANCES key of a lint rule: B-3 -> b3; B-10T (the thirds part of b10) -> b10. */
function tolKey(id) {
  const key = id === 'B-10T' ? 'b10' : id.toLowerCase().replace(/-/g, '');
  if (!Object.hasOwn(TOLERANCES, key)) throw new Error(`guardrailExport: no tolerances for ${id}`);
  return key;
}

// SRS-24 FR-9.12: the explanations of a yes/no question; the options and the second wording of a choice asked twice
const pick = (q, withReword = true) => ({
  id: q.id, type: q.type, instructions: q.instructions,
  ...(withReword && q.rewordings ? { rewordings: q.rewordings } : {}),
  ...(q.type === 'noul' && q.criteria ? { explanation: q.criteria } : {}),
  ...(q.second ? { second: q.second.instructions, options: q.criteria } : {}),
});
const questionsOf = { breaker: QUESTION_SET.breakers, pair: QUESTION_SET.main, finding: QUESTION_SET.firstLook.findings };

function ruleEntry(r) {
  const levels = r.reports.map((level) => {
    const confirmed = r.confirmed.includes(level);
    const sample = r.type === 'opinion' ? opinionSample(r, level) : confirmed ? confirmedSample(r.id) : lintSample(r.id, level);
    return { level, confirmed, defaults: clone(r.defaults[level]), sample };
  });
  const base = { id: r.id, slug: r.slug, type: r.type, topic: r.topic, name: r.name, summary: r.summary };
  if (r.type === 'lint') {
    const check = QUESTION_SET.checks.find((c) => c.rule === r.id);
    return { ...base, thresholds: isHealthRule(r.id) ? clone(HEALTH_THRESHOLDS[r.id]) : r.id === 'B-10T' ? Object.fromEntries(THIRDS_KEYS.map((k) => [k, TOLERANCES.b10[k]])) : clone(TOLERANCES[tolKey(r.id)]), ...(check ? { check: pick(check, false) } : {}), levels };
  }
  const q = questionsOf[r.kind].find((x) => x.id === r.question);
  return {
    ...base, kind: r.kind, question: pick(q),
    twin: q.twin ? { id: q.twin.id, instructions: q.twin.instructions, rewordings: clone(q.twin.rewordings) } : null,
    levels,
  };
}

/** Everything but `version` and `plugin`, in a fixed key order. */
export function buildGuardrailContent() {
  return {
    levels: [...LEVELS],
    types: RULE_TYPES.map(({ canRun: _canRun, ...t }) => clone(t)),
    topics: clone(TOPICS),
    lint: { eps: TOLERANCES.eps, skip: clone(TOLERANCES.skip) },
    opinion: { questionSetVersion: QUESTION_SET.version, thresholds: clone(QUESTION_SET.thresholds) },
    rules: GUARDRAIL_RULES.map(ruleEntry),
  };
}

/** Same form as questionSetVersion: '1.' + the hash of the content. */
export const exportVersion = (content) => questionSetVersion(content);

export function buildGuardrailExport() {
  const content = buildGuardrailContent();
  return { version: exportVersion(content), ...content };
}
