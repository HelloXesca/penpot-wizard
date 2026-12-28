// SRS-15 FR-5 to FR-8, FR-22: the beauty check as the panel sees it. It decides when to lint
// (FR-6), keeps the result the row shows, Ignore (FR-7), the log (FR-8), and the suggestions the
// agent was given or dismissed (FR-22). SRS-24 FR-6.5 to FR-6.7: it also keeps the Opinion findings of the list, which
// judgeStore records (this module must not import judgeStore). The lint engine runs in the panel (src/utils/beautyLintClient.js);
// the plugin only reads the tree.
//
// Interfaces other parts set (all optional, documented):
//   setSuggestionContextProvider(async ({ pageId }) => SuggestionContext | null)
//     SuggestionContext = { touchedIds: string[], createdIds: string[],
//                           baseline: { status: 'ok' | 'missing' | 'truncated' | 'failed', keys: string[] } }
//     Without a provider (or when it answers null or throws) nothing is suggested to the agent
//     (fail closed, FR-21.2): the agent is never told to change shapes it may not have touched.
//   setBoardAnalyser(async ({ id, name, role }) => { values: [{ id, label, value, range, ok }], note? })
//     FR-5.7. Called only from a click on Analyse, never by a trigger (FR-6.5).
//   setTurnProbe(() => boolean)  whether an agent turn is running (default: the streaming message)
import { atom, computed } from 'nanostores';
import { ClientQueryType, PluginMessageType } from '@/types/types';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { runLint as defaultRunLint } from '@/utils/beautyLintClient';
import { isStandaloneMode } from '@/utils/standaloneUtils';
import { isFromPluginHost } from '@/utils/messageSource';
import { CONTENT_SAVE } from '@/utils/beautyEvents';
import { $guardrailsV2 } from '@/stores/settingsStore';
import { routeShow, lintLevel, lintWanted, lintRuleIds, showWanted } from '@/utils/guardrailRouting';
import { typeOn } from '@/utils/guardrailSettings';
import { emptyOpinionList, mergeRun, markStale, pruneConfirmed, opinionCard, ignoredOpinionCard, impactOfKey } from '@/utils/opinionList';
import { mergeProblems } from '@/utils/judgeBlock';
import { highFirst } from '@/utils/judgeImpact';
import { ruleById } from '@/utils/guardrailRules';
import { $canvasSelection } from '@/stores/canvasSelectionStore';
import { $fileSkills } from '@/stores/fileSkillsStore';
import { $streamingMessage } from '@/stores/streamingMessageStore';
import { bump, diffForLog, mergeCounts, C_FIELDS, ALL_FIELDS } from '@/stores/beautyLog';
import { isJudgeRuleId, IMPACT_FIELDS } from '@/utils/judgeLog';
import { loadFile, saveFile, loadTotals, saveTotals, clearLog, CAPS } from '@/stores/beautyStorage';
import { cleanLine, findingShapeIds } from '@/utils/beautySuggestions';
import { createBoardAnalyser } from '@/utils/boardAnalysis';

export const BURST_MS = 800;
export const LINT_TIMEOUT_MS = 2000;
const MAX_PRESENT = 500;
const MAX_SELECTION_IDS = 50;

// ---------------------------------------------------------------- atoms
export const $beautyLint = atom({ status: 'idle', result: null, old: false, notice: null });
export const $beautyFile = atom({ fileId: null, ignored: {}, dismissed: {}, saveFailed: false });
export const $beautyAnalysis = atom({});
export const $beautyLogView = atom({ file: {}, total: {}, scores: 0 });
export const $opinionList = atom(emptyOpinionList()); // SRS-24 FR-6.6: memory only, gone when the file is closed

// ---------------------------------------------------------------- module state
let runner = defaultRunLint;
let transport = sendMessageToPlugin;
let turnProbe = () => !!$streamingMessage.get()?.isStreaming;
let contextProvider = null;
let analyser = null;

let timer = null;
let latestRequestId = null;
let userScope = { kind: 'page' };
let showKey = null;
let lastGood = null;
let initialised = false;
let unsubscribers = [];
let seq = 0;

let fileCounts = {};
let totalCounts = {};
let seen = [];
let scores = [];
let pendingAgent = []; // findings given to an agent in a turn, not yet judged
let given = {}; // { [conversationId]: { [key]: { rule, level, shapeIds, at } } }
let givenMessage = new Set();
let lastEditAt = 0; // the time of the last change of the design that the panel heard of (FR-6.6)
let opinionEpoch = 0; // raised when the list is forgotten (another file)

