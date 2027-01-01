// E2E-only (compiled into --mode e2e builds only). Programmatic channel for the harness panel:
// polls GET /__e2e/command and POSTs results to /__e2e/results (same origin).
//
// GET  /__e2e/command  -> 204/empty, or JSON { id, action, args? }
//   actions: run-all | run-corpus | run-security | run-perf | run-functional | cleanup | adhoc | ping
//            | list-corpus | run-one (args { name }: one adversarial or ESC script, NORMAL instrumented path only)
//   run-research: S-3 cross-page placement and 2000 components (slow); not part of run-all
//   run-research-s1: S-1 connected-library read (plugin side, read-only); not part of run-all
//   run-v4: automated SRS-8 check V-4 (/name), real model turns; not part of run-all
//   run-srs23-signals | run-srs23-reads | run-srs23-person-local | run-srs23-person-remote | run-srs23-lib-watch
//     | run-srs23-lib-writer: SRS-23 measurements; run-srs23-search: project search (step 2); run-srs23-index: the index (step 3). Not part of run-all. The person checks need no reply:
//     they show the instruction (progress.say) and watch the file. Start LIB-watch and LIB-writer with the
//     panel buttons: every open E2E tab polls the same command, so both tabs would run it.
//   run-srs23-screens: SRS-23 step 4, the screens in Penpot; its write checks only on a file named "E2E ..."
//   run-srs23-comments | run-srs23-comments-person: SRS-23 step 4, the comments in Penpot
//   run-srs23-scale args { check: 'SCALE-...', target? }: SRS-23 step 4 sizes, one check per command
//   adhoc args: { code, engine?, onError?, ui?: 'U0'..'U3', dropEmpty? }; ui: the script has the `ui` helpers of that set;
//     dropEmpty: as for an agent on CODE_MODE_AGENTS (SRS-34 FR-6.1)
//   agent-run args: { prompt, agentId?, executionMode?, followups?: string[], arm?: 'skill'|'rag'|'both', level?, projectSearch?: false, phase2?: { codeMode?, ui?, uiSet? } }
//     SRS-34 speed run: { speed: 'A'|'B'|'C'|'D', clean?: true, level?, ... }; prompt and agentId are fixed
//     (any sent are ignored) and the reply holds no text: { commandId, agentRun: { ok, speed } }
//   speed-summary: { commandId, speed: { A: { n, failed, median, values, counts, row }, ... } } of the kept runs
//   speed-clear  : { commandId, cleared: <runs removed> }
//   speed-spike  : args { step: 'watch'|'read'|'clear'|'queue'|'fixture' }, free checks of the measuring, no model:
//     { commandId, spike: <probe reply | script times of two scripts at once | counts of the page check of D's screen> }
//   trial args: { op, ...payload, timeoutMs? }: one step of src/plugin/e2eTrialsProbe.js (SRS-25 and SRS-26
//     trials) -> { commandId, trial: <reply> }
//     SRS-25 T-5, no model, on a file named E2E...: { op: 'ds-fixture' }, { op: 'ds-baseline' }, { op: 'panel-ds-audit', runs? }
//     SRS-25 section 7.3, no model, on a file named E2E...: { op: 'ds-move-diag', step: 'run'|'after-reload'|'read'|'clear'|'state'|'signal',
//       mode?: 'off'|'waits'|'places'|'late', rounds?: [[name]|null], arm?: {unit, at, do, ms, pageName, signal}, ids? }
//       'run' is refused while a log is kept or a run did not end (a reload): 'clear' first
//     SRS-34 phase 3, no model, on a page named E2E-speed...: { op: 'panel-build', screens?, widths?, fail?, empty?, slowMs?, stopAfterMs?, chat?, blind? }
//       { op: 'panel-build-set', on } gives the directors build-screens for trials (until the panel reloads)
//     SRS-34 phase 4, no model: { op: 'panel-rag', step: 'search'|'warm'|'stats'|'forget', tool?, query?, times?, together? }
//     SRS-34 phase 6: { op: 'panel-fastedit', text, answers?: {operation, shape, goal, amount, colour, edge, alike},
//       holdMs?, stopAfterMs?, forceWorse? } (no model with `answers`) or { cases: [{no, text, rows, colours}] } (paid);
//       { op: 'panel-fastedit-set', built?, on? } turns fast edits on for trials in the chat (until the panel reloads)
//   any command may carry `file` (a Penpot file id): only the tab with that file open runs it
//   adhoc args: { code, engine?: 'plugin'|'quickjs', onError?: 'keep'|'rollback' }
// POST /__e2e/results  (Content-Type: application/json)
//   run/ping done : { commandId, summary, rows: [{id,ac,name,status,ms,detail}], text }
//   partial batch : { commandId, partial: true, summary, rows: [next ~10 finished rows] }
//   cleanup       : { commandId, cleanup: { removed, viaMessages, left, error? } }
//   adhoc         : { commandId, adhoc: <full runScript result JSON> }
//   progress      : { commandId, progress: { id } }   flushed BEFORE each row starts (last one seen = row running at a freeze)
//                   { commandId, progress: { id, say } } what a waiting check asks the person to do
//   list-corpus   : { commandId, corpus: { adversarial: [name], escape: [{name, category, hazard, bypass}] } }
//   failure       : { commandId, error: { message } }   (command failed or busy)
//   uncaught      : { error: { kind: 'error'|'unhandledrejection', message, source?, line?, column? } }
// Nothing from seeding or settings is ever included.

