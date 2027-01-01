// SRS-34 FR-11.5 to FR-11.8, FR-11.11: one decision request, then code carries the edit out or the agent gets the
// message. It follows the kind "edit" of specs/quint/srs34_fast_edit.qnt. Panel side.
import { ASK_MS, BOARD_READ_MS, EDIT_LIMITS, MAX_SELECTED, READ_MS } from '../assets/editQuestions';
import { DEFAULT_RULE_IDS } from '../plugin/beautyLint';
import * as settingsStore from '../stores/settingsStore';
import { ClientQueryType } from '../types/types';
import { decide as decideRequest, judgeRoute } from './decisionClient';
import { boardOf, colourList, colourPlan, decisionOf, editContext, eligible, holdsBoard, onlyBoard, questionsFor, sentenceOf, shapeTable, vetoOf } from './fastEdit';
import { noteFastEdit } from './fastEditLog';
import { fastEditsBuilt } from './fastEditSwitch';
import { lintOptionsOf, reader, runAdjust, runPlannedWrite } from './fixRun';
import { sendMessageToPlugin } from './pluginUtils';
import { recordDecisionCall } from './usageRecorder';

const rand = () => Math.random().toString(36).slice(2, 8);
// an edit that is on the page is never handed to the agent, also when it cannot be said (FR-11.7)
const UNSAID = 'The design was changed, but the change cannot be described. To undo, click the canvas and press Ctrl+Z (Cmd+Z on Mac).';
// an "all" of these has no meaning code can carry out: alikeOf gives no line-up, and space "between them" is not inside each
const notForAll = ({ op, goal }) => op === 'align' || goal === 'more-space' || goal === 'less-space';

/** The settings, read once per message. */
export function currentSettings() {
  const s = settingsStore;
  return {
    enabled: s.$fastEditsEnabled.get(),
    judge: s.$decisionModel.get(),
    primaryProvider: s.$primaryProvider.get(),
    keys: { openai: s.$openaiApiKey.get(), openrouter: s.$openrouterApiKey.get() },
    valid: { openai: s.$isValidatedOpenai.get(), openrouter: s.$isValidatedOpenrouter.get() },
  };
}

/** F-10: the reads before the request have one time limit between them. */
async function withLimit(ms, work) {
  let timer;
  try {
    return await Promise.race([work, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('late')), ms); })]);
  } finally {
    clearTimeout(timer);
  }
}

/** The board of the message with its rows and colours, or null. */
async function readBoard(send, selection) {
  const started = performance.now();
  const ids = selection?.shapes.map((s) => s.id) ?? [];
  // the two readings have READ_MS between them: the second gets what the first left
  const read = async (shapeIds, budget = BOARD_READ_MS) => {
    const reply = await send(ClientQueryType.LINT_DESIGN, {
      requestId: `fast-edit-${rand()}`, shapeIds, need: ['library'], fromPanel: true, readBudgetMs: budget, waitMs: 0,
    });
    if (!reply?.success || !reply.payload?.tree) throw new Error('The design was not read');
    return reply.payload;
  };
  let boardId;
  let page = null;
  if (ids.length) {
    const chain = await read(ids);
    if (selection.pageId && chain.scope?.pageId !== selection.pageId) return null;
    boardId = boardOf(chain.tree, ids);
    // a selection on the board itself reads the whole board; a second reading would give the same
    if (boardId && holdsBoard(chain.tree, boardId)) page = chain;
  } else {
    const reply = await send(ClientQueryType.PAGE_SUMMARY, null);
    boardId = reply?.success ? onlyBoard(reply.payload) : null;
  }
  if (!boardId) return null;
  page ??= await read([boardId], Math.max(0, Math.min(BOARD_READ_MS, READ_MS - (performance.now() - started))));
  const { rows } = shapeTable(page.tree, boardId, ids);
  // every selected shape must be in the table
  if (rows.filter((r) => r.selected).length !== ids.length) return null;
  return { rows, colours: colourList(page.tree, rows, page.libraryColours) };
}

function carryOut(decision, { send, signal }) {
  const { op, ids, alike, goal, amount, colour, edge } = decision;
  if (op === 'colour') {
    const rules = DEFAULT_RULE_IDS;
    return runPlannedWrite({
      read: reader({ send, rules }),
      plan: (page, { locked }) => colourPlan(page, { ids, alike, colour, locked, lintOptions: lintOptionsOf(page, rules) }),
      send, signal, fromPanel: true,
    });
  }
  const what = op === 'align' ? { goal: 'line-up', line: edge } : { goal, amount };
  return runAdjust({ shapeIds: ids, alike, ...what, veto: vetoOf(decision), signal, fromPanel: true }, { send });
}

