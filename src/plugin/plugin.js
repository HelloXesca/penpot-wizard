// MUST stay the first import: makes zod jitless before zod is evaluated (FR-4.7, see hardening.js).
import './script/realmPrelude';
import {
  PluginMessageType,
  ClientQueryType,
  MessageSourceName,
} from '../types/types';

import { dispatchClientQuery } from './dispatch';
import { hardenRealm } from './script/hardening';
import { getCaps } from './script/caps';
import { configureUndoKeep, cutRunWait } from './undoKeep';
import { configureScriptRunner, handleScriptRun, handleScriptAbort } from './script/scriptRunner';
import { configureUndoSession, beginSession, endSession, hasSession, openSessionCount, noteMade, madeInside } from './script/undoSession';
import { configurePlanWrite } from './planWrite';
import { moveRunning } from './moveHandlers';
import { scriptableTools } from '../assets/tools/scriptableTools';
import { ensureCheckpoint, noteRollback } from './api10/turnState';
import { forgetDsReads } from './dsReads';
import { createSelectionPublisher } from './selection';
import { readPageSummary } from './pageSummary';
import { configureComments } from './api10/comments';
import { configureLayoutWait, waitForLayout } from './layoutWait';
import { SCRIPT_WAIT_MS, beginRun, endRun } from './textFit';
import { configureLintPause } from './lintPause';
import { configureTokenHandlers } from './drawHandlers/tokenHandlers';
import { CONTENT_SAVE } from '../utils/beautyEvents';
import { markScriptWrite, setWriteNotifier } from './projectAssets';
import { isSrs34Probe, handleSrs34Probe } from './e2eSrs34Probe';
import { TRIALS_PROBE, handleTrialsProbe } from './e2eTrialsProbe';

// Private references captured BEFORE hardening (FR-4.7, Quint guard G_ORDER): the
// script runner keeps working once the realm loses these globals.
const privateRefs = {
  setTimeout: globalThis.setTimeout.bind(globalThis),
  clearTimeout: globalThis.clearTimeout.bind(globalThis),
  now: Date.now.bind(Date),
  Function: globalThis['Func' + 'tion'],
  Compartment: typeof globalThis.Compartment === 'function' ? globalThis.Compartment : undefined,
};

// Hardening (SRS-3 FR-4.7): deletes fetch, Function, eval, Compartment, lockdown, harden,
// setTimeout, setInterval; freezes __zod_* globals. See script/hardening.js.
hardenRealm(privateRefs);

// Caps are probed with the private refs (the globals are gone now). SCRIPT_RUN is only
// reachable through onMessage below, registered after hardening (G_GATE).
const scriptCaps = getCaps(privateRefs);
// SRS-37 FR-5.3: the mark of an open block lives in the plugin's browser storage, not in the file
let markStore = null;
try {
  markStore = penpot.localStorage;
} catch (e) {
  console.warn('No plugin storage:', e);
}
configureUndoKeep({
  refs: privateRefs,
  store: markStore,
  key: () => 'cut/' + penpot.currentFile?.id + '/' + (penpot.currentUser?.sessionId ?? ''),
  // SRS-3 FR-5.6: the panel warns against undo while one of our blocks is open
  tell: (held) => penpot.ui.sendMessage({ type: PluginMessageType.UNDO_HELD, payload: { held } }),
});
configureScriptRunner({
  refs: privateRefs,
  caps: scriptCaps,
  tools: scriptableTools,
  getPenpot: () => penpot,
});

configureUndoSession({ refs: privateRefs, getPenpot: () => penpot });
// SRS-34 FR-9.5: a plan's write is one undo session
configurePlanWrite({ begin: beginSession, end: endSession, busy: () => openSessionCount() || moveRunning(), open: hasSession });
// SRS-10 FR-10.4: resolve waits for the save with the private timer
configureComments({ refs: privateRefs });
configureTokenHandlers({ refs: privateRefs });

