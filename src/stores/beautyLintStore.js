// SRS-15 FR-5 to FR-8, FR-22: the beauty check as the panel sees it. It decides when to lint
// (FR-6), keeps the result the row shows, Ignore (FR-7), the log (FR-8), and the suggestions the
// agent was given or dismissed (FR-22). SRS-24 FR-6.5 to FR-6.7: it also keeps the Opinion findings (memory only), which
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
import { $healthTurn } from '@/stores/healthTurnStore';
import { isFromPluginHost } from '@/utils/messageSource';
import { CONTENT_SAVE } from '@/utils/beautyEvents';
import { $guardrailsV2 } from '@/stores/settingsStore';
import { routeShow, lintLevel, lintWanted, lintRuleIds } from '@/utils/guardrailRouting';
import { typeOn } from '@/utils/guardrailSettings';
import { emptyOpinionList, mergeRun, markStale, pruneConfirmed, impactOfKey } from '@/utils/opinionList';
import { highFirst } from '@/utils/judgeImpact';
import { $canvasSelection } from '@/stores/canvasSelectionStore';
import { $fileSkills } from '@/stores/fileSkillsStore';
import { $streamingMessage } from '@/stores/streamingMessageStore';
import { bump, diffForLog, mergeCounts, C_FIELDS, ALL_FIELDS } from '@/stores/beautyLog';
import { isJudgeRuleId, IMPACT_FIELDS } from '@/utils/judgeLog';
import { loadFile, saveFile, loadTotals, saveTotals, clearLog, CAPS } from '@/stores/beautyStorage';
import { cleanLine, findingShapeIds } from '@/utils/beautySuggestions';
import { PAGE } from '@/assets/reviewTexts';
import { createBoardAnalyser } from '@/utils/boardAnalysis';
import { forgetLibraries, indexForReuse, refreshLibraryLists, recheckLibraries, reuseDeps, watchReuseIndex } from '@/stores/reuseSource';
import { configureMains, mainsForReuse, readMains, resetMains } from '@/stores/reuseMainsStore';
import { assetLabel, effectiveIgnored, groupIgnoreKey, ignoredGroupsOnPage } from '@/utils/reuseIgnore';

export const BURST_MS = 800;
export const FIX_TIMEOUT_MS = 10000;
export const LINT_TIMEOUT_MS = 2000;
// SRS-15 NFR-2: the row's own lint reads longer than a tool's, so that large pages are measured
export const ROW_READ_MS = 1600;
export const ROW_TIMEOUT_MS = 4000;
const MAX_PRESENT = 500;
const MAX_SELECTION_IDS = 50;

// ---------------------------------------------------------------- atoms
export const $beautyLint = atom({ status: 'idle', result: null, old: false, notice: null, scope: 'page' });
export const $beautyFile = atom({ fileId: null, ignored: {}, dismissed: {}, saveFailed: false });
export const $beautyAnalysis = atom({});
export const $beautyLogView = atom({ file: {}, total: {}, scores: 0 });
export const $opinionList = atom(emptyOpinionList()); // SRS-24 FR-6.6: memory only, gone when the file is closed
// SRS-24 FR-10.7: `epoch` is raised when another file is opened, `lastEditAt` is the time of the last change of the
// design that the panel heard of (0: none in this file)
export const $designWatch = atom({ epoch: 0, lastEditAt: 0 });
export const $beautyPage = atom({ pageId: null, name: '' }); // SRS-24 FR-11.2: the page PAGE_CHANGE named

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

/** Keys of the findings of the last check that the list does not show because the user hid their level. */
export function levelHiddenKeys() {
  const result = $beautyLint.get().result;
  const found = [...(result?.findings ?? []), ...(result?.cut ?? [])];
  return found.filter((f) => !shownLevelOf(f, $guardrailsV2.get(), $opinionList.get())).map(keyOf);
}

function isVisible(f, v2, file, opinion) {
  if (!shownLevelOf(f, v2, opinion)) return false;
  return !file.ignored[keyOf(f)] && !file.dismissed[keyOf(f)];
}