import { setScaleArgs } from './srs23Scale.js';

export const COMMAND_URL = '/__e2e/command';
export const RESULTS_URL = '/__e2e/results';
export const PARTIAL_EVERY = 10;
export const GROUP_ACTIONS = {
  'run-all': ['security', 'functional', 'corpus', 'perf', 'skills'],
  'run-skills': ['skills'],
  'run-research': ['research'],
  'run-research-s1': ['research-s1'],
  'run-v4': ['v4'],
  'run-persist-write': ['persist-write'],
  'run-persist-read': ['persist-read'],
  'run-corpus': ['corpus'],
  'run-security': ['security'],
  'run-perf': ['perf'],
  'run-functional': ['functional'],
  'run-srs23-signals': ['srs23-signals'],
  'run-srs23-reads': ['srs23-reads'],
  'run-srs23-person-local': ['srs23-person-local'],
  'run-srs23-person-remote': ['srs23-person-remote'],
  'run-srs23-lib-watch': ['srs23-lib-watch'],
  'run-srs23-lib-writer': ['srs23-lib-writer'],
  'run-srs23-search': ['srs23-search'],
  'run-srs23-index': ['srs23-index'],
  'run-srs23-scale': ['srs23-scale'],
  'run-srs23-libraries': ['srs23-libraries'],
  'run-srs23-screens': ['srs23-screens'],
  'run-srs23-comments': ['srs23-comments'],
  'run-srs23-comments-person': ['srs23-comments-person'],
};

const slim = (r) => ({ id: r.id, ac: r.ac, name: r.name, status: r.status, ms: r.ms, detail: r.detail });

/**
 * handlers: { runGroups(label, groups, { onRow }) -> rows | null (busy), cleanup() -> object | null,
 *             adhoc({code, engine, onError}) -> result | null, snapshot() -> rows, summarize(rows), formatText(rows) }
 */