// ---------------------------------------------------------------- injection
export function setLintRunner(fn) { runner = fn ?? defaultRunLint; }
export function __setBeautyTransport(fn) { transport = fn ?? sendMessageToPlugin; }
export function setTurnProbe(fn) { turnProbe = fn ?? (() => !!$streamingMessage.get()?.isStreaming); }
export function setSuggestionContextProvider(fn) { contextProvider = fn ?? null; }
export function setBoardAnalyser(fn) { analyser = fn ?? null; $beautyAnalysis.set({ ...$beautyAnalysis.get() }); }
export const hasBoardAnalyser = () => analyser !== null;
export async function getSuggestionContext(args) {
  if (!contextProvider) return null;
  try {
    return (await contextProvider(args)) ?? null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- visible findings
const keyOf = (f) => f.key;

// SRS-20 FR-5.2, SRS-24 FR-6.7: the level a lint finding is listed with, or null. A hint that an opinion confirmed is
// a Warning, and a Hint again when Show me is off for the Warning and on for the Hint.
function shownLevelOf(f, v2, opinion) {
  const level = lintLevel(f);
  if (opinion.confirmed[keyOf(f)] && level === 'hint') {
    return ['warning', 'hint'].find((l) => routeShow(v2, f.rule, l)) ?? null;
  }
  return routeShow(v2, f.rule, level) ? level : null;
}

function isVisible(f, v2, file, opinion) {
  if (!shownLevelOf(f, v2, opinion)) return false;
  return !file.ignored[keyOf(f)] && !file.dismissed[keyOf(f)];
}

// SRS-24 FR-9.7: on each screen one fault is one card. Only the shown entries merge, so a hidden host takes nothing.
// A not-confirmed entry (FR-6.6) and a current one never merge: an old opinion must not speak as current.
function opinionCards(entries) {
  const screens = new Map();
  for (const e of entries) screens.set(e.screenId, [...(screens.get(e.screenId) ?? []), e]);
  const gone = new Set();
  const hostOf = new Map(); // host entry -> the `main_action` entry whose words its card takes
  const also = new Map(); // the `uneven` entry -> what else was seen at its part
  const isProblem = (e) => e.outcome === 'breaker' || e.outcome === 'perceptual';
  for (const list of screens.values()) {
    const merged = [true, false].flatMap((old) => mergeProblems(list.filter((e) => !!e.unconfirmed === old), (e) => e.question, isProblem).merged);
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

export function buildView(lint, file, v2, opinion = emptyOpinionList()) {
  // a result from before the Lint type was switched off is not refreshed, so it is not shown
  const result = typeOn(v2, 'lint') ? lint.result : null;
  const findings = result?.findings ?? [];
  const visible = findings.filter((f) => isVisible(f, v2, file, opinion))
    .map((f) => {
      const impact = impactOfKey(opinion, f.key); // SRS-24 FR-4.7, FR-4.8: only when it is known
      return { ...f, shownLevel: shownLevelOf(f, v2, opinion), ...(opinion.confirmed[f.key] ? { confirmed: true } : {}), ...(impact ? { impact } : {}) };
    });
  // FR-6.5, FR-6.6: the Opinion findings of the page on screen; they are about whole screens, so a selection keeps them
  const page = opinion.pageId ?? result?.scope.pageId ?? null;
  const onPage = (e) => page === null || e.pageId === null || e.pageId === page;
  const judged = opinionCards(Object.values(opinion.items)
    .filter((e) => onPage(e) && !file.ignored[e.ignoreKey] && !file.dismissed[e.key] && routeShow(v2, e.rule, e.level)));
  // SRS-24 FR-9.5, FR-9.13: what was seen, above the findings, while the list shows Opinion findings at all
  const info = showWanted(v2, 'opinion') ? Object.values(opinion.info ?? {}).filter(onPage) : [];
  // SRS-24 FR-4.6: within one level the High impacts come first; the others keep their order
  const byImpact = (cards, levelOf) => highFirst(cards, levelOf, (c) => c.impact === 'high');
  // FR-6.6: then the not-confirmed cards go last, whatever their impact (lint cards never have the field)
  const oldLast = (cards, levelOf) => highFirst(cards, levelOf, (c) => !c.unconfirmed);
  const section = (level) => oldLast(byImpact([...visible.filter((f) => f.shownLevel === level), ...judged.filter((f) => f.level === level)], () => level), () => level);
  const issues = section('issue');
  const warnings = section('warning');
  const hints = section('hint');
  const ignored = [
    ...findings.filter((f) => file.ignored[f.key]).map((f) => ({ ...f, ignoredReason: file.ignored[f.key].reason })),
    ...Object.entries(file.ignored).flatMap(([key, rec]) => {
      const card = ignoredOpinionCard(key, rec);
      return card ? [{ ...card, ignoredReason: rec.reason }] : [];
    }),
  ];
  const dismissed = findings.filter((f) => file.dismissed[f.key]).map((f) => ({ ...f, dismissReason: file.dismissed[f.key].reason }));
  // SRS-16 FR-9.5: a dismissed judgement of its own (J:<question>) is no lint finding; it is listed so Restore works
  const listed = new Set(dismissed.map((f) => f.key));
  for (const [key, d] of Object.entries(file.dismissed)) {
    if (listed.has(key) || typeof d.rule !== 'string' || !d.rule.startsWith('J:')) continue;
    // FR-6.2: the stored label holds the model's numbers, so the rule's summary is shown (the card adds the full stop)
    const rule = ruleById(d.rule);
    // the screen's name is stored apart from the label; a dismissal stored before that has none
    const path = typeof d.screen === 'string' ? [d.screen] : [];
    dismissed.push({ key, rule: d.rule, name: rule?.name, level: 'judge', message: rule?.summary.replace(/\.$/, '') ?? 'A judgement of the design judge', owner: { path }, shapes: [], dismissReason: d.reason, judge: true });
  }
  const counts = { issues: issues.length, warnings: warnings.length, hints: hints.length };
  if (!result) return { visible, issues, warnings, hints, ignored, dismissed, counts, scopeLine: '', tree: [], loose: oldLast(judged, (f) => f.level), info };

  const inScope = result.units.filter((u) => u.inScope).length;
  const where = result.scope.kind === 'selection'
    ? `In the selection${result.selectionTotal > MAX_SELECTION_IDS ? ' (first 50)' : ''}`
    : `On page ${result.scope.pageName ?? ''}`.trim();
  const scopeLine = `${where}: ${inScope} ${inScope === 1 ? 'unit' : 'units'}, ${result.checked} ${result.checked === 1 ? 'shape' : 'shapes'}`;

  // the unit tree (FR-5.2a): owned and below recomputed over what is visible
  const byId = new Map(result.units.map((u) => [u.id, { ...u, owned: { warnings: 0, hints: 0 }, below: { warnings: 0, hints: 0 }, findings: [] }]));
  const loose = []; // Opinion findings of screens that are no unit of the tree
  for (const f of [...visible, ...judged]) {
    const u = byId.get(f.owner?.id);
    if (!u) {
      if (f.opinion) loose.push(f);
      continue;
    }
    const k = (f.shownLevel ?? f.level) === 'hint' ? 'hints' : 'warnings'; // an Issue counts with the warnings here
    u.owned[k] += 1;
    u.findings.push(f);
    for (let p = byId.get(u.parentId); p; p = byId.get(p.parentId)) p.below[k] += 1;
  }
  const levelOf = (f) => f.shownLevel ?? f.level;
  for (const u of byId.values()) u.findings = oldLast(byImpact(u.findings, levelOf), levelOf);
  const tree = [...byId.values()].filter((u) => u.owned.warnings + u.owned.hints + u.below.warnings + u.below.hints > 0);
  return { visible, issues, warnings, hints, ignored, dismissed, counts, scopeLine, tree, loose: oldLast(loose, (f) => f.level), info };
}

// The view depends on the result object only, so a status flip (checking, idle) rebuilds nothing.
const $beautyResult = computed($beautyLint, (l) => l.result);
export const $beautyView = computed([$beautyResult, $beautyFile, $guardrailsV2, $opinionList],
  (result, file, v2, opinion) => buildView({ result }, file, v2, opinion));

// ---------------------------------------------------------------- persistence and the log
const toIgnoredArr = (m) => Object.entries(m).map(([k, v]) => [k, v.rule, v.level, v.reason, v.at, ...(typeof v.label === 'string' ? [v.label] : [])]);
const toDismissedArr = (m) => Object.entries(m).map(([k, v]) => [k, v.rule, v.level, v.reason, v.agentId, v.at,
  ...(typeof v.label === 'string' || typeof v.screen === 'string' ? [v.label ?? null] : []), ...(typeof v.screen === 'string' ? [v.screen] : [])]);

function trimMap(m, cap) {
  const keys = Object.keys(m);
  if (keys.length <= cap) return m;
  const out = { ...m };
  for (const k of keys.slice(0, keys.length - cap)) delete out[k];
  return out;
}

function publishLogView() {
  $beautyLogView.set({ file: fileCounts, total: totalCounts, scores: scores.length });
}

function persist() {
  const { fileId } = $beautyFile.get();
  publishLogView();
  if (!fileId) return;
  const r = saveFile(fileId, {
    ignored: toIgnoredArr($beautyFile.get().ignored),
    dismissed: toDismissedArr($beautyFile.get().dismissed),
    seen,
    counts: fileCounts,
    scores,
  });
  saveTotals(totalCounts);
  const failed = !r.ok;
  if ($beautyFile.get().saveFailed !== failed) $beautyFile.set({ ...$beautyFile.get(), saveFailed: failed });
}

function count(rule, level, field, n = 1) {
  fileCounts = bump(fileCounts, rule, level, field, n);
  totalCounts = bump(totalCounts, rule, level, field, n);
}

function loadForFile(fileId) {
  const s = loadFile(fileId);
  const ignored = {};
  for (const [key, rule, level, reason, at, label] of s.ignored) ignored[key] = { rule, level, reason, at, ...(typeof label === 'string' ? { label } : {}) };
  const dismissed = {};
  for (const [key, rule, level, reason, agentId, at, label, screen] of s.dismissed) {
    dismissed[key] = { rule, level, reason, agentId, at, ...(typeof label === 'string' ? { label } : {}), ...(typeof screen === 'string' ? { screen } : {}) };
  }
  seen = s.seen;
  fileCounts = s.counts;
  scores = s.scores;
  totalCounts = loadTotals();
  $beautyFile.set({ fileId: fileId ?? null, ignored, dismissed, saveFailed: false });
  publishLogView();
}

const hiddenKeys = () => new Set([...Object.keys($beautyFile.get().ignored), ...Object.keys($beautyFile.get().dismissed)]);

function updateLog(prev, next) {
  const file = $beautyFile.get();
  const v2 = $guardrailsV2.get();
  const turn = turnProbe();
  const diff = diffForLog({
    prev, next, seen, hidden: hiddenKeys(), pendingAgent: turn ? [] : pendingAgent,
    visible: (f) => isVisible(f, v2, file, $opinionList.get()),
  });
  for (const f of diff.shown) count(f.rule, f.level, 'shown');
  for (const f of diff.fixed) count(f.rule, f.level, 'fixed');
  for (const f of diff.fixedByAgent) count(f.rule, f.level, 'fixedByAgent');
  const prevSeen = seen;
  seen = diff.seen.length > CAPS.seen ? diff.seen.slice(diff.seen.length - CAPS.seen) : diff.seen;
  if (!turn) pendingAgent = [];

  const entries = next.units.filter((u) => u.scores && Object.keys(u.scores).length).map((u) => [u.role, u.scores]);
  let scoresChanged = false;
  if (entries.length && JSON.stringify(scores[scores.length - 1]?.[1]) !== JSON.stringify(entries)) {
    scores = [...scores, [Date.now(), entries]].slice(-CAPS.lints);
    scoresChanged = true;
  }
  // an unchanged lint writes nothing
  if (diff.shown.length || diff.fixed.length || diff.fixedByAgent.length || scoresChanged || seen.length !== prevSeen.length) persist();
}

// ---------------------------------------------------------------- Opinion findings (SRS-24 FR-6.6)
function setOpinionList(next) {
  if (next !== $opinionList.get()) $opinionList.set(next);
}

function forgetOpinions() {
  lastEditAt = 0;
  opinionEpoch += 1;
  $opinionList.set(emptyOpinionList());
}

function noteEdit() {
  lastEditAt = Date.now();
  setOpinionList(markStale($opinionList.get()));
}

/** Is the file a run started on still the open one? */
export const opinionRunCurrent = (target) => !target || (target.epoch === opinionEpoch && target.fileId === $beautyFile.get().fileId);

/** FR-6.6: the file and page a run starts on; recordOpinionRun takes it back. */
export function opinionRunTarget() {
  return { epoch: opinionEpoch, fileId: $beautyFile.get().fileId, pageId: $opinionList.get().pageId ?? $beautyLint.get().result?.scope.pageId ?? null };
}

/**
 * A finished judge run of one screen feeds the list; `startedAt` tells whether the design changed meanwhile. Nothing
 * is recorded when the file of `target` was left. `target.pageId` stands in when the run's lint gave no page.
 * Never throws.
 */
export function recordOpinionRun({ run, screen, pageId = null, fingerprint, startedAt, target = null }) {
  try {
    // the epoch covers a `filechange` that arrived before the file id changed
    if (!opinionRunCurrent(target)) return;
    const prev = $opinionList.get();
    const next = mergeRun(prev, run, { screen, pageId: pageId ?? target?.pageId ?? null, fingerprint, at: Date.now(), stale: lastEditAt >= startedAt });
    if (next === prev) return;
    $opinionList.set(next);
    const v2 = $guardrailsV2.get();
    const file = $beautyFile.get();
    let shown = 0;
    for (const e of Object.values(next.items)) {
      if (prev.items[e.id] || file.ignored[e.ignoreKey] || file.dismissed[e.key] || !routeShow(v2, e.rule, e.level)) continue;
      count(e.rule, 'judge', 'shown');
      shown += 1;
    }
    if (shown) persist();
  } catch { /* the list never breaks a run */ }
}

// ---------------------------------------------------------------- triggers and runs
const standalone = () => isStandaloneMode;
const setLint = (patch) => $beautyLint.set({ ...$beautyLint.get(), ...patch });

function presentIds() {
  const ids = new Set();
  for (const f of lastGood?.findings ?? []) for (const id of findingShapeIds(f)) ids.add(id);
  for (const f of pendingAgent) for (const id of findingShapeIds(f)) ids.add(id);
  return [...ids].slice(0, MAX_PRESENT);
}

function scopePayload() {
  return userScope.kind === 'selection' ? { shapeIds: userScope.ids.slice(0, MAX_SELECTION_IDS) } : { scope: 'page' };
}

function clearTimer() {
  if (timer !== null) { clearTimeout(timer); timer = null; }
}

/** FR-6.1, FR-6.2: one lint per burst of changes, 800 ms after the last, never during a turn. */
export function triggerLint() {
  if (standalone()) return;
  // FR-6.5: Lint is on and some lint rule is on in some column (the activity counts need the lint too)
  if (!lintWanted($guardrailsV2.get())) return;
  clearTimer();
  if (turnProbe()) {
    setLint({ status: 'waiting' });
    return;
  }
  timer = setTimeout(() => { timer = null; run(); }, BURST_MS);
}

const withTimeout = (p, ms) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('The lint took too long')), ms);
  p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
});

