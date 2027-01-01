// SRS-25 FR-4: the audit of the open file's design system. The plugin is read in short steps, cheapest first, and
// the rules run here. Models: startAudit, stopAudit and change of srs25_design_system_care.qnt.
import { atom } from 'nanostores';
import { ClientQueryType, PluginMessageType } from '@/types/types';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { isFromPluginHost } from '@/utils/messageSource';
import { CONTENT_SAVE } from '@/utils/beautyEvents';
import { toDs } from '@/utils/health/sources';
import { runHealth } from '@/utils/health/rules';
import { buildReport, outOfDateAreas, unreadAreas } from '@/utils/health/report';
import { projectIndex, privacyShown } from '@/stores/projectIndexStore';
import { projectSearchOn } from '@/projectSearch/switch';
import { $beautyFile } from '@/stores/beautyLintStore';
import { $healthTurn } from '@/stores/healthTurnStore';
import { $guardrailsV2 } from '@/stores/settingsStore';
import { healthRuleIds, healthSends } from '@/utils/guardrailRouting';
import { isStandaloneMode } from '@/utils/standaloneUtils';
import { $dsHome, WORK_MS, readPages } from '@/stores/dsHomeStore';

export const MAX_LAYERS = 20000;
const PAUSE_MS = 30;
const PROGRESS_AFTER_MS = 1000;
const PROGRESS_EVERY_MS = 3000; // a screen reader says each change
const INDEX_WAIT_MS = 1000;
const MAX_ERRORS = 5000;
const NAME_PARTS = ['components', 'colors', 'typographies'];

const INITIAL = { status: 'none', report: null, old: false, progress: null, startedAt: 0, rest: false, library: null };
// FR-4.1: the rules that need no layers of the other file
const LIBRARY_RULES = ['H-3', 'H-4', 'H-5', 'H-6', 'H-8'];

export const $dsAudit = atom(INITIAL);

/** FR-6.6: names and colours from the SRS-23 index, when it may read; null: the audit reads them itself. */
const liveIndex = async () => {
  if (!privacyShown() || !projectSearchOn()) return null;
  const isProject = (s) => s.key === 'project';
  await projectIndex.checkRevn();
  await projectIndex.waitForFresh(INDEX_WAIT_MS, undefined, isProject);
  const { sources, state } = projectIndex.view();
  const source = sources.find(isProject);
  if (!source) return null;
  const { phase, dirty } = state.sources.project;
  const short = [...(source.unread ?? []), ...(source.truncated ?? [])].some((p) => NAME_PARTS.includes(p));
  return {
    names: source.assets,
    why: (phase === 'indexing' && 'indexing') || (dirty && 'stale') || (short && 'part') || true,
    notConnected: state.lists.notConnected.map((l) => l.name),
  };
};

let transport = null;
let index = liveIndex;
let changes = 0; // change signals seen
let generation = 0; // grows with another file
let running = null; // { promise, stop }
let last = null; // what the shown report was built from

const patch = (p) => $dsAudit.set({ ...$dsAudit.get(), ...p });

async function ask(type, payload = {}) {
  // fromPanel: a read must not take the rollback notice of the agent's next write (gate.js)
  const res = await (transport ?? sendMessageToPlugin)(type, { ...payload, fromPanel: true });
  if (!res?.success || res.payload?.pluginUnavailable) throw new Error(res?.message || 'Read failed');
  return res.payload;
}

const revision = async () => (await ask(ClientQueryType.READ_PROJECT_ASSETS, { only: 'revn' })).file?.revn ?? null;

async function readNames() {
  const indexed = await index();
  if (indexed) return indexed;
  const { parts, truncated = [] } = await ask(ClientQueryType.READ_PROJECT_ASSETS);
  const short = NAME_PARTS.some((p) => !parts[p]?.items || truncated.includes(p));
  return { names: { parts }, why: short ? 'part' : true };
}

