// SRS-24 FR-6.5 to FR-6.7, NFR-4: the Opinion findings of the list under the message box, and the opinions that
// confirmed a lint finding. Pure: no store, no clock. Memory only: beautyLintStore holds the state.
import { droppedOthers } from './beautyRulesInfo';
import { ownKey, opinionIgnoreKey, judgeRuleId, mergeProblems } from './judgeBlock';
import { outcomeLevel } from './guardrailRouting';
import { ruleById } from './guardrailRules';
import { NOT_ASKED } from './judgeCombine';
import { findingText, causeText, generalAdvice } from '../assets/findingTexts';

export const CONFIRMED_MAX = 200;
export const IMPACTS_MAX = 500;

export const emptyOpinionList = () => ({ pageId: null, items: {}, confirmed: {}, impacts: {}, info: {} });

/** SRS-24 FR-4.7: the impact kept for a lint finding's key, or null. A changed finding has another key. */
export const impactOfKey = (state, key) => state.impacts?.[key]?.level ?? null;

// SRS-24 FR-6.6: a run that a breaker stopped gives 'nothing' for an unsure answer: that is no clear answer
const usable = (row) => !(row.outcome === 'nothing' && row.judge === 'unsure');
// the request that held the question (the first asking: J-1 or J-2; J-4 uses other names) succeeded
const replied = (run, row) => (run.requestLog ?? []).some((e) => e?.ok === true
  && [row.id, row.twinId].filter(Boolean).every((n) => e.names?.includes(n)));

/**
 * The questions a run got an answer to (a pair needs both). A malformed answer counts: it reads unsure. A breaker or a
 * pair that J-4 settled as a problem or as fine is answered too, also when its first answer was missing. SRS-24
 * FR-9.4: a run on an almost empty picture answered none; FR-9.8: a finding question says itself whether it was.
 */
export function answeredQuestions(run) {
  if (!run || run.status === 'aborted' || run.status === 'off' || run.notJudged) return [];
  const settled = (row) => row.judge === 'flags' || row.judge === 'fine';
  return [
    ...(run.breakers ?? []).filter((b) => b.answer != null || settled(b)),
    ...(run.pairs ?? []).filter((p) => (p.answer != null && p.twinAnswer != null) || settled(p)),
    ...(run.findingQuestions ?? []).filter((f) => f.answered),
  ].map((row) => row.id);
}

// SRS-24 FR-6.1: what J-5 found about a row, as an entry keeps it: no answer and no number of the model. A run on
// the same key (the screen did not change) keeps what its own follow-up did not find
function detailOf(row, old) {
  const d = row.detail ?? {};
  const o = old?.detail ?? {};
  const place = d.place ?? (d.whole ? null : o.place ?? null);
  const whole = !place && !!(d.whole || o.whole);
  const cause = d.cause ?? o.cause ?? null;
  const impact = d.impact ?? o.impact ?? null;
  if (!cause && !place && !whole && !impact) return null;
  const copy = place ? { id: place.id, name: place.name, path: [...(place.path ?? [])] } : null;
  return { cause, place: copy, whole, impact, sharper: !!d.sharper };
}

/**
 * FR-6.6, FR-6.7: a run replaces the entries of the questions it got a usable answer to, on its screen, and tags
 * `unconfirmed` the entries of the questions whose request succeeded without one; it also replaces the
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
  for (const row of [...(run.breakers ?? []), ...(run.pairs ?? []), ...(run.findingQuestions ?? [])]) {
    const id = `${screen.id}|${row.id}`;
    const old = items[id];
    if (!answered.has(row.id) || !usable(row)) {
      // FR-6.6: asked and replied, without a usable answer: the entry stays and says so
      if (old && !old.unconfirmed && !run.notJudged && !row.muted && replied(run, row)) {
        items[id] = { ...old, unconfirmed: true };
        changed = true;
      }
      continue;
    }
    if (old) { delete items[id]; changed = true; }
    const level = outcomeLevel(row.outcome);
    if (!level) continue;
    const key = ownKey(run, screen.id, row, fingerprint);
    const detail = detailOf(row, old?.key === key ? old : null);
    items[id] = {
      id, key, ignoreKey: opinionIgnoreKey(screen.id, row.id),
      rule: judgeRuleId(row.id), question: row.id, outcome: row.outcome, level,
      screenId: screen.id, screenName: screen.name, pageId, at, stale,
      ...(row.option ? { option: row.option } : {}), // SRS-24: which fault `main_action` named
      ...(detail ? { detail } : {}),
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

  // SRS-24 FR-9.5: what the first request saw. A run without it leaves the lines of an earlier one. The picture of a
  // run that is out of date is gone, so its screen has no lines at all
  const info = { ...state.info };
  if (run.firstLook || stale) {
    const lines = stale ? [] : run.firstLook.lines ?? [];
    if (lines.length) { info[screen.id] = { screenId: screen.id, screenName: screen.name, pageId, lines, at }; changed = true; }
    else if (info[screen.id]) { delete info[screen.id]; changed = true; }
  }

  return changed ? { ...state, items, confirmed, impacts, info } : state;
}

/**
 * FR-6.7: a confirmation and an impact go with their finding. Only a result that would have returned the finding says
 * it is gone: the whole page of the entry, nothing cut off, its rule run. The same state back when nothing goes.
 */