export function createCommandChannel({ handlers, fetchFn = (...a) => fetch(...a), setTimer = setInterval, clearTimer = clearInterval, intervalMs = 2000 }) {
  const seen = new Set();
  let busy = false;
  let timer = null;

  const post = async (body) => {
    try {
      await fetchFn(RESULTS_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    } catch {
      // the server may be gone; never break the harness
    }
  };

  const full = (commandId, rows) => ({ commandId, summary: handlers.summarize(rows), rows: rows.map(slim), text: handlers.formatText(rows) });

  async function execute(cmd) {
    const { id, action, args } = cmd;
    if (action === 'ping') return post(full(id, handlers.snapshot()));
    if (action === 'cleanup') {
      const r = await handlers.cleanup();
      return post(r ? { commandId: id, cleanup: r } : { commandId: id, error: { message: 'busy' } });
    }
    if (action === 'adhoc') {
      const r = await handlers.adhoc({ code: String(args?.code ?? ''), engine: args?.engine === 'quickjs' ? 'quickjs' : 'plugin', onError: args?.onError === 'rollback' ? 'rollback' : 'keep', ...(args?.ui ? { ui: String(args.ui) } : {}), ...(args?.dropEmpty === true ? { dropEmpty: true } : {}) });
      return post(r ? { commandId: id, adhoc: r } : { commandId: id, error: { message: 'busy' } });
    }
    if (action === 'agent-run') {
      // an unknown speed letter is passed on, so that the runner refuses it instead of running something else
      const what = args?.speed === undefined || args.speed === null
        ? { prompt: String(args?.prompt ?? ''), agentId: String(args?.agentId || 'drawer') }
        : { speed: String(args.speed), clean: args.clean === true };
      const r = await handlers.agentRun({ ...what, executionMode: args?.executionMode ? String(args.executionMode) : undefined, followups: Array.isArray(args?.followups) ? args.followups.map(String) : [], arm: ['skill', 'rag', 'both'].includes(args?.arm) ? args.arm : 'both', level: args?.level ? String(args.level) : undefined, projectSearch: args?.projectSearch === false ? false : undefined, phase2: args?.phase2 && typeof args.phase2 === 'object' ? args.phase2 : undefined });
      return post(r ? { commandId: id, agentRun: r } : { commandId: id, error: { message: 'busy' } });
    }
    if (action === 'trial') return post({ commandId: id, trial: await handlers.trial(args ?? {}) });
    if (action === 'speed-summary') return post({ commandId: id, speed: handlers.speedSummary() });
    if (action === 'speed-clear') return post({ commandId: id, cleared: handlers.speedClear() });
    if (action === 'speed-spike') return post({ commandId: id, spike: await handlers.speedSpike(String(args?.step ?? '')) });
    if (action === 'list-corpus') return post({ commandId: id, corpus: handlers.listCorpus() });
    let only;
    if (action === 'run-one') {
      only = handlers.checkIdsForName(String(args?.name ?? ''));
      if (!only.length) return post({ commandId: id, error: { message: `no corpus script named ${args?.name}` } });
    }
    if (action === 'run-srs23-scale') {
      // one step per command: the steps make, read and remove, and must never run all together
      if (!String(args?.check ?? '').startsWith('SCALE-')) return post({ commandId: id, error: { message: 'args.check must name a SCALE- check' } });
      setScaleArgs({ target: Number(args.target) || undefined });
      only = [String(args.check)];
    }
    const groups = only ? [] : GROUP_ACTIONS[action];
    if (!groups) return post({ commandId: id, error: { message: `unknown action ${action}` } });
    let sent = 0;
    const rows = await handlers.runGroups(action.replace('run-', ''), groups, {
      only,
      onRow: (row, all) => {
        if (row.status === 'RUN') return post({ commandId: id, progress: row.detail ? { id: row.id, say: row.detail } : { id: row.id } });
        const done = all.filter((r) => r.status !== 'RUN');
        if (row.status !== 'RUN' && done.length - sent >= PARTIAL_EVERY) {
          const batch = done.slice(sent);
          sent = done.length;
          post({ commandId: id, partial: true, summary: handlers.summarize(all), rows: batch.map(slim) });
        }
      },
    });
    return post(rows ? full(id, rows) : { commandId: id, error: { message: 'busy' } });
  }

  async function poll() {
    if (busy) return;
    busy = true;
    try {
      const res = await fetchFn(COMMAND_URL, { cache: 'no-store' });
      if (!res || res.status === 204) return;
      const text = await res.text();
      if (!text.trim()) return;
      const cmd = JSON.parse(text);
      if (!cmd || typeof cmd.id === 'undefined' || typeof cmd.action !== 'string' || seen.has(cmd.id)) return;
      if (cmd.file && cmd.file !== await handlers.fileId()) return;
      seen.add(cmd.id);
      try {
        await execute(cmd);
      } catch (err) {
        await post({ commandId: cmd.id, error: { message: err instanceof Error ? err.message : String(err) } });
      }
    } catch {
      // no server / bad JSON: try again next tick
    } finally {
      busy = false;
    }
  }

  const onError = (e) => post({ error: { kind: 'error', message: String(e.message || e), source: e.filename, line: e.lineno, column: e.colno } });
  const onRejection = (e) => post({ error: { kind: 'unhandledrejection', message: String(e.reason && e.reason.message ? e.reason.message : e.reason) } });

  return {
    poll,
    post,
    start() {
      if (timer) return;
      timer = setTimer(poll, intervalMs);
      if (typeof window !== 'undefined') {
        window.addEventListener('error', onError);
        window.addEventListener('unhandledrejection', onRejection);
      }
    },
    stop() {
      if (timer) clearTimer(timer);
      timer = null;
      if (typeof window !== 'undefined') {
        window.removeEventListener('error', onError);
        window.removeEventListener('unhandledrejection', onRejection);
      }
    },
  };
}