function sameFindings(a, b) {
  return a.signature === b.signature;
}

function signatureOf(result) {
  return [result.scope.kind, result.scope.pageId, (result.scope.shapeIds ?? []).join(','), result.checked, result.truncated, result.findings.map((f) => f.key).join(',')].join('|');
}

async function run() {
  if (standalone() || !lintWanted($guardrailsV2.get())) return; // a switch may have turned the lint off since the trigger
  if (turnProbe()) { setLint({ status: 'waiting' }); return; }
  const requestId = (globalThis.crypto?.randomUUID?.() ?? `r${++seq}`);
  latestRequestId = requestId;
  setLint({ status: 'checking', notice: null });
  const scopeAtStart = userScope;
  let reply;
  try {
    reply = await withTimeout(
      runner({ requestId, ...scopePayload(), rules: lintRuleIds($guardrailsV2.get()), present: presentIds() }, { send: transport }),
      LINT_TIMEOUT_MS,
    );
  } catch (err) {
    if (requestId !== latestRequestId) return;
    if (/No shape found/i.test(String(err?.message)) && scopeAtStart.kind === 'selection') {
      userScope = { kind: 'page' };
      return run();
    }
    const had = !!$beautyLint.get().result;
    setLint({ status: 'failed', old: had });
    return;
  }
  if (requestId !== latestRequestId || reply?.requestId !== requestId) return;
  if (turnProbe()) { setLint({ status: 'waiting' }); return; }

  const result = {
    ...reply,
    at: Date.now(),
    scope: { kind: scopeAtStart.kind, pageId: reply.scope?.pageId ?? null, pageName: reply.scope?.pageName ?? '', shapeIds: scopeAtStart.kind === 'selection' ? scopeAtStart.ids.slice(0, MAX_SELECTION_IDS) : [] },
    selectionTotal: scopeAtStart.kind === 'selection' ? scopeAtStart.total : 0,
  };
  result.signature = signatureOf(result);
  setOpinionList(pruneConfirmed($opinionList.get(), result)); // FR-6.7
  const current = $beautyLint.get();
  if (current.result && sameFindings(current.result, result)) {
    // the same findings: keep the same result object, so nothing re-renders (S-2)
    if (current.status !== 'idle' || current.old || current.notice) setLint({ status: 'idle', old: false, notice: null });
  } else {
    setLint({ status: 'idle', result, old: false, notice: null });
  }
  updateLog(lastGood, current.result && sameFindings(current.result, result) ? current.result : result);
  lastGood = $beautyLint.get().result;
}