export function buildView(lint, file, v2, opinion = emptyOpinionList(), healthFound = []) {
  // a result from before the Lint type was switched off is not refreshed, so it is not shown
  const result = typeOn(v2, 'lint') ? lint.result : null;
  const findings = result?.findings ?? [];
  const pageId = result?.scope.pageId;
  // SRS-26 FR-4.5: what a group entry of this page hides counts as ignored everywhere below
  const hidden = { ...file, ignored: effectiveIgnored(file.ignored, [...findings, ...(result?.cut ?? [])], pageId) };
  const visible = findings.filter((f) => isVisible(f, v2, hidden, opinion))
    .map((f) => {
      const capped = result.reuseCapped && f.asset && (!result.cut || result.cut.some((c) => c.rule === f.rule && c.level === f.level)) ? { capped: true } : {};
      const impact = impactOfKey(opinion, f.key); // SRS-24 FR-4.7, FR-4.8: only when it is known
      return { ...f, ...capped, shownLevel: shownLevelOf(f, v2, opinion), ...(opinion.confirmed[f.key] ? { confirmed: true } : {}), ...(impact ? { impact } : {}) };
    });
  // SRS-24 FR-4.6: within one level the High impacts come first; the others keep their order
  const byImpact = (cards) => highFirst(cards, () => '', (c) => c.impact === 'high');
  const section = (level) => byImpact(visible.filter((f) => f.shownLevel === level));
  const issues = section('issue');
  const warnings = section('warning');
  const hints = section('hint');
  // SRS-24 FR-11.1: measured findings only; what an AI review said is on its card, ignored and dismissed ones too
  const shownInSystem = healthFound.filter((f) => routeShow(v2, f.rule, f.level));
  const ignored = [...findings, ...shownInSystem].filter((f) => file.ignored[f.key]).map((f) => ({ ...f, ignoredReason: file.ignored[f.key].reason }));
  const ignoredGroups = result ? ignoredGroupsOnPage(file.ignored, findings, pageId) : [];
  // SRS-25 FR-4.8: about the file, not the page, so they are apart and in none of the counts
  const inSystem = shownInSystem.filter((f) => !file.ignored[f.key]);
  const open = inSystem.filter((f) => !file.dismissed[f.key]);
  const health = { warnings: open.filter((f) => f.level === 'warning'), hints: open.filter((f) => f.level === 'hint') };
  const dismissed = [...findings, ...inSystem].filter((f) => file.dismissed[f.key]).map((f) => ({ ...f, dismissReason: file.dismissed[f.key].reason }));
  const counts = { issues: issues.length, warnings: warnings.length, hints: hints.length };
  // FR-11.3: what the list says it covers is made from these (reviewTexts.scopeText)
  const scope = {
    hasResult: !!result,
    kind: result?.scope.kind ?? 'page',
    pageName: result?.scope.pageName ?? '',
    truncated: result?.truncated ? (result.truncatedReason === 'cap' ? 'cap' : 'time') : null,
    // SRS-15 FR-5.1: of the cut findings, only those the list would show count
    dropped: result?.cut ? result.cut.filter((f) => isVisible(f, v2, hidden, opinion)).length : result?.dropped ?? 0,
    selectionTotal: result?.selectionTotal ?? 0,
  };
  if (!result) return { visible, issues, warnings, hints, ignored, ignoredGroups, dismissed, counts, scope, health, tree: [] };

  // the unit tree (FR-5.2a): owned and below recomputed over what is visible
  const byId = new Map(result.units.map((u) => [u.id, { ...u, owned: { warnings: 0, hints: 0 }, below: { warnings: 0, hints: 0 }, findings: [] }]));
  for (const f of visible) {
    const u = byId.get(f.owner?.id);
    if (!u) continue;
    const k = f.shownLevel === 'hint' ? 'hints' : 'warnings'; // an Issue counts with the warnings here
    u.owned[k] += 1;
    u.findings.push(f);
    for (let p = byId.get(u.parentId); p; p = byId.get(p.parentId)) p.below[k] += 1;
  }
  for (const u of byId.values()) u.findings = byImpact(u.findings);
  const tree = [...byId.values()].filter((u) => u.owned.warnings + u.owned.hints + u.below.warnings + u.below.hints > 0);
  return { visible, issues, warnings, hints, ignored, ignoredGroups, dismissed, counts, scope, health, tree };
}