// each read puts what it got in `got`; `got.read` says which sources are complete
const CHEAP = Object.entries({
  home: async (got, halted) => {
    // FR-4.5: Stop ends the read after the step in flight
    const home = await readPages(async (step) => (halted() ? null : ask(ClientQueryType.READ_DS, step)));
    if (home) got.home = home;
    // the pages kept changing: a report without them would name a wrong home
    else if (!halted()) throw new Error('Read failed');
  },
  names: async (got) => {
    const { names, why, notConnected } = await readNames();
    got.names = names;
    got.read.names = why;
    got.notConnected = notConnected;
  },
  tokens: async (got) => {
    got.tokens = await ask(ClientQueryType.GET_TOKENS_SETS);
    got.read.tokens = got.tokens.sets ? true : 'failed';
  },
  // the two that only some areas need: a failure makes those partial and keeps the report
  extras: async (got) => {
    got.extras = await ask(ClientQueryType.READ_DS, { part: 'extras' }).catch(() => undefined);
    got.read.extras = got.extras ? true : 'failed';
  },
  errors: async (got) => {
    const reply = await ask(ClientQueryType.VALIDATE_FILE, { limit: MAX_ERRORS }).catch(() => null);
    got.errors = reply?.errors ?? [];
    got.read.errors = !reply ? 'failed' : reply.truncated ? 'part' : true;
  },
});

async function readPlaces(got, halted) {
  let from = 0;
  while (from !== null && !halted()) {
    got.asked = true;
    const step = await ask(ClientQueryType.READ_DS, { part: 'places', by: 'audit', from, workMs: WORK_MS, limit: MAX_LAYERS });
    got.items.push(...step.items);
    got.tops.push(...step.tops);
    got.layers = step.layers;
    from = step.next;
    got.done = from === null;
    got.progress();
    // FR-4.5: the limit is a count of layers, never a time
    if (from !== null && got.layers >= MAX_LAYERS) {
      got.capped = true;
      return;
    }
    if (from !== null && !halted()) await new Promise((r) => setTimeout(r, PAUSE_MS));
  }
}

const componentsOf = (names) => names?.parts?.components?.items ?? names?.components ?? [];

// SRS-25 H-7: what is used, page by page; a failure makes the area partial and keeps the report
async function readUses(got, halted) {
  let start = true;
  try {
    while (!halted()) {
      got.askedUses = true;
      const step = await ask(ClientQueryType.READ_DS, { part: 'uses', start, workMs: WORK_MS, limit: MAX_LAYERS });
      start = false;
      if (step.done) {
        got.askedUses = false;
        got.uses = step;
        const { capped, failed, page } = step;
        got.read.uses = (capped && 'layers') || (failed.length ? { missed: failed.length, of: page.of } : true);
        return;
      }
      got.progress(() => ({ page: step.page.index, of: step.page.of }));
      if (!halted()) await new Promise((r) => setTimeout(r, PAUSE_MS));
    }
  } catch {
    got.read.uses = 'failed';
  }
}

// SRS-25 FR-4.3: reading again can help only with a part that was stopped or failed; a limit or an old index stays
const missed = (v) => v === undefined || v === 'stopped' || v === 'failed' || v === 'later' || typeof v === 'object';
const SOURCES = ['names', 'tokens', 'extras', 'errors', 'uses'];
const canHelp = ({ read, got }) => SOURCES.some((s) => missed(read[s])) || !(got.done || got.capped);

/** What Check the rest keeps of the last report: every source that was read in full, or up to a limit. */
function heldOf({ got, read }) {
  const kept = { read: {}, held: new Set() };
  const keep = (source, ...fields) => {
    kept.held.add(source);
    for (const f of fields) kept[f] = got[f];
    if (source in got.read) kept.read[source] = got.read[source];
  };
  const full = (v) => !missed(v) && v !== 'indexing' && v !== 'stale';
  if (got.home) keep('home', 'home');
  if (full(read.names)) keep('names', 'names', 'notConnected');
  for (const s of ['tokens', 'extras', 'errors']) if (full(read[s])) keep(s, s);
  if (got.done || got.capped) keep('places', 'items', 'tops', 'layers', 'done', 'capped');
  if (full(read.uses)) keep('uses', 'uses');
  return kept;
}