/** FR-6.3: Check again. Allowed during a turn (FR-6.2 stops only the automatic lint). */
export async function checkAgain() {
  clearTimer();
  await run();
}

/**
 * A lint for a tool or the review round. Own request id, never written to the row (FR-6.2).
 * `withTree` (SRS-16): the reply also holds the lint tree.
 * @returns the lint payload; throws when the lint fails
 */
export async function lintNow({ scope, shapeIds, rules, readBudgetMs, waitMs, timeoutMs = LINT_TIMEOUT_MS, present, withTree = false } = {}) {
  const requestId = globalThis.crypto?.randomUUID?.() ?? `n${++seq}`;
  const reply = await withTimeout(
    runner({ requestId, scope, shapeIds, rules: rules ?? lintRuleIds($guardrailsV2.get()), readBudgetMs, waitMs, present, ...(withTree ? { withTree: true } : {}) }, { send: transport }),
    timeoutMs,
  );
  if (reply?.requestId !== requestId) throw new Error('The lint answered another request');
  return reply;
}

// ---------------------------------------------------------------- selection, pages, events
function onSelection(sel) {
  const ids = (sel.shapes ?? []).map((s) => s.id);
  // Show's own selection, or a normalised form of it (Penpot may add or drop parents or children)
  if (showKey !== null && ids.length) {
    const shown = new Set(showKey.split(','));
    const mine = new Set(ids);
    // only the first selection message after Show is its echo; a later one is the user's
    const echo = ids.every((id) => shown.has(id)) || [...shown].every((id) => mine.has(id));
    showKey = null;
    if (echo) return;
  }
  showKey = null;
  userScope = sel.total > 0 && ids.length ? { kind: 'selection', ids, total: sel.total } : { kind: 'page' };
  triggerLint();
}

