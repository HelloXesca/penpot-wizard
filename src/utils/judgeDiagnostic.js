// SRS-24 FR-8.4: what a run of beauty-judge did not show, and why, for the tool output in the chat. It never goes to a
// model (judgeTools.js takes it out). Pure. Only ids and option keys of the question set, the words below and numbers:
// never a text of the model, a layer name, a text of the design, the picture or a key.
import { QUESTION_SET, FOLLOW_UP_SET, WEAK_CHOICE_CONFIDENCE } from '../assets/judgeQuestions';
import { PAIRS } from './judgeCombine';

export const DIAG_MAX_LINES = 12;
export const DIAG_LINE_MAX = 120;

const FINDINGS = QUESTION_SET.firstLook.findings;
const IDS = new Set([...QUESTION_SET.breakers, ...QUESTION_SET.main.filter((q) => q.twin), ...FINDINGS].map((q) => q.id));
const MAIN_ACTION = FINDINGS.find((q) => q.id === 'main_action');
const T = QUESTION_SET.thresholds;
const THRESHOLD = T.choiceConfidence.toFixed(2);
const FLOOR = WEAK_CHOICE_CONFIDENCE.toFixed(2);

const within = (x, max) => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= max;

// A number is printed on its own side of every limit: 0.799 is "0.79", never "0.80". `x < l` is the comparison the
// judge makes, so what is printed and what was decided agree.
function onItsSide(x, digits, from, upTo) {
  const k = 10 ** digits;
  const at = (v) => Math.round(v * k);
  let r = at(Number(x.toFixed(digits)));
  for (const l of from) if (x < l && r >= at(l)) r = at(l) - 1;
  for (const l of upTo) if (x > l && r <= at(l)) r = at(l) + 1;
  return (r / k).toFixed(digits);
}
const FROM = [WEAK_CHOICE_CONFIDENCE, T.yes, T.confidence, T.choiceConfidence]; // reached with >=
const UP_TO = [T.no]; // reached with <=
const two = (x) => (within(x, 1) ? onItsSide(x, 2, FROM, UP_TO) : 'n/a');
const tenth = (x) => (within(x, 3) ? onItsSide(x, 1, [T.good], [T.poor]) : 'n/a');
const words = (s) => s.replace(/_/g, ' ');
const optionOf = (value) => (Object.hasOwn(MAIN_ACTION.criteria, value) ? words(value) : 'an unknown option');
const pairWord = (x) => (PAIRS.includes(x) ? x : 'n/a');
const reading = (a) => (a?.type === 'choice' && typeof a.value === 'string' && within(a.confidence, 1) ? a : null);

const tailOf = (row, run) => (row.outcome === 'unsureItem' ? ', kept as unsure'
  : run.breakerStopped ? ', not given: the run stopped early' : ', not given');

function yesNoLine(row, run) {
  const p = row.answer?.p;
  if (row.answer?.type !== 'noul' || !within(p, 1)) return `no usable answer${tailOf(row, run)}`;
  const again = row.confirm ? `, then ${two(row.confirm.answers?.[0]?.p)} and ${two(row.confirm.answers?.[1]?.p)}` : ', no second reading';
  return `unsure at ${two(p)}${again}${tailOf(row, run)}`;
}

function pairLine(row, run) {
  const q = row.type === 'score'
    ? `${tenth(row.answer?.score)} of 3 at ${two(row.answer?.confidence)}`
    : two(row.answer?.p);
  const again = row.confirm ? `, then ${pairWord(row.confirm.pairs?.[0])} and ${pairWord(row.confirm.pairs?.[1])}` : ', no second reading';
  return `${pairWord(row.pair0)} (${q} and twin ${two(row.twinAnswer?.p)})${again}${tailOf(row, run)}`;
}

/** Two readings without a judgement: not usable, two options, `other`, or neither sure; a fault below 0.5 (D-15). */
function mainActionLine(row, run) {
  const a = reading(row.answer);
  const b = reading(row.second);
  const tail = tailOf(row, run);
  if (!a || !b) return `no usable reading${tail}`;
  if (a.value !== b.value) return `readings differ, ${optionOf(a.value)} ${two(a.confidence)} and ${optionOf(b.value)} ${two(b.confidence)}${tail}`;
  if (a.value === 'other') return `both said other${tail}`;
  const sure = [a, b].some((x) => x.confidence >= T.choiceConfidence);
  const low = MAIN_ACTION.flags.includes(a.value) ? [a, b].filter((x) => x.confidence < WEAK_CHOICE_CONFIDENCE).length : 0;
  const why = sure ? '' : low ? `, ${low === 2 ? 'both' : 'one'} below ${FLOOR}` : `, below ${THRESHOLD}`;
  return `both said ${optionOf(a.value)}, ${two(a.confidence)} and ${two(b.confidence)}${why}${tail}`;
}

/** The lines of one row: why it gave no sure judgement, or what the follow-up did not find. */
function rowLines(row, run, lineOf) {
  if (!IDS.has(row?.id)) return [];
  const id = words(row.id);
  if (row.muted) return [`${id}: left out for this kind of screen`];
  if (row.judge === 'unsure') return [`${id}: ${lineOf(row, run)}`];
  if (!run.followUp?.asked?.includes(row.id)) return [];
  // only a rule with a cause question can miss its cause
  const missing = [
    FOLLOW_UP_SET.questions[row.id]?.causes && !row.detail?.cause ? 'cause not known' : null,
    !row.detail?.place && !row.detail?.whole ? 'place not known' : null,
  ].filter(Boolean);
  return missing.length ? [`${id}: ${missing.join(', ')}`] : [];
}

/**
 * @param {object} run  a RunResult (judgeCascade.runCascade)
 * @param {{ leftOut?: { notSent?: number, closed?: number }, more?: number }} [o]  what collect and layout left out
 * @returns {string[]} at most DIAG_MAX_LINES lines of at most DIAG_LINE_MAX characters
 */
export function judgeDiagnostic(run, { leftOut = {}, more = 0 } = {}) {
  if (!run || run.status === 'aborted' || run.status === 'off') return [];
  if (run.notJudged) return ['not judged: the picture is almost empty'];
  const lines = [
    ...(run.breakers ?? []).flatMap((r) => rowLines(r, run, yesNoLine)),
    ...(run.pairs ?? []).flatMap((r) => rowLines(r, run, pairLine)),
    ...(run.findingQuestions ?? []).flatMap((r) => rowLines(r, run, r?.id === 'main_action' ? mainActionLine : yesNoLine)),
  ];
  const count = (n, what) => { if (Number.isInteger(n) && n > 0) lines.push(`${n} ${what}`); };
  count(leftOut.notSent, 'not sent: switched off');
  count(leftOut.closed, 'not given: ignored or dismissed');
  count(more, 'not listed: no room');
  const cut = lines.map((l) => l.slice(0, DIAG_LINE_MAX));
  if (cut.length <= DIAG_MAX_LINES) return cut;
  return [...cut.slice(0, DIAG_MAX_LINES - 1), `and ${cut.length - (DIAG_MAX_LINES - 1)} more`];
}