// The view depends on the result object only, so a status flip (checking, idle) rebuilds nothing.
const $beautyResult = computed($beautyLint, (l) => l.result);
export const $beautyView = computed([$beautyResult, $beautyFile, $guardrailsV2, $opinionList, $healthTurn],
  (result, file, v2, opinion, turn) => buildView({ result }, file, v2, opinion, turn.findings));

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
  const stored = $beautyFile.get();
  // what a group entry hides left the list by the user's choice, so it is not counted as fixed
  const file = { ...stored, ignored: effectiveIgnored(stored.ignored, [...(prev?.findings ?? []), ...next.findings], next.scope.pageId) };
  const v2 = $guardrailsV2.get();
  const turn = turnProbe();
  const diff = diffForLog({
    prev, next, seen, hidden: new Set([...hiddenKeys(), ...Object.keys(file.ignored)]), pendingAgent: turn ? [] : pendingAgent,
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

// `keepEdit`: the file is only now known, it is not another one, so what was edited stays edited (SRS-24 FR-10.7)
function forgetOpinions({ keepEdit = false } = {}) {
  const { epoch, lastEditAt } = $designWatch.get();
  $designWatch.set({ epoch: epoch + 1, lastEditAt: keepEdit ? lastEditAt : 0 });
  $beautyPage.set({ pageId: null, name: '' });
  $opinionList.set(emptyOpinionList());
}

function noteEdit() {
  $designWatch.set({ ...$designWatch.get(), lastEditAt: Date.now() });
  setOpinionList(markStale($opinionList.get()));
}

/** Is the file a run started on still the open one? */
export const opinionRunCurrent = (target) => !target || (target.epoch === $designWatch.get().epoch && target.fileId === $beautyFile.get().fileId);

/** FR-6.6: the file and page a run starts on; recordOpinionRun takes it back. */
export function opinionRunTarget() {
  return { epoch: $designWatch.get().epoch, fileId: $beautyFile.get().fileId, pageId: $opinionList.get().pageId ?? $beautyLint.get().result?.scope.pageId ?? null };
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
    const next = mergeRun(prev, run, { screen, pageId: pageId ?? target?.pageId ?? null, fingerprint, at: Date.now(), stale: $designWatch.get().lastEditAt >= startedAt });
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

/** SRS-26: what R-1 compares with; what the user's group entries hide does not use up its limit (FR-4.5, FR-1.6). */
function lintReuse({ readLibraries = true } = {}) {
  const deps = reuseDeps();
  return { ...deps, needsLibraries: deps.needsLibraries && readLibraries, ignored: $beautyFile.get().ignored, mains: mainsForReuse(), startMains: (localId) => { readMains({ localId }); } };
}

function signatureOf(result) {
  return [result.scope.kind, result.scope.pageId, (result.scope.shapeIds ?? []).join(','), result.checked, result.truncated, result.findings.map((f) => f.key).join(','), (result.cut ?? []).map((f) => f.key).join(','), result.reuse ? JSON.stringify(result.reuse) : ''].join('|');
}

async function run() {
  if (standalone() || !lintWanted($guardrailsV2.get())) return; // a switch may have turned the lint off since the trigger
  if (turnProbe()) { setLint({ status: 'waiting' }); return; }
  const requestId = (globalThis.crypto?.randomUUID?.() ?? `r${++seq}`);
  latestRequestId = requestId;
  const scopeAtStart = userScope;
  setLint({ status: 'checking', notice: null, scope: scopeAtStart.kind });
  let reply;
  try {
    reply = await withTimeout(
      runner({ requestId, ...scopePayload(), rules: lintRuleIds($guardrailsV2.get()), present: presentIds(), row: true, readBudgetMs: ROW_READ_MS }, { send: transport, reuse: lintReuse() }),
      ROW_TIMEOUT_MS,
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

// SRS-26 FR-1.10: each library that was read is compared at once
configureMains({ send: (type, payload) => sendFromPanel(type, payload), done: () => triggerLint(), isTurn: () => turnProbe() });

/** SRS-26 FR-3: a message of a fix button, through the store's transport. */
export const sendFromPanel = (type, payload) => transport(type, { ...payload, fromPanel: true }, { timeoutMs: FIX_TIMEOUT_MS });

/** FR-6.3: Check again. Allowed during a turn (FR-6.2 stops only the automatic lint). */
export async function checkAgain({ freshLibraries = false } = {}) {
  clearTimer();
  if (freshLibraries) {
    forgetLibraries();
    // before the check, so that a library connected or disconnected since is seen by it
    if (!turnProbe()) setLint({ status: 'checking' });
    await refreshLibraryLists();
    await recheckLibraries();
    // the components too; the old reading counts as out of date until this one ends
    readMains({ force: true });
    clearTimer(); // the index's own change asked for a lint: this one is it
  }
  await run();
  // without the search index the check itself found the connected libraries: their components are read now
  if (freshLibraries && !indexForReuse()) readMains({ force: true });
}

/**
 * A lint for a tool or the review round. Own request id, never written to the row (FR-6.2).
 * `withTree` (SRS-16): the reply also holds the lint tree.
 * @returns the lint payload; throws when the lint fails
 */
export async function lintNow({ scope, shapeIds, rules, readBudgetMs, waitMs, timeoutMs = LINT_TIMEOUT_MS, present, withTree = false, readLibraries = true, sliced = false } = {}) {
  const requestId = globalThis.crypto?.randomUUID?.() ?? `n${++seq}`;
  const reply = await withTimeout(
    runner({ requestId, scope, shapeIds, rules: rules ?? lintRuleIds($guardrailsV2.get()), readBudgetMs, waitMs, present, ...(withTree ? { withTree: true } : {}), ...(sliced ? { sliced } : {}) }, { send: transport, reuse: lintReuse({ readLibraries }) }),
    timeoutMs,
  );
  if (reply?.requestId !== requestId) throw new Error('The lint answered another request');
  return reply;
}

// ---------------------------------------------------------------- selection, pages, events
function onSelection(sel, before) {
  const ids = (sel.shapes ?? []).map((s) => s.id);
  // not a click: the same shapes sent again, as their number of layers or a name changed
  if (before && sel.pageId === before.pageId && sel.total === before.total && String(ids) === String((before.shapes ?? []).map((s) => s.id))) return;
  // Show's own selection, or a normalised form of it (Penpot may add or drop parents or children)
  if (showKey !== null && ids.length) {
    const shown = new Set(showKey.split(','));
    const mine = new Set(ids);
    // only the first selection message after Show is its echo; a later one is the user's
    const foreign = ids.filter((id) => !shown.has(id)).length;
    const cut = sel.total > ids.length; // the message holds the first 50 only
    const echo = foreign === 0 || [...shown].every((id) => mine.has(id))
      // a cut message where Penpot added some: some of the listed ones are ours, and at most the added ones are not. A
      // second Show of the same shapes gets no message, so showKey can still wait when the user selects something else.
      || (cut && foreign < ids.length && foreign <= sel.total - shown.size);
    showKey = null;
    if (echo) return;
  }
  showKey = null;
  userScope = sel.total > 0 && ids.length ? { kind: 'selection', ids, total: sel.total } : { kind: 'page' };
  triggerLint();
}

function onPage(payload) {
  setOpinionList({ ...$opinionList.get(), pageId: payload?.pageId ?? null }); // the entries stay, for their own page
  $beautyPage.set({ pageId: payload?.pageId ?? null, name: payload?.name ?? '' });
  showKey = null;
  userScope = { kind: 'page' };
  lastGood = null;
  latestRequestId = null; // a read of the page that was left may still fail or answer: both are dropped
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
      forgetLibraries();
      resetMains();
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
        forgetLibraries();
        resetMains();
        forgetOpinions({ keepEdit: $beautyFile.get().fileId === null && $designWatch.get().epoch === 0 });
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
  // SRS-26 FR-4.6: a library that was indexed, changed or connected is compared without waiting for an edit
  unsubscribers.push(watchReuseIndex(() => { if (lintRuleIds($guardrailsV2.get()).some((r) => r === 'R-1' || r === 'R-3')) triggerLint(); }));
  window.addEventListener('message', onWindowMessage);
  unsubscribers.push(() => window.removeEventListener('message', onWindowMessage));
  triggerLint();
}

// ---------------------------------------------------------------- Show (FR-5.3)
/** Selects and zooms to shapes. `notFound`: the plugin selected nothing because some are gone. */
async function focusShapes(ids) {
  showKey = [...ids].sort().join(',');
  try {
    const res = await transport(ClientQueryType.FOCUS_SHAPES, { shapeIds: ids, select: true, zoom: true, fromPanel: true });
    const message = String(res?.message ?? '');
    return { ok: !!res?.success, notFound: !res?.success && message.startsWith('Shapes not found'), message };
  } catch {
    return { ok: false, notFound: false, message: '' };
  }
}

const CANNOT_SHOW = "Couldn't show these shapes. They may have been deleted.";

/** SRS-25 FR-5.11: selects one main outside a finding. Null when it was shown, else the words that say it was not. */
export async function showMain(mainId) {
  const { ok } = await focusShapes([mainId]);
  if (ok) return null;
  showKey = null;
  return CANNOT_SHOW;
}

/**
 * SRS-24 FR-11.4: "Show all N places": the shapes of every place in one request. When some are gone the plugin selects
 * nothing, so the rest is asked for once more. What could not be shown is said after the list is checked again, or the
 * check would take the words away, and not at all when another page was opened meanwhile.
 */
export async function showFindings(list, { notify } = {}) {
  const tell = typeof notify === 'function' ? notify : (notice) => setLint({ notice });
  // SRS-25: a finding about a component has no shapes; its main is shown
  const ids = [...new Set(list.flatMap((f) => (f.subject?.mainId ? [f.subject.mainId] : findingShapeIds(f))))];
  if (!ids.length) return false;
  count(list[0].rule, list[0].level, 'opened'); // one click
  persist();
  const page = $beautyPage.get();
  const say = async (notice) => {
    await checkAgain();
    if ($beautyPage.get() === page) tell(notice);
  };
  const first = await focusShapes(ids);
  if (first.ok) return true;
  if (first.notFound) {
    const gone = new Set(first.message.replace(/^Shapes not found: /, '').replace(/\.$/, '').split(', '));
    const rest = ids.filter((id) => !gone.has(id));
    if (rest.length > 0 && rest.length < ids.length && (await focusShapes(rest)).ok) {
      await say(PAGE.someGone);
      return true;
    }
  }
  showKey = null;
  await say(CANNOT_SHOW);
  return false;
}

/**
 * The shapes Show selects: the finding's shapes and its container. SRS-24 FR-12: with `notify`, a failure text goes to
 * the caller (the card) instead of the list's notice.
 */
export async function showFinding(f, { notify } = {}) {
  const tell = typeof notify === 'function' ? notify : (notice) => setLint({ notice });
  const screen = f.subject?.mainId ? [f.subject.mainId] : findingShapeIds(f); // SRS-26 FR-2.4
  count(f.rule, f.opinion ? 'judge' : f.level, 'opened');
  persist();
  // SRS-24 FR-6.5: the place when it is known, else the screen; a place that is gone falls back to the screen
  const place = f.place?.id;
  let { ok, notFound } = await focusShapes(place ? [place] : screen);
  if (!ok && place && notFound) {
    ({ ok } = await focusShapes(screen));
    if (ok) tell('That part is no longer there. Showing the screen.');
  }
  if (!ok) {
    showKey = null;
    tell(CANNOT_SHOW);
    triggerLint();
  }
  return ok;
}

// ---------------------------------------------------------------- Ignore (FR-7)
/**
 * FR-7, SRS-24 FR-11.4: ignores these findings (the places a group has now) in one write. A later key is not ignored.
 * @returns how many were added
 */
export function ignoreFindings(list, reason) {
  const why = reason === 'hide' ? 'hide' : 'not-a-problem';
  const file = $beautyFile.get();
  const at = Date.now();
  const added = {};
  const counted = [];
  for (const f of list) {
    // SRS-24 FR-6.5: an Opinion card is remembered by screen and question, with the screen's name for the list
    const key = f.ignoreKey ?? f.key;
    if (file.ignored[key] || added[key]) continue;
    added[key] = { rule: f.rule, level: f.level, reason: why, at, ...(f.opinion ? { label: f.owner.name } : {}) };
    counted.push(f);
  }
  if (!counted.length) return 0;
  $beautyFile.set({ ...file, ignored: trimMap({ ...file.ignored, ...added }, CAPS.ignored) });
  for (const f of counted) count(f.rule, f.opinion ? 'judge' : f.level, why === 'hide' ? 'ignoredHide' : 'ignoredNotProblem');
  persist();
  return counted.length;
}

export const ignoreFinding = (f, reason) => { ignoreFindings([f], reason); };

/** SRS-26 FR-4.5: one entry for the group's rule, level, asset and the page of the result. */
export function ignoreGroupOnPage(group, reason) {
  const [first] = group.findings;
  const pageId = $beautyLint.get().result?.scope.pageId;
  if (!first?.asset || !pageId) return;
  const why = reason === 'hide' ? 'hide' : 'not-a-problem';
  const file = $beautyFile.get();
  const key = groupIgnoreKey({ rule: first.rule, level: first.level, asset: first.asset, pageId });
  const entry = { rule: first.rule, level: first.level, reason: why, at: Date.now(), label: assetLabel(first.asset) };
  $beautyFile.set({ ...file, ignored: trimMap({ ...file.ignored, [key]: entry }, CAPS.ignored) });
  for (const f of group.findings) count(f.rule, f.level, why === 'hide' ? 'ignoredHide' : 'ignoredNotProblem');
  persist();
  if ($beautyLint.get().result?.reuseCapped) triggerLint(); // the freed places can be listed now
}

/** Removes the group entry only; findings ignored one by one stay ignored. */
export const restoreGroupOnPage = (key) => restoreIgnoredMany([key]);

export function restoreIgnoredMany(keys) {
  const file = $beautyFile.get();
  const there = keys.filter((key) => file.ignored[key]);
  if (!there.length) return;
  const ignored = { ...file.ignored };
  for (const key of there) delete ignored[key];
  $beautyFile.set({ ...file, ignored });
  persist();
}

export const restoreIgnored = (key) => restoreIgnoredMany([key]);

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
  forgetLibraries();
  fileCounts = {}; totalCounts = {}; seen = []; scores = [];
  pendingAgent = []; given = {}; givenMessage = new Set();
  forgetOpinions();
  $beautyLint.set({ status: 'idle', result: null, old: false, notice: null, scope: 'page' });
  $beautyFile.set({ fileId: null, ignored: {}, dismissed: {}, saveFailed: false });
  $beautyAnalysis.set({});
  $beautyLogView.set({ file: {}, total: {}, scores: 0 });
}

/** Tests: reads the file state again from storage, as after a reload. */
export function __reloadBeautyFile(fileId) {
  loadForFile(fileId);
}

export { mergeCounts, C_FIELDS };