// SRS-15 FR-1.6: LINT_DESIGN and LOOK_AT wait for the layout with the private timer
configureLayoutWait({ refs: privateRefs });
// SRS-15 NFR-2: the Page check row's LINT_DESIGN reads large pages in slices, with the private timer between them
configureLintPause({ refs: privateRefs });

console.log('AI Agent Chat Plugin loaded successfully!')

// Open the plugin UI with current theme, and with the time the writes must wait after a cut run (SRS-37 FR-5.3)
penpot.ui.open("AI Penpot Wizard", `?theme=${penpot.theme}&cut=${cutRunWait()}`, {
  width: 500,
  height: 700,
});

// Listen for theme change events from Penpot
penpot.on('themechange', (newTheme) => {
  penpot.ui.sendMessage({
    type: PluginMessageType.THEME_CHANGE,
    payload: { theme: newTheme },
  });
});

// SRS-8 FR-5.2: the panel re-reads file skills when another file opens or the backend rolls back
// changes (a skill write that read back fine locally may be undone).
// SRS-10 FR-12: pagechange and selectionchange are forwarded too; a rollback also tells the next
// tool result that Penpot undid changes (FR-12.3).
const FORWARDED_EVENTS = {
  filechange: () => {
    forgetDsReads();
    return { type: PluginMessageType.FILE_CHANGE, payload: { event: 'filechange' } };
  },
  contentrollback: (info) => {
    noteRollback();
    // SRS-15 FR-6.1, FR-21.2: the ids Penpot rolled back (the review round reads them)
    const shapeIds = Array.isArray(info?.shapeIds)
      ? info.shapeIds.filter((id) => typeof id === 'string').slice(0, 500)
      : [];
    return { type: PluginMessageType.FILE_CHANGE, payload: { event: 'contentrollback', shapeIds } };
  },
  // SRS-15 FR-6.1: tells the panel to lint again after a save
  contentsave: () => ({ type: CONTENT_SAVE, payload: {} }),
  pagechange: (page) => ({ type: PluginMessageType.PAGE_CHANGE, payload: { pageId: page?.id ?? null, name: page?.name ?? '' } }),
};
for (const [event, toMessage] of Object.entries(FORWARDED_EVENTS)) {
  try {
    penpot.on(event, (arg) => {
      penpot.ui.sendMessage(toMessage(arg));
    });
  } catch (e) {
    console.warn(`Penpot has no ${event} event:`, e);
  }
}

// SRS-12 FR-1: the selection with names, types and a sequence number. Uses the private timer
// refs: hardening deleted the global setTimeout.
const selectionPublisher = createSelectionPublisher({
  getPenpot: () => penpot,
  send: (payload) => penpot.ui.sendMessage({ type: PluginMessageType.SELECTION_CHANGE, payload }),
  setTimer: privateRefs.setTimeout,
  clearTimer: privateRefs.clearTimeout,
});
for (const [event, handler] of [
  ['selectionchange', () => selectionPublisher.onSelectionChange()],
  ['pagechange', () => selectionPublisher.onPageChange()],
]) {
  try {
    penpot.on(event, handler);
  } catch (e) {
    console.warn(`Penpot has no ${event} event:`, e);
  }
}

/** SRS-10 FR-13.3: the first script run of a turn takes the checkpoint (FR-9.4). */
async function checkpointBeforeScript() {
  const ck = await ensureCheckpoint('run-script');
  return ck.ok ? null : { success: false, message: ck.message, payload: { error: ck.message, checkpointFailed: true } };
}

// SRS-23 FR-2.4: agents' writes (gate.js) and scripts mark the project index of the panel.
setWriteNotifier((lists, comments) =>
  penpot.ui.sendMessage({ type: PluginMessageType.PROJECT_WRITE, payload: comments ? { comments } : { lists } })
);