const report = () => buildReport({
  ds: last.ds, findings: last.findings, read: last.read, stopped: last.cut, ignored: $beautyFile.get().ignored,
});

async function audit(run, kept) {
  const file0 = generation;
  const halted = () => run.stop || file0 !== generation;
  const got = { read: {}, items: [], tops: [], layers: 0, done: false, capped: false };
  let shown = false;
  let said = 0;
  let line = () => ({ done: got.items.length, total: componentsOf(got.names).length });
  got.progress = (next) => {
    line = next ?? line;
    if (!shown || file0 !== generation || Date.now() - said < PROGRESS_EVERY_MS) return;
    said = Date.now();
    patch({ progress: line() });
  };
  const timer = setTimeout(() => {
    shown = true;
    got.progress();
  }, PROGRESS_AFTER_MS);
  const cheap = async () => {
    for (const [source, step] of CHEAP) if (!halted() && !got.held?.has(source)) await step(got, halted);
  };
  try {
    const at = changes;
    let revn = halted() ? null : await revision();
    // Check the rest: what was read stands only while nothing changed
    if (kept && revn === kept.revn) Object.assign(got, heldOf(kept));
    await cheap();
    const beforePlaces = changes;
    if (!got.held?.has('places')) await readPlaces(got, halted);
    // the check after a turn says nothing of what is used (FR-6.5), so it does not read it
    if (run.afterTurn) got.read.uses = 'later';
    else if (!got.held?.has('uses')) await readUses(got, halted);
    let changed = false;
    const revnAfter = halted() ? revn : await revision();
    if (changes !== at || revnAfter !== revn) {
      // a kept source may be of another design: the whole check
      if (got.held && !run.stop) return audit(run);
      const atCheap = changes;
      // FR-4.4: the cheap reads are made once more, the places are not
      await cheap();
      revn = halted() ? revnAfter : await revision();
      if (run.stop || changes !== atCheap || revn !== revnAfter) changed = 'all';
      // places first read after the one change are still good
      else if (beforePlaces !== atCheap || beforePlaces === at) changed = 'places';
    }
    if (file0 !== generation) return $dsAudit.get();
    const state = $dsHome.get();
    const session = state.fileId === got.home?.file.id ? state.session : null;
    const ds = toDs({
      home: got.home ?? { file: { id: '' }, pages: [], stored: '' },
      items: got.items, tops: got.tops, names: got.names, tokens: got.tokens, extras: got.extras, errors: got.errors,
      session,
      partialPlaces: !got.done, namesRead: got.read.names === true,
      uses: got.read.uses === true ? got.uses : undefined, mixedTexts: got.uses?.mixedTexts,
    });
    const total = ds.components.length;
    const read = {
      ...got.read,
      places: { done: got.done ? total : got.items.length, total, layers: got.layers, capped: got.capped },
      changed,
      ...(got.notConnected ? { notConnected: got.notConnected } : {}),
    };
    last = {
      // a stop after the last step is no stop
      ds, findings: runHealth(ds), read, stopped: run.stop && canHelp({ read, got }), revn,
      // a stop after the places were read does not make them partial
      cut: run.stop && !got.done,
      fileId: got.home?.file.id, choice: session ?? got.home?.stored,
      got, at: changed ? null : changes,
    };
    patch({ status: 'done', report: report(), old: false, progress: null, rest: canHelp(last) });
    dropSolved();
  } catch {
    if (file0 === generation) {
      last = null;
      patch({ status: 'failed', report: null, old: false, progress: null });
    }
  } finally {
    clearTimeout(timer);
    // stopped or failed between two steps: the plugin need not keep the list
    if (got.asked && !got.done) ask(ClientQueryType.READ_DS, { part: 'release', by: 'audit' }).catch(() => {});
    if (got.askedUses) ask(ClientQueryType.READ_DS, { part: 'release', by: 'uses' }).catch(() => {});
  }
  return $dsAudit.get();
}