function onPage(payload) {
  setOpinionList({ ...$opinionList.get(), pageId: payload?.pageId ?? null }); // the entries stay, for their own page
  showKey = null;
  userScope = { kind: 'page' };
  lastGood = null;
  setLint({ result: null, old: false });
  triggerLint();
}

function onWindowMessage(event) {
  if (!isFromPluginHost(event)) return;
  const { type, payload } = event.data ?? {};
  if (type === PluginMessageType.PAGE_CHANGE) onPage(payload);
  else if (type === CONTENT_SAVE) { noteEdit(); triggerLint(); }
  else if (type === PluginMessageType.FILE_CHANGE) {
    if (payload?.event === 'contentrollback' || payload?.event === 'restore') { noteEdit(); triggerLint(); }
    else if (payload?.event === 'filechange') {
      forgetOpinions();
      lastGood = null;
      setLint({ result: null, old: false, status: 'idle' });
    }
  }
}

/** Called from Footer. Idempotent; a no-op in standalone mode. */
export function initBeautyLint() {
  if (initialised || standalone() || typeof window === 'undefined') return;
  initialised = true;
  loadForFile($fileSkills.get().fileId);
  // FR-5.7: the Analyse button, unless a test or another part set its own analyser
  if (!analyser) setBoardAnalyser(createBoardAnalyser({ send: (...a) => transport(...a) }));
  let wasStreaming = !!$streamingMessage.get()?.isStreaming;
  let prevRules = lintRuleIds($guardrailsV2.get()).join(',');
  unsubscribers = [
    $fileSkills.listen((fs) => {
      if (fs.fileId !== $beautyFile.get().fileId) {
        forgetOpinions();
        loadForFile(fs.fileId);
        lastGood = null;
        setLint({ result: null, old: false });
        triggerLint();
      }
    }),
    $canvasSelection.listen(onSelection),
    $streamingMessage.listen((m) => {
      const now = !!m?.isStreaming;
      if (now && !wasStreaming) { clearTimer(); setLint({ status: 'waiting' }); }
      else if (!now && wasStreaming) triggerLint();
      wasStreaming = now;
    }),
    $guardrailsV2.listen((v2) => {
      const sig = lintRuleIds(v2).join(',');
      if (sig !== prevRules) { prevRules = sig; triggerLint(); }
    }),
  ];
  window.addEventListener('message', onWindowMessage);
  unsubscribers.push(() => window.removeEventListener('message', onWindowMessage));
  triggerLint();
}