penpot.ui.onMessage(async (message) => {
  const { type, messageId, payload, source } = message;

  let responseMessage;

  if (source !== MessageSourceName.Client) {
    return;
  }

  if (!messageId) {
    responseMessage = {
      source: MessageSourceName.Plugin,
      type,
      messageId,
      success: false,
      message: 'Missing messageId in client request',
      payload: {
        error: 'messageId is required to correlate async responses',
      },
    };
    penpot.ui.sendMessage(responseMessage);
    return;
  }

  // E2E build only (SRS-34 speed runs).
  // It stays outside the try below: Rollup does not tree-shake inside try blocks. The probe never throws.
  if (import.meta.env.MODE === 'e2e' && isSrs34Probe(type)) {
    const reply = await handleSrs34Probe(type, payload, penpot, privateRefs.now, privateRefs);
    globalThis.penpot?.ui.sendMessage({ source: MessageSourceName.Plugin, type, messageId, payload: {}, ...reply });
    return;
  }

  // E2E build only (trials of SRS-25 and SRS-26). Removed from every other build, like the blocks above.
  if (import.meta.env.MODE === 'e2e' && type === TRIALS_PROBE) {
    const reply = await handleTrialsProbe(payload, penpot, privateRefs.now, privateRefs);
    globalThis.penpot?.ui.sendMessage({ source: MessageSourceName.Plugin, type, messageId, payload: {}, ...reply });
    return;
  }

  const handle = async () => {
    if (type === ClientQueryType.GET_SELECTION) {
      responseMessage = { success: true, message: 'Current selection', payload: selectionPublisher.snapshot() };
    } else if (type === ClientQueryType.PAGE_SUMMARY) {
      responseMessage = { success: true, message: 'Page summary', payload: readPageSummary(penpot) };
    } else if (type === ClientQueryType.SCRIPT_CAPS) {
      responseMessage = { success: true, message: 'Script capabilities', payload: scriptCaps };
    } else if (type === ClientQueryType.SCRIPT_RUN) {
      responseMessage = (await checkpointBeforeScript()) ?? await handleScriptRun(payload);
    } else if (type === ClientQueryType.SCRIPT_ABORT) {
      responseMessage = handleScriptAbort(payload);
    } else if (type === ClientQueryType.SCRIPT_BEGIN) {
      beginRun(); // SRS-40 FR-2
      responseMessage = (await checkpointBeforeScript())
        ?? { success: true, message: 'Undo session begun', payload: beginSession(payload || {}) };
    } else if (type === ClientQueryType.SCRIPT_END) {
      const inner = madeInside(payload?.runId); // SRS-42: before the session is gone
      const ended = endSession(payload || {});
      const waited = await waitForLayout(SCRIPT_WAIT_MS, penpot);
      responseMessage = { success: true, message: 'Undo session ended', payload: { ...ended, ...endRun(payload?.madeIds, waited, payload?.boardId, inner) } };
    } else if (type === ClientQueryType.SCRIPT_MADE) {
      noteMade(payload); // SRS-3 FR-5.4, SRS-38 FR-1.4
      responseMessage = { success: true, message: 'Noted' };
    } else {
      responseMessage = await dispatchClientQuery(type, payload);
    }
  };

  try {
    // A script may write through the raw API, which passes no gate: it counts as a write (SRS-23 FR-2.4).
    await markScriptWrite(type, handle);
  } catch (err) {
    responseMessage = {
      success: false,
      message: 'Plugin handler error',
      payload: {
        error: err instanceof Error ? err.message : String(err),
      },
    };
  }
  const normalizedResponse = {
    source: MessageSourceName.Plugin,
    type,
    messageId,
    ...(responseMessage || {}),
  };

  if (!normalizedResponse.payload || typeof normalizedResponse.payload !== 'object') {
    normalizedResponse.payload = {};
  }

  // SRS-45 FR-1.2: the plugin may have been closed meanwhile, and then `penpot` is deleted
  globalThis.penpot?.ui.sendMessage(normalizedResponse);
});