// an area that was not read says nothing about what is gone; a value that cannot be worked out hides nothing else
function dropSolved() {
  const unread = unreadAreas(last.ds, last.read, last.stopped);
  const keys = new Set(last.findings.map((f) => f.key));
  const turn = $healthTurn.get();
  const findings = turn.findings.filter((f) => unread.has(f.area) || keys.has(f.key));
  if (findings.length !== turn.findings.length) $healthTurn.set({ ...turn, findings });
}

/**
 * FR-6.5, FR-6.7: after a turn, what the health rules find now and did not find in what the plugin kept from before the
 * turn's first asset write. `send` is what goes to the agent. Null when nothing could be said.
 * `onWait` is called when there is a check to wait for; `superseded` tells that a new turn has begun.
 */
export async function healthAfterTurn({ turnId, onWait, superseded = () => false } = {}) {
  const v2 = $guardrailsV2.get();
  const rules = healthRuleIds(v2);
  if (isStandaloneMode || !rules.length) return null;
  const file0 = generation;
  let base;
  try {
    base = await ask(ClientQueryType.READ_DS, { part: 'baseline' });
  } catch {
    return null;
  }
  if (!base.taken || file0 !== generation) return null;
  let fresh = [];
  if (!base.complete) {
    if ($dsAudit.get().report) patch({ old: true });
  } else {
    onWait?.();
    // one that already runs may have read before the turn's writes
    if (running) await running.promise;
    await start(undefined, true);
    // Penpot saves a few seconds after the last write, which can fall into the check: once more, once
    if (file0 === generation && last?.read.changed && !last.stopped && !superseded()) await start(undefined, true);
    if ($dsAudit.get().status !== 'done' || file0 !== generation) return null;
    const session = $dsHome.get().fileId === base.home.file.id ? $dsHome.get().session : null;
    const before = toDs({
      home: base.home, items: base.places.items, tops: base.places.tops, names: base.names, tokens: base.tokens,
      extras: base.extras, errors: base.errors, session,
    });
    // the same home and every rule, so that a turn that tips either makes no old problem new
    const then = { ...before, home: last.ds.home, homeKnown: last.ds.homeKnown };
    const known = new Set(runHealth(then, { rules, anySize: true }).map((f) => f.key));
    const { ignored } = $beautyFile.get();
    // a value that cannot be worked out, or a limit, leaves the other findings of the area true
    const unsure = outOfDateAreas(last.read, last.stopped);
    fresh = last.findings.filter((f) => rules.includes(f.rule) && !unsure.has(f.area)
      && !known.has(f.key) && !ignored[f.key]);
  }
  // a dismissed one stays listed under "Dismissed by the agent", where it can be restored (FR-6.1)
  $healthTurn.set({ turnId, findings: fresh });
  const { dismissed } = $beautyFile.get();
  fresh = fresh.filter((f) => !dismissed[f.key]);
  return { fresh, send: fresh.filter((f) => healthSends(v2, f.rule, f.level)) };
}

/** Starts a check; while one runs, that one is returned. */
function start(kept, afterTurn = false) {
  if (running) {
    const first = running;
    // the check after a turn leaves the uses out: who asks for a whole check then waits and reads them
    if (!first.afterTurn || afterTurn) return first.promise;
    const file = generation;
    // stopped, or another file: nobody asked for a check of that one
    return first.promise.then(() => (first.stop || file !== generation ? $dsAudit.get() : checkRest()));
  }
  const run = { stop: false, afterTurn };
  running = run;
  patch({ status: 'running', progress: null, startedAt: Date.now() });
  run.promise = audit(run, kept).finally(() => { if (running === run) running = null; });
  return run.promise;
}

export const runAudit = () => start();

export const checkAgain = runAudit;

/** SRS-25 FR-4.3: reads only what the last report lacks; after a change it is a whole check. */
export const checkRest = () => start(last && !$dsAudit.get().old && last.at === changes ? last : undefined);

