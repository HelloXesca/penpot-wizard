// SRS-24 FR-6.5 to FR-6.7, NFR-4: the Opinion findings of the list under the message box, and the opinions that
// confirmed a lint finding. Pure: no store, no clock. Memory only: beautyLintStore holds the state.
import { ownKey, opinionIgnoreKey, judgeRuleId } from './judgeBlock';
import { outcomeLevel } from './guardrailRouting';
import { ruleById } from './guardrailRules';
import { NOT_ASKED } from './judgeCombine';

export const CONFIRMED_MAX = 200;
export const IMPACTS_MAX = 500;

export const emptyOpinionList = () => ({ pageId: null, items: {}, confirmed: {}, impacts: {} });

/** SRS-24 FR-4.7: the impact kept for a lint finding's key, or null. A changed finding has another key. */
export const impactOfKey = (state, key) => state.impacts?.[key]?.level ?? null;

/** The questions a run got an answer to (a pair needs both). A malformed answer counts: it reads unsure. */
export function answeredQuestions(run) {
  if (!run || run.status === 'aborted' || run.status === 'off') return [];
  return [
    ...(run.breakers ?? []).filter((b) => b.answer != null),
    ...(run.pairs ?? []).filter((p) => p.answer != null && p.twinAnswer != null),
  ].map((row) => row.id);
}

/**
 * FR-6.6, FR-6.7: a run replaces the entries of the questions it got answers to, on its screen, and the
 * confirmations of the lint rules it asked again. FR-4.7: it also replaces the impacts of the units and subjects whose
 * question was answered. The same state back when nothing changes. Nothing of the answers themselves is kept (FR-6.2).
 * @param {{ screen: { id: string, name: string }, pageId: string|null, fingerprint: string, at: number, stale: boolean }} o
 */
export function mergeRun(state, run, { screen, pageId = null, fingerprint, at, stale = false }) {
  if (!run || run.status === 'aborted' || run.status === 'off') return state;
  const items = { ...state.items };
  const confirmed = { ...state.confirmed };
  const impacts = { ...state.impacts };
  let changed = false;

  const answered = new Set(answeredQuestions(run));
  for (const row of [...(run.breakers ?? []), ...(run.pairs ?? [])]) {
    if (!answered.has(row.id)) continue;
    const id = `${screen.id}|${row.id}`;
    if (items[id]) { delete items[id]; changed = true; }
    const level = outcomeLevel(row.outcome);
    if (!level) continue;
    items[id] = {
      id, key: ownKey(run, screen.id, row, fingerprint), ignoreKey: opinionIgnoreKey(screen.id, row.id),
      rule: judgeRuleId(row.id), question: row.id, outcome: row.outcome, level,
      screenId: screen.id, screenName: screen.name, pageId, at, stale,
    };
    changed = true;
  }

  const asked = (run.findings ?? []).filter((x) => x.asked !== NOT_ASKED);
  for (const x of asked) {
    for (const [key, c] of Object.entries(confirmed)) {
      if (c.unitId === x.unitId && c.rule === x.rule) { delete confirmed[key]; changed = true; }
    }
  }
  for (const x of asked) {
    if (x.outcome !== 'confirmed') continue;
    delete confirmed[x.key]; // the newest goes last
    confirmed[x.key] = { unitId: x.unitId, rule: x.rule, pageId, at };
    changed = true;
  }
  const keys = Object.keys(confirmed);
  for (const key of keys.slice(0, Math.max(0, keys.length - CONFIRMED_MAX))) delete confirmed[key];

  // a request that failed or was late (answered false) keeps what an earlier run found
  for (const q of run.impacts ?? []) {
    if (!q.answered) continue;
    for (const [key, r] of Object.entries(impacts)) {
      if (r.unitId === q.unitId && r.subject === q.subject) { delete impacts[key]; changed = true; }
    }
    if (!q.level) continue;
    for (const key of q.keys) {
      delete impacts[key]; // the newest goes last
      impacts[key] = { level: q.level, unitId: q.unitId, rule: q.rule, subject: q.subject, pageId, at };
      changed = true;
    }
  }
  const kept = Object.keys(impacts);
  for (const key of kept.slice(0, Math.max(0, kept.length - IMPACTS_MAX))) delete impacts[key];

  return changed ? { ...state, items, confirmed, impacts } : state;
}

/**
 * FR-6.7: a confirmation and an impact go with their finding. Only a result that would have returned the finding says
 * it is gone: the whole page of the entry, nothing cut off, its rule run. The same state back when nothing goes.
 */
export function pruneConfirmed(state, result) {
  const pageId = result?.scope?.pageId ?? null;
  if (pageId === null || result.scope.kind !== 'page' || result.truncated || result.dropped > 0) return state;
  const present = new Set(result.findings.map((f) => f.key));
  const prune = (map = {}) => {
    const gone = Object.entries(map)
      .filter(([key, c]) => c.pageId === pageId && !present.has(key) && (result.rules?.includes(c.rule) ?? true));
    if (!gone.length) return map;
    const left = { ...map };
    for (const [key] of gone) delete left[key];
    return left;
  };
  const confirmed = prune(state.confirmed);
  const impacts = prune(state.impacts);
  return confirmed === state.confirmed && impacts === state.impacts ? state : { ...state, confirmed, impacts };
}

/** Every entry gets "May be out of date"; the same state back when all have it already. */
export function markStale(state) {
  if (Object.values(state.items).every((e) => e.stale)) return state;
  return { ...state, items: Object.fromEntries(Object.entries(state.items).map(([id, e]) => [id, { ...e, stale: true }])) };
}

// C-7: a Hint means the model was not sure, so the fault is not stated as a fact. The card adds the full stop.
function messageOf(rule, level) {
  const summary = rule.summary.replace(/\.$/, '');
  return level === 'hint' ? `Not sure: ${summary.charAt(0).toLowerCase()}${summary.slice(1)}` : summary;
}

const cardBase = (rule, level) => ({ rule: rule.id, level, opinion: true, name: rule.name, message: messageOf(rule, level) });

/** The object BeautyFinding takes. No "Try": the cause is not known. */
export function opinionCard(entry) {
  return {
    ...cardBase(ruleById(entry.rule), entry.level),
    key: entry.key,
    ignoreKey: entry.ignoreKey,
    owner: { id: entry.screenId, name: entry.screenName, path: [entry.screenName] },
    shapes: [{ id: entry.screenId, name: entry.screenName }],
    stale: entry.stale,
  };
}

const IGNORE_RE = /^J:([a-z_]+)@(.+)$/;

/** The card of a stored ignore, so Restore is there after a reload; null for any other key. */
export function ignoredOpinionCard(key, rec) {
  const m = IGNORE_RE.exec(key);
  const rule = m && ruleById(judgeRuleId(m[1]));
  if (!rule) return null;
  const label = typeof rec?.label === 'string' ? rec.label : null;
  return {
    ...cardBase(rule, rec?.level),
    key,
    ignoreKey: key,
    owner: { id: m[2], name: label ?? '', path: label ? [label] : [] },
    shapes: [{ id: m[2], name: label ?? '' }],
  };
}