/**
 * One message. `taken: true`: code has dealt with it and the agent must not get it. `taken: false`: nothing of an edit
 * is on the page and the agent gets the message unchanged, unless `why` is 'stopped', when the turn ends.
 * @returns {Promise<{ taken: true, sentence: string, result: object } | { taken: false, why: string }>}
 */
export async function tryFastEdit({ text, selection = null, attachments, signal, conversationId }, {
  send = sendMessageToPlugin, decide = decideRequest, record = recordDecisionCall, settings = currentSettings, readMs = READ_MS,
  say = sentenceOf,
} = {}) {
  const started = performance.now();
  const seen = { stage: 'before-request' }; // what the log keeps of this message (FR-11.11)
  let on = false;
  const note = (why) => {
    // FR-11.9: with the switch off nothing is kept either
    if (on) noteFastEdit({ ...seen, why, ms: performance.now() - started });
  };
  const no = (why) => {
    const said = signal?.aborted ? 'stopped' : why;
    note(said);
    return { taken: false, why: said };
  };
  try {
    // FR-11.9: with the switch off nothing is read and nothing is sent
    if (!fastEditsBuilt()) return no('off');
    const { enabled, judge, primaryProvider, keys, valid } = settings();
    if (!enabled) return no('off');
    on = true;
    const { available, route } = judgeRoute({ judge, primaryProvider, keys, valid });
    if (!available) return no('no-route');
    if (!eligible(text, { attachments })) return no('message');
    if ((selection?.total ?? 0) > MAX_SELECTED) return no('selection');
    if (signal?.aborted) return no();

    Object.assign(seen, { judge, route });
    const reading = performance.now();
    let board;
    try {
      board = await withLimit(readMs, readBoard(send, selection));
    } finally {
      seen.readMs = performance.now() - reading;
    }
    if (!board) return no('board');
    seen.shapes = board.rows.length;
    if (signal?.aborted) return no();

    const questions = questionsFor(board.rows, board.colours);
    // FR-11.8: one request, also after a refusal. One that times out or fails gives no usage, so it has no cost
    // entry, although the provider may still charge for it: no cost is guessed.
    seen.stage = 'answer';
    const asking = performance.now();
    let answer;
    try {
      answer = await decide({
        judge, route, context: editContext({ text: text.trim(), rows: board.rows }), questions, signal, timeoutMs: ASK_MS, mayRepeat: () => false,
      });
    } finally {
      seen.askMs = performance.now() - asking;
    }
    seen.confidences = Object.fromEntries(Object.entries(answer.answers ?? {}).map(([k, a]) => [k, a?.confidence ?? a?.p]));
    record({
      conversationId, id: `fastedit_${Date.now()}_${rand()}`, judge, route, usage: answer.usage, tag: 'fast-edit',
      label: `Fast edits (${judge === 'jev' ? 'Jev' : 'Luna'})`,
    });
    if (signal?.aborted) return no();
    const decision = decisionOf(answer.answers, board.rows, EDIT_LIMITS[judge]);
    if (!decision.take) return no(decision.why);
    if (decision.alike && notForAll(decision)) return no('alike');

    seen.stage = 'plan';
    const result = await carryOut(decision, { send, signal });
    // an unanswered write may be on the page, so the agent does not get the message too (FR-11.7)
    const taken = result.status === 'applied' || result.status === 'kept' || result.outcomeUnknown === true;
    seen.refused = result.refusedBy;
    // written to the page, whether it stayed or was put back
    if (taken || result.why === 'harm' || result.why === 'not-better') seen.stage = 'check';
    // `no` says 'stopped' after Stop, also when the write was checked and put back: the agent is not started
    if (!taken) return no(result.status === 'stopped' ? 'stopped' : result.why ?? result.status);
    let sentence;
    try {
      sentence = say(result);
    } catch {
      sentence = UNSAID;
    }
    note('taken');
    return { taken: true, sentence, result: { ...result, edit: { ...result.edit, askMs: answer.ms } } };
  } catch (error) {
    return no(error?.kind ?? 'error');
  }
}
