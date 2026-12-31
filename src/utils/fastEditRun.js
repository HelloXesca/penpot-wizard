// SRS-34 FR-11.5 to FR-11.8, FR-11.11: one decision request, then code carries the edit out or the agent gets the
// message. It follows the kind "edit" of specs/quint/srs34_fast_edit.qnt. Panel side.
import { ASK_MS, EDIT_LIMITS, MAX_SELECTED, READ_MS } from '../assets/editQuestions';
import { DEFAULT_RULE_IDS } from '../plugin/beautyLint';
import * as settingsStore from '../stores/settingsStore';
import { ClientQueryType } from '../types/types';
import { decide as decideRequest, judgeRoute } from './decisionClient';
import { boardOf, colourList, colourPlan, decisionOf, editContext, eligible, onlyBoard, questionsFor, sentenceOf, shapeTable } from './fastEdit';
import { fastEditsBuilt } from './fastEditSwitch';
import { lintOptionsOf, reader, runAdjust, runPlannedWrite } from './fixRun';
import { sendMessageToPlugin } from './pluginUtils';
import { recordDecisionCall } from './usageRecorder';

const rand = () => Math.random().toString(36).slice(2, 8);

/** The settings, read once per message. The "Fast edits" setting of Models is not there yet: then it is off. */
export function currentSettings() {
  const s = settingsStore;
  return {
    enabled: s.$fastEditsEnabled?.get() === true,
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
  const ids = selection?.shapes.map((s) => s.id) ?? [];
  const read = async (shapeIds) => {
    const reply = await send(ClientQueryType.LINT_DESIGN, {
      requestId: `fast-edit-${rand()}`, shapeIds, need: ['library'], fromPanel: true, readBudgetMs: 150, waitMs: 0,
    });
    if (!reply?.success || !reply.payload?.tree) throw new Error('The design was not read');
    return reply.payload;
  };
  let boardId;
  if (ids.length) {
    const chain = await read(ids);
    if (selection.pageId && chain.scope?.pageId !== selection.pageId) return null;
    boardId = boardOf(chain.tree, ids);
  } else {
    const reply = await send(ClientQueryType.PAGE_SUMMARY, null);
    boardId = reply?.success ? onlyBoard(reply.payload) : null;
  }
  if (!boardId) return null;
  const page = await read([boardId]);
  const { rows } = shapeTable(page.tree, boardId, ids);
  // every selected shape must be in the table
  if (rows.filter((r) => r.selected).length !== ids.length) return null;
  return { rows, colours: colourList(page.tree, boardId, page.libraryColours) };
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
  return runAdjust({ shapeIds: ids, alike, ...what, signal, fromPanel: true }, { send });
}

/**
 * One message. `taken: true`: code has dealt with it and the agent must not get it. `taken: false`: nothing of an edit
 * is on the page and the agent gets the message unchanged, unless `why` is 'stopped', when the turn ends.
 * @returns {Promise<{ taken: true, sentence: string, result: object } | { taken: false, why: string }>}
 */
export async function tryFastEdit({ text, selection = null, attachments, signal, conversationId }, {
  send = sendMessageToPlugin, decide = decideRequest, record = recordDecisionCall, settings = currentSettings, readMs = READ_MS,
} = {}) {
  const no = (why) => ({ taken: false, why: signal?.aborted ? 'stopped' : why });
  try {
    // FR-11.9: with the switch off nothing is read and nothing is sent
    if (!fastEditsBuilt()) return no('off');
    const { enabled, judge, primaryProvider, keys, valid } = settings();
    if (!enabled) return no('off');
    const { available, route } = judgeRoute({ judge, primaryProvider, keys, valid });
    if (!available) return no('no-route');
    if (!eligible(text, { attachments })) return no('message');
    if ((selection?.total ?? 0) > MAX_SELECTED) return no('selection');
    if (signal?.aborted) return no();

    const board = await withLimit(readMs, readBoard(send, selection));
    if (!board) return no('board');
    if (signal?.aborted) return no();

    const questions = questionsFor(board.rows, board.colours);
    // FR-11.8: one request, also after a refusal
    const answer = await decide({
      judge, route, context: editContext({ text: text.trim(), rows: board.rows }), questions, signal, timeoutMs: ASK_MS, mayRepeat: () => false,
    });
    record({
      conversationId, id: `fastedit_${Date.now()}_${rand()}`, judge, route, usage: answer.usage, tag: 'fast-edit',
      label: `Fast edits (${judge === 'jev' ? 'Jev' : 'Luna'})`,
    });
    if (signal?.aborted) return no();
    const decision = decisionOf(answer.answers, board.rows, EDIT_LIMITS[judge]);
    if (!decision.take) return no(decision.why);

    const result = await carryOut(decision, { send, signal });
    // an unanswered write may be on the page, so the agent does not get the message too (FR-11.7)
    const taken = result.status === 'applied' || result.status === 'kept' || result.outcomeUnknown === true;
    if (!taken) return result.status === 'stopped' ? { taken: false, why: 'stopped' } : { taken: false, why: result.why ?? result.status };
    return { taken: true, sentence: sentenceOf(result), result: { ...result, edit: { ...result.edit, askMs: answer.ms } } };
  } catch (error) {
    return no(error?.kind ?? 'error');
  }
}