/** SRS-25 FR-4.1: what can be read of a connected library, kept beside the file's own report. */
export async function checkLibrary({ id, name }) {
  const file0 = generation;
  const set = (more) => { if (file0 === generation) patch({ library: { id, name, ...more } }); };
  set({ running: true });
  try {
    const got = await ask(ClientQueryType.READ_DS, { part: 'library', libraryId: id });
    const ds = toDs({ home: { file: { id }, pages: [], stored: '' }, names: { parts: got.parts }, tokens: got.tokens, extras: got.extras, partialPlaces: true });
    ds.libraryName = name;
    // nothing of another file is changed from here: no button and no agent
    const findings = runHealth(ds, { rules: LIBRARY_RULES }).map(({ action: _action, ...f }) => ({ ...f, ask: false }));
    const short = got.truncated.length > 0 || NAME_PARTS.some((p) => !got.parts[p]?.items);
    const read = {
      names: short ? 'part' : true, tokens: got.tokens.sets ? true : 'failed', extras: true, errors: 'otherFile', uses: 'otherFile',
      places: { done: 0, total: 0, layers: 0, other: true }, changed: false,
    };
    set({ report: buildReport({ ds, findings, read }), at: Date.now() });
  } catch {
    set({ failed: true });
  }
}

/** The run ends after the message in flight, with a report of what was read. */
export function stopAudit() {
  if (running) running.stop = true;
}

/** FR-4.4: an edit that sent no signal, as one made in another tab, shows in the revision number. */
export async function checkRevision() {
  const at = last;
  if (!at || running) return;
  try {
    const revn = await revision();
    if (at === last && revn !== at.revn) patch({ old: true });
  } catch {
    // cannot be read: the report stays as it is
  }
}

/** The report that still holds, else that of a new run (for the agent's tool). */
export async function currentOrRun() {
  await checkRevision();
  const { status, old } = $dsAudit.get();
  if (status !== 'done' || old || last.stopped) return runAudit();
  // a report made after a turn lacks the uses only
  return last.read.uses === 'later' ? checkRest() : $dsAudit.get();
}

/** FR-4.4: a change signal, as the plugin or Penpot sends it. */
export function noteDesignSignal({ type, payload } = {}) {
  const fileChange = type === PluginMessageType.FILE_CHANGE;
  if (!fileChange && type !== CONTENT_SAVE && !(type === PluginMessageType.PROJECT_WRITE && !payload?.comments)) return;
  if (fileChange && payload?.event === 'filechange') {
    // another file: the report was about the other one
    generation += 1;
    running = null;
    last = null;
    $dsAudit.set(INITIAL);
    $healthTurn.set({ turnId: null, findings: [] });
    return;
  }
  changes += 1;
  if ($dsAudit.get().report) patch({ old: true });
}

// FR-1.3: another home, also one the file did not keep, and the report is about the old one
const choiceOf = (s) => (s.status === 'ready' ? s.session ?? s.stored : undefined);
$dsHome.listen((state, before) => {
  const choice = choiceOf(state);
  if (!last || choice === undefined || choiceOf(before) === undefined || choiceOf(before) === choice) return;
  if (state.fileId === last.fileId && choice !== last.choice && $dsAudit.get().report) patch({ old: true });
});

// Ignore and Restore build the report again from the same findings, without a read
$beautyFile.listen(() => {
  if (last && $dsAudit.get().report) patch({ report: report() });
});

if (typeof window !== 'undefined') {
  window.addEventListener('message', (event) => {
    if (isFromPluginHost(event)) noteDesignSignal(event.data ?? {}); // PYA VULN-010
  });
}

export function __setDsAuditTransport(fn) {
  transport = fn;
}

export function __setDsAuditIndex(fn) {
  index = fn ?? liveIndex;
}

export function resetDsAuditStoreForTests() {
  transport = null;
  index = liveIndex;
  running = null;
  last = null;
  generation += 1;
  $dsAudit.set(INITIAL);
  $healthTurn.set({ turnId: null, findings: [] });
}