// ---------------------------------------------------------------- Show (FR-5.3)
/** The shapes Show selects: the finding's shapes and its container. */
export async function showFinding(f) {
  const screen = findingShapeIds(f);
  let notFound = false;
  const focus = async (ids) => {
    showKey = [...ids].sort().join(',');
    try {
      const res = await transport(ClientQueryType.FOCUS_SHAPES, { shapeIds: ids, select: true, zoom: true, fromPanel: true });
      notFound = !res?.success && String(res?.message ?? '').startsWith('Shapes not found');
      return !!res?.success;
    } catch {
      notFound = false;
      return false;
    }
  };
  count(f.rule, f.opinion ? 'judge' : f.level, 'opened');
  persist();
  // SRS-24 FR-6.5: the place when it is known, else the screen; a place that is gone falls back to the screen
  const place = f.place?.id;
  let ok = await focus(place ? [place] : screen);
  if (!ok && place && notFound) {
    ok = await focus(screen);
    if (ok) setLint({ notice: 'That part is no longer there. Showing the screen.' });
  }
  if (!ok) {
    showKey = null;
    setLint({ notice: "Couldn't show these shapes. They may have been deleted." });
    triggerLint();
  }
  return ok;
}

// ---------------------------------------------------------------- Ignore (FR-7)
export function ignoreFinding(f, reason) {
  const why = reason === 'hide' ? 'hide' : 'not-a-problem';
  const file = $beautyFile.get();
  // SRS-24 FR-6.5: an Opinion card is remembered by screen and question, with the screen's name for the list
  const key = f.ignoreKey ?? f.key;
  if (file.ignored[key]) return;
  const record = { rule: f.rule, level: f.level, reason: why, at: Date.now(), ...(f.opinion ? { label: f.owner.name } : {}) };
  const ignored = trimMap({ ...file.ignored, [key]: record }, CAPS.ignored);
  $beautyFile.set({ ...file, ignored });
  count(f.rule, f.opinion ? 'judge' : f.level, why === 'hide' ? 'ignoredHide' : 'ignoredNotProblem');
  persist();
}