export function pruneConfirmed(state, result) {
  const pageId = result?.scope?.pageId ?? null;
  if (pageId === null || result.scope.kind !== 'page' || result.truncated || droppedOthers(result) > 0) return state;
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

/**
 * Every entry gets "May be out of date" and the information lines go (SRS-24: they describe a picture that is no
 * longer there); the same state back when nothing changes.
 */
export function markStale(state) {
  const noInfo = !Object.keys(state.info ?? {}).length;
  if (noInfo && Object.values(state.items).every((e) => e.stale)) return state;
  return { ...state, info: {}, items: Object.fromEntries(Object.entries(state.items).map(([id, e]) => [id, { ...e, stale: true }])) };
}

// C-7: a Hint means the model was not sure, so the fault is not stated as a fact. The card adds the full stop.
function messageOf(rule, level, what) {
  const summary = what ?? rule.summary.replace(/\.$/, '');
  return level === 'hint' ? `Not sure: ${summary.charAt(0).toLowerCase()}${summary.slice(1)}` : summary;
}

const cardBase = (rule, level, what) => ({ rule: rule.id, level, opinion: true, name: rule.name, message: messageOf(rule, level, what) });

/**
 * The object BeautyFinding takes. SRS-24: while its cause is not known, an Issue or a Warning has the general advice of
 * its rule (Appendix B.1) and a Hint has no "Try". A finding question has its own What and, for a Warning, its advice (Appendix C.2). An Issue or a Warning also gets
 * what J-5 found (FR-6.1, FR-3.8): the path of the place, the words and advice of the cause, the impact.
 */
export function opinionCard(entry) {
  const rule = ruleById(entry.rule);
  const text = rule.kind === 'finding' ? findingText(rule.question, entry.option) : null;
  const d = entry.level === 'hint' ? null : entry.detail;
  const cause = d ? causeText(rule.question, d.cause) : null;
  const fix = cause?.fix ?? (entry.level !== 'hint' ? (text?.fix ?? generalAdvice(rule.question)) : null);
  return {
    ...cardBase(rule, entry.level, cause?.what ?? text?.what),
    ...(fix ? { fix: { text: fix } } : {}),
    ...(d?.impact ? { impact: d.impact } : {}),
    ...(d?.place ? { place: { id: d.place.id, name: d.place.name } } : {}),
    key: entry.key,
    ignoreKey: entry.ignoreKey,
    owner: { id: entry.screenId, name: entry.screenName, path: [entry.screenName, ...(d?.place?.path ?? [])] },
    shapes: [{ id: entry.screenId, name: entry.screenName }],
    stale: entry.stale,
    ...(entry.unconfirmed ? { unconfirmed: true } : {}),
    ...(entry.carried ? { carried: true } : {}),
  };
}

// SRS-24 FR-9.7: on each screen one fault is one card. Only the shown entries merge, so a hidden host takes nothing.
// A not-confirmed entry (FR-6.6), a carried one (FR-10.9) and a current one never merge: an old opinion must not speak
// as current.
export function opinionCards(entries) {
  const screens = new Map();
  for (const e of entries) screens.set(e.screenId, [...(screens.get(e.screenId) ?? []), e]);
  const gone = new Set();
  const hostOf = new Map(); // host entry -> the `main_action` entry whose words its card takes
  const also = new Map(); // the `uneven` entry -> what else was seen at its part
  const isProblem = (e) => e.outcome === 'breaker' || e.outcome === 'perceptual';
  for (const list of screens.values()) {
    const tag = (e) => (e.unconfirmed ? 'u' : e.carried ? 'c' : 'n');
    const merged = ['u', 'c', 'n'].flatMap((t) => mergeProblems(list.filter((e) => tag(e) === t), (e) => e.question, isProblem).merged);
    for (const { dropped, host } of merged) {
      gone.add(dropped);
      // FR-9.7: as the cause of `focal_point`, so only while its own cause is unclear
      if (dropped.question === 'main_action' && !host.detail?.cause) hostOf.set(host, dropped);
      if (host.question === 'uneven' && (dropped.question === 'stray' || dropped.question === 'placeholder')) {
        also.set(host, [...(also.get(host) ?? []), opinionCard(dropped).message]);
      }
    }
  }
  return entries.filter((e) => !gone.has(e)).map((e) => {
    const card = { ...opinionCard(e), ...(also.has(e) ? { also: also.get(e) } : {}) };
    if (!hostOf.has(e)) return card;
    const { message, fix } = opinionCard(hostOf.get(e));
    return { ...card, message, ...(fix ? { fix } : {}) };
  });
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