export function restoreIgnored(key) {
  const file = $beautyFile.get();
  if (!file.ignored[key]) return;
  const ignored = { ...file.ignored };
  delete ignored[key];
  $beautyFile.set({ ...file, ignored });
  persist();
}

// ---------------------------------------------------------------- suggestions given (FR-21.9, FR-22)
// asNote (SRS-16 R-2): a judgement about a maths finding. The key can be dismissed, but it does not
// count as "given in this message" for the no-resend rule of the maths block.
export function recordGiven(conversationId, findings, { agentId = null, asNote = false } = {}) {
  const conv = conversationId ?? 'none';
  const known = (given[conv] = given[conv] ?? {});
  for (const f of findings) {
    if (!asNote) givenMessage.add(f.key);
    const prior = known[f.key];
    if (prior && !(prior.note && !asNote)) continue;
    // SRS-16: own judgements (level judge) and notes are given for dismissal only; they are not SRS-15
    // suggestions to judge later, so they neither enter pendingAgent nor count as suggested (notes).
    // A note that is later given for real (the maths block) is counted and judged then.
    if (prior) delete prior.note;
    else {
      known[f.key] = {
        rule: f.rule, level: f.level, shapeIds: findingShapeIds(f), at: Date.now(), agentId,
        ...(typeof f.label === 'string' ? { label: cleanLine(f.label).slice(0, 160) } : {}),
        ...(typeof f.screen === 'string' ? { screen: cleanLine(f.screen).slice(0, 160) } : {}),
        ...(asNote ? { note: true } : {}),
      };
    }
    if (asNote) continue;
    count(f.rule, f.level, 'suggested');
    if (f.level !== 'judge') pendingAgent = [...pendingAgent.filter((p) => p.key !== f.key), f].slice(-MAX_PRESENT);
  }
  persist();
}

export const wasGiven = (conversationId, key) => !!given[conversationId ?? 'none']?.[key];
export const givenThisMessage = () => [...givenMessage];
export function resetGivenForMessage() { givenMessage = new Set(); }

/** FR-22.1: the agent says a suggestion is not a problem. Only keys given in this conversation. */
export function dismissSuggestion({ key, reason, conversationId, agentId = null }) {
  const entry = given[conversationId ?? 'none']?.[key];
  if (!entry) {
    return { ok: false, error: 'unknown-key', message: `Unknown key "${cleanLine(String(key)).slice(0, 20)}". Only keys from a <beauty-suggestions> or <beauty-judgements> block given in this conversation can be dismissed.` };
  }
  const file = $beautyFile.get();
  if (file.dismissed[key]) return { ok: true };
  const clean = cleanLine(reason).slice(0, 200);
  const dismissed = trimMap({ ...file.dismissed, [key]: { rule: entry.rule, level: entry.level, reason: clean, agentId, at: Date.now(), ...(entry.label ? { label: entry.label } : {}), ...(entry.screen ? { screen: entry.screen } : {}) } }, CAPS.dismissed);
  $beautyFile.set({ ...file, dismissed });
  count(entry.rule, entry.level, 'dismissedByAgent');
  persist();
  return { ok: true };
}

/** FR-22.2, FR-22.3: the user puts a dismissed finding back. */
export function restoreDismissed(key) {
  const file = $beautyFile.get();
  const d = file.dismissed[key];
  if (!d) return;
  const dismissed = { ...file.dismissed };
  delete dismissed[key];
  $beautyFile.set({ ...file, dismissed });
  count(d.rule, d.level, 'restoredByUser');
  persist();
}

/** FR-8.2 Reset: counts, seen keys and unit scores of every file. Ignores and dismissals stay. */
export function resetLog() {
  clearLog();
  fileCounts = {}; totalCounts = {}; seen = []; scores = [];
  publishLogView();
}

/** SRS-16 FR-12.3: add judge counts ([[rule, field, n]]) to this file's and the total log. Level judge. Never throws. */
export function countJudge(entries) {
  try {
    let any = false;
    for (const e of Array.isArray(entries) ? entries : []) {
      const [rule, field, n] = Array.isArray(e) ? e : [];
      if (!isJudgeRuleId(rule) || !ALL_FIELDS.includes(field) || !Number.isInteger(n) || n <= 0) continue;
      count(rule, 'judge', field, n);
      any = true;
    }
    if (any) persist();
  } catch { /* the log never breaks a run */ }
}

/** SRS-24 FR-8.1: add impact counts ([[rule, level, field, n]]) of lint rules. Never throws. */
export function countImpact(entries) {
  try {
    let any = false;
    for (const e of Array.isArray(entries) ? entries : []) {
      const [rule, level, field, n] = Array.isArray(e) ? e : [];
      if (typeof rule !== 'string' || isJudgeRuleId(rule) || !IMPACT_FIELDS.includes(field) || !Number.isInteger(n) || n <= 0) continue;
      count(rule, level, field, n);
      any = true;
    }
    if (any) persist();
  } catch { /* the log never breaks a run */ }
}

/** SRS-24 FR-4.7: the impact that is kept for a lint finding, or null. */
export const impactOfFinding = (f) => impactOfKey($opinionList.get(), f?.key);

// ---------------------------------------------------------------- Analyse (FR-5.7)
export async function analyseUnit(unit) {
  if (!analyser) return;
  const set = (v) => $beautyAnalysis.set({ ...$beautyAnalysis.get(), [unit.id]: v });
  set({ status: 'running' });
  try {
    const report = await analyser({ id: unit.id, name: unit.name, role: unit.role });
    set({ status: 'done', report });
  } catch (err) {
    set({ status: 'failed', error: err instanceof Error ? err.message : String(err) });
  }
}

// ---------------------------------------------------------------- tests
export function __resetBeautyLint() {
  clearTimer();
  for (const u of unsubscribers) u();
  unsubscribers = [];
  initialised = false;
  runner = defaultRunLint;
  transport = sendMessageToPlugin;
  turnProbe = () => !!$streamingMessage.get()?.isStreaming;
  contextProvider = null;
  analyser = null;
  latestRequestId = null;
  userScope = { kind: 'page' };
  showKey = null;
  lastGood = null;
  fileCounts = {}; totalCounts = {}; seen = []; scores = [];
  pendingAgent = []; given = {}; givenMessage = new Set();
  forgetOpinions();
  $beautyLint.set({ status: 'idle', result: null, old: false, notice: null });
  $beautyFile.set({ fileId: null, ignored: {}, dismissed: {}, saveFailed: false });
  $beautyAnalysis.set({});
  $beautyLogView.set({ file: {}, total: {}, scores: 0 });
}

/** Tests: reads the file state again from storage, as after a reload. */
export function __reloadBeautyFile(fileId) {
  loadForFile(fileId);
}

export { mergeCounts, C_FIELDS };
