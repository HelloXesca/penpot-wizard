// E2E-only. SRS-23 change-signal checks (T-1, T-2, 2e): does Penpot report a change (contentsave,
// currentFile.revn) for scripts, agent tools, edits by hand and edits from another session.
// Page writes pass pageId so the gate's wrong-page guard is not tripped by an earlier check.
import { SRS23_PROBE, MARKER_SET } from '@/plugin/e2eSrs23Probe.js';
import {
  TIMES, colourFixture, errText, hasSignal, markerName, notQuiet, observe, otherColour, probe, quiet, readSignals,
  redact, restoreColour, signalText, startWatch, tool, waitForEdit, watchWindow, withMade, worst,
} from './srs23Engine.js';

const MARKER = markerName('marker');
const PAGE = markerName('page');
const TOKEN = 'e2e.srs23.token';
const COMMENT = markerName('comment');
const UNDO_WAIT_MS = 60000;
const COMMENT_PERMISSION = 'The plugin is not allowed to use comments yet. Ask the user to close and reopen the plugin and click Allow when Penpot asks for the new permissions.';

export const PERSON_EDIT_TEXT = Object.freeze({
  1: `STEP 1 of 3 (120 s). Do exactly this, nothing else:
1. Look at the Penpot canvas. A board named "${MARKER}" is in the middle of your view (also at the top of the Layers panel).
2. Click it once to select it.
3. Press the RIGHT ARROW key once.
Then wait. This panel moves on by itself when it sees the board move.`,
  2: `STEP 2 of 3 (120 s). Do exactly this:
1. Do not click anywhere else. The board must stay selected.
2. Press Ctrl+Z (Windows, Linux) or Cmd+Z (Mac) once, so the board goes back.
Then wait.`,
  3: `STEP 3 of 3 (120 s). Do exactly this:
1. Click the board "${MARKER}" to select it.
2. Press the DELETE key once.
Then wait. The check removes anything that is left when it ends.`,
});

export const REMOTE_EDIT_TEXT = `REMOTE EDIT (120 s). You need the SAME file open a second time:
- second tab: open this file in another browser tab (same account), or
- second account: open it in a private window signed in as the second test account.
In that OTHER tab or window (not here), on the same page:
1. Click the board named "${MARKER}".
2. Press the RIGHT ARROW key once.
Do not touch the board in this tab. This panel moves on by itself when it sees the board move.`;

export const REMOTE_COMMENT_TEXT = `REMOTE COMMENT (120 s). In the OTHER tab or window (same file, same page), not here:
1. Press C (comment tool).
2. Click an empty spot on the canvas.
3. Type exactly: ${COMMENT}
4. Post it.
This panel moves on by itself when it sees the new comment.`;

export const REMOTE_COMMENT_UNDO_TEXT = `UNDO (60 s). In the OTHER tab or window: open the comment "${COMMENT}", open its menu, choose "Delete thread".
This check cannot delete a comment written by another account.`;

const boundsText = (windowMs) => `quiet ${TIMES.QUIET_MS} ms; window ${windowMs} ms; `;

/** Listeners and warm-up first, cleanup always. */
const check = (body, windowMs = TIMES.WINDOW_MS) => (ctx) => withMade(ctx, async (made, origin, stale) => {
  const watch = await startWatch(ctx);
  if (!watch.supported) return { skip: true, detail: watch.detail };
  const out = await body(ctx, made, origin, stale);
  return { ...out, detail: `${boundsText(windowMs)}${watch.note ? `${watch.note}; ` : ''}${out.detail}` };
});

const finish = (results) => {
  const skipped = results.find((r) => r.skip);
  if (skipped) return { skip: true, detail: skipped.line };
  const incomplete = results.filter((r) => r.incomplete).length;
  const extra = incomplete ? [{ warn: true, line: `incomplete: ${incomplete} of ${results.length} cases not measured` }] : [];
  return worst([...results, ...extra]);
};

const failText = (reply) => redact(reply?.message ?? reply?.error?.message ?? reply?.payload?.error ?? 'no reply');

/** One case: quiet file, one change, the signals that follow it. */
async function runCases(ctx, cases) {
  const results = [];
  for (const c of cases) {
    const notMeasured = (why) => results.push({ warn: true, incomplete: true, line: `${c.label}: ${why}` });
    const missing = c.needs?.();
    if (missing) {
      notMeasured(`not measured: ${missing}`);
      continue;
    }
    const setupError = await c.setup?.();
    if (setupError) {
      results.push({ ok: false, line: `${c.label}: setup failed: ${setupError}` });
      continue;
    }
    const q = await quiet(ctx);
    if (!q.ok) {
      notMeasured(notQuiet(q, false));
      continue;
    }
    const o = await observe(ctx, c.change, c.window);
    if (o.result?.success === false) {
      const handled = await c.onFail?.(o.result);
      results.push(handled ?? { ok: false, line: `${c.label}: change failed: ${failText(o.result)}` });
      if (handled?.skip || handled?.manual) break;
      continue;
    }
    if (c.judge) results.push(c.judge(o));
    else if (hasSignal(o)) results.push({ ok: true, line: `${c.label}: ${signalText(o)}` });
    else results.push({ warn: true, line: `NO SIGNAL ${c.label}: ${signalText(o)}` });
  }
  return finish(results);
}

const centerOf = async (ctx) => (await readSignals(ctx)).center ?? { x: 0, y: 0 };

/** Draws a marker board; without an id in the reply the cleanup sweeps by name. */
async function drawMarker(ctx, made, pageId, at) {
  const reply = await tool(ctx, 'DRAW_SHAPE', { pageId, shapeType: 'board', params: { name: MARKER, x: at.x, y: at.y, width: 120, height: 120 } });
  const id = reply?.payload?.shape?.id;
  if (id) made.shapes.push({ id, pageId });
  else made.sweep = true;
  return { reply, id };
}

// ---------------------------------------------------------------------------
// automatic

const control = check((ctx) => runCases(ctx, [{
  label: 'no change',
  change: async () => ({ success: true }),
  window: { windowMs: TIMES.CONTROL_MS, afterSaveMs: TIMES.CONTROL_MS },
  judge: (o) => (o.saves === 0 && o.revnChangedMs === null
    ? { ok: true, line: `no change: ${signalText(o)}` }
    : { warn: true, line: `BACKGROUND SAVES: ${o.saves} saves, revn ${o.revn0}->${o.revn1} in ${TIMES.CONTROL_MS} ms with no change; the other rows of this run are not reliable` }),
}]), TIMES.CONTROL_MS);

const script = check(async (ctx, made, origin) => {
  const at = await centerOf(ctx);
  let id = null;
  const run = (code) => ctx.run(code, { surface: 'penpot' });
  const onShape = (body) => run(`const s = penpot.currentPage.getShapeById(${JSON.stringify(id)});\n${body}\nreturn s.id;`);
  const needs = () => (id ? null : 'the board was not created');
  return runCases(ctx, [
    {
      label: 'script, no change',
      change: () => run('return 1'),
      judge: (o) => (hasSignal(o)
        ? { warn: true, line: `script, no change: a script that changes nothing produced a save: ${signalText(o)}` }
        : { ok: true, line: `script, no change: ${signalText(o)}` }),
    },
    {
      label: 'script, create board',
      change: async () => {
        const r = await run(`const b = penpot.createBoard();\nb.name = ${JSON.stringify(MARKER)};\nb.resize(120, 120);\nb.x = ${Number(at.x)};\nb.y = ${Number(at.y)};\nreturn b.id;`);
        if (r.success && typeof r.result === 'string') {
          id = r.result;
          made.shapes.push({ id, pageId: origin });
        } else made.sweep = true;
        return r;
      },
    },
    { label: 'script, rename', needs, change: () => onShape(`s.name = ${JSON.stringify(`${MARKER}-renamed`)};`) },
    { label: 'script, move', needs, change: () => onShape('s.x = s.x + 10;') },
  ]);
});

const toolShape = check(async (ctx, made, origin) => {
  const at = await centerOf(ctx);
  let id = null;
  const needs = () => (id ? null : 'the board was not created');
  return runCases(ctx, [
    {
      label: 'draw-shape',
      change: async () => {
        const r = await drawMarker(ctx, made, origin, at);
        id = r.id ?? null;
        return r.reply;
      },
    },
    { label: 'modify-shape', needs, change: () => tool(ctx, 'MODIFY_SHAPE', { pageId: origin, shapeId: id, propertiesToModify: { x: at.x + 10 } }) },
    { label: 'delete-shape', needs, change: () => tool(ctx, 'DELETE_SHAPE', { pageId: origin, shapeId: id }) },
  ]);
});

const toolTokens = check(async (ctx, made) => {
  let setId = null;
  const needs = () => (setId ? null : 'the token set was not created');
  const withErrors = (r) => (r?.payload?.errors?.length ? { success: false, message: r.payload.errors[0].reason } : r);
  return runCases(ctx, [
    {
      label: 'create-tokens-set',
      change: async () => {
        const r = await tool(ctx, 'CREATE_TOKENS_SET', { name: MARKER_SET, activate: false, tokens: [{ name: TOKEN, type: 'number', value: '1' }] });
        setId = r?.payload?.setId ?? null;
        if (setId) made.tokenSets.push(setId);
        // no id in the reply: the set may exist all the same
        else made.tokenSets.push(...(await probe(ctx, SRS23_PROBE.MARKERS, { where: 'local' })).tokenSets.map((s) => s.id));
        return r;
      },
      onFail: (r) => (/tokens in this file come from|tokens api not available/i.test(failText(r)) ? { skip: true, line: failText(r) } : null),
    },
    { label: 'modify-tokens-set', needs, change: async () => withErrors(await tool(ctx, 'MODIFY_TOKENS_SET', { setId, tokensToModify: [{ name: TOKEN, value: '2' }] })) },
    { label: 'remove-tokens-set', needs, change: () => tool(ctx, 'REMOVE_TOKENS_SET', { setId }) },
  ]);
});

const toolColour = check(async (ctx, made) => {
  const fx = await colourFixture(ctx);
  if (fx.why) return { manual: true, detail: fx.why };
  made.restore.push(() => restoreColour(ctx, fx));
  const set = (color) => () => tool(ctx, 'MODIFY_LIBRARY_COLOR', { colorId: fx.id, color });
  return runCases(ctx, [
    { label: 'modify-library-color', change: set(otherColour(fx.original)) },
    { label: 'modify-library-color back', change: set(fx.original) },
  ]);
});

const toolOtherPage = check(async (ctx, made) => {
  const at = await centerOf(ctx);
  let pageId = null;
  const pageList = async () => (await tool(ctx, 'GET_PAGES'))?.payload?.pages ?? [];
  const before = new Set((await pageList()).map((p) => p.id));
  return runCases(ctx, [
    {
      label: 'create-page',
      change: async () => {
        const r = await tool(ctx, 'CREATE_PAGE', { name: PAGE, open: false });
        pageId = r?.payload?.pageId ?? (await pageList()).find((p) => p.name === PAGE && !before.has(p.id))?.id ?? null;
        if (pageId) made.pages.push(pageId);
        return r;
      },
    },
    {
      label: 'draw-shape on the new page',
      needs: () => (pageId ? null : 'the page was not created'),
      setup: async () => {
        const r = await tool(ctx, 'OPEN_PAGE', { pageId });
        return r?.success ? null : failText(r);
      },
      change: async () => (await drawMarker(ctx, made, pageId, at)).reply,
    },
  ]);
});

const toolComment = check(async (ctx, made, origin) => {
  const at = await centerOf(ctx);
  return runCases(ctx, [{
    label: 'add-comment',
    change: async () => {
      const r = await tool(ctx, 'ADD_COMMENT', { position: { x: at.x, y: at.y }, content: COMMENT });
      const seq = r?.payload?.seqNumber;
      if (seq !== undefined) made.threads.push({ pageId: r.payload.pageId, seq });
      else {
        // no number in the reply: look for our own marker thread
        const read = await readSignals(ctx, { comments: { known: [] } });
        for (const t of read.comments?.fresh ?? []) if (t.marked && t.mine) made.threads.push({ pageId: origin, seq: t.seq });
      }
      return r;
    },
    onFail: (r) => (r?.payload?.permission === 'comment' ? { manual: true, line: failText(r) } : null),
  }]);
});

// ---------------------------------------------------------------------------
// a person in this tab

const OLD_MARKER = `NOT DONE: another board named "${MARKER}" is already on this page (left by an earlier run), so it is not clear which one to click. Press the button "Clean up created shapes", delete any page named "${PAGE}" by hand, then rerun.`;

/** Draws the marker and waits until its save is over. */
async function prepareMarker(ctx, made, origin, stale) {
  if (stale.shapes.some((s) => s.type === 'board' && String(s.name).startsWith(MARKER))) return { out: { manual: true, detail: OLD_MARKER } };
  const at = await centerOf(ctx);
  const mark = await readSignals(ctx);
  const { reply, id } = await drawMarker(ctx, made, origin, at);
  if (!id) return { out: { ok: false, detail: `draw-shape failed: ${failText(reply)}` } };
  const q = await quiet(ctx, { expectSave: true, since: mark.t });
  if (!q.ok) return { out: { warn: true, detail: notQuiet(q, true) } };
  return { id };
}

const changedMarker = (a, b) => a.x !== b.x || a.y !== b.y || a.name !== b.name;

const personEdit = check(async (ctx, made, origin, stale) => {
  const { id, out } = await prepareMarker(ctx, made, origin, stale);
  if (out) return out;
  const results = [];
  const expected = { 1: 'moved', 2: 'restored', 3: 'deleted' };
  let home = null;
  for (const n of [1, 2, 3]) {
    const detect = (read, base) => {
      const a = base.shapes[id];
      const b = read.shapes[id];
      if (!a.found) return false;
      home ??= { x: a.x, y: a.y };
      if (!b.found) return 'deleted';
      if (a.x !== b.x || a.y !== b.y) return b.x === home.x && b.y === home.y ? 'restored' : 'moved';
      return a.name !== b.name ? 'renamed' : false;
    };
    const w = await waitForEdit(ctx, { text: PERSON_EDIT_TEXT[n], detect, extra: { shapeIds: [id] } });
    if (!w.seen) {
      const line = w.stopped
        ? 'NOT DONE: stopped'
        : `NOT DONE: step ${n}, no edit was seen in ${TIMES.PERSON_WAIT_MS / 1000} s; ${n === 1 ? 'nothing was measured' : 'this step was not measured'}`;
      results.push({ manual: true, line });
      break;
    }
    const o = await watchWindow(ctx, { t0: w.prevAt, revn0: w.revnPrev, first: w.read });
    const what = w.what === expected[n] ? w.what : `expected ${expected[n]}, saw ${w.what}`;
    const line = `step ${n} ${what}: seen; ${signalText(o)}; delay counted from the last read before the edit was seen (up to ${w.seenAt - w.prevAt} ms before it)`;
    if (!hasSignal(o) && (w.earlySaves || w.earlyRevn)) results.push({ warn: true, line: `${line}; a signal came before the edit was visible` });
    else if (!hasSignal(o)) results.push({ warn: true, line: `NO SIGNAL: step ${n}, the edit was seen but no contentsave and no revn change in ${TIMES.WINDOW_MS} ms; ${line}` });
    else results.push(w.what === expected[n] ? { ok: true, line } : { warn: true, line });
    if (w.what === 'deleted' && n < 3) {
      results.push({ warn: true, line: 'the marker is gone: the remaining steps were not run' });
      break;
    }
    if (n < 3) {
      const q = await quiet(ctx);
      if (!q.ok) {
        results.push({ warn: true, line: `step ${n + 1} ${notQuiet(q, false)}` });
        break;
      }
    }
  }
  return worst(results);
});

// ---------------------------------------------------------------------------
// another session

const remoteWindow = (ctx, w) => watchWindow(ctx, {
  t0: w.prevAt, revn0: w.revnPrev, first: w.read, windowMs: TIMES.REMOTE_WINDOW_MS, afterSaveMs: TIMES.REMOTE_WINDOW_MS,
});

const notDone = (w) => ({
  manual: true,
  detail: w.stopped ? 'NOT DONE: stopped' : `NOT DONE: no edit was seen in ${TIMES.PERSON_WAIT_MS / 1000} s; nothing was measured`,
});

const ONE_SESSION = 'NOT DONE: only one session was in the file, so the edit was made in this tab';

/** A signal can reach this tab before the change is visible: say so instead of "no signal". */
function remoteResult(o, w, line) {
  if (hasSignal(o)) return { ok: true, detail: line };
  if (w.earlySaves || w.earlyRevn) return { warn: true, detail: `${line}; a signal came before the edit was visible` };
  return { warn: true, detail: `NO SIGNAL: ${line}` };
}

const remoteEdit = check(async (ctx, made, origin, stale) => {
  const { id, out } = await prepareMarker(ctx, made, origin, stale);
  if (out) return out;
  const detect = (read, base) => {
    const a = base.shapes[id];
    const b = read.shapes[id];
    if (!a.found) return false;
    if (!b.found) return 'deleted';
    return changedMarker(a, b) ? 'moved' : false;
  };
  const w = await waitForEdit(ctx, { text: REMOTE_EDIT_TEXT, detect, extra: { shapeIds: [id] } });
  if (!w.seen) return notDone(w);
  const { users, shapes } = w.read;
  if (!(users?.sessions >= 2)) return { manual: true, detail: ONE_SESSION };
  if (shapes[id].selected) return { manual: true, detail: 'NOT DONE: the board was selected in THIS tab when it moved; make the edit in the other tab' };
  const o = await remoteWindow(ctx, w);
  const same = w.revnSeen !== w.revnPrev ? 'yes' : 'no';
  return remoteResult(o, w, `edit from another session seen; sessions ${users.sessions}; different user: ${users.others > 0 ? 'yes' : 'no'}; ${signalText(o)}; revn changed in the same read as the edit: ${same}`);
}, TIMES.REMOTE_WINDOW_MS);

const remoteComment = check(async (ctx, made) => {
  const base = await readSignals(ctx, { comments: { known: [] } });
  if (base.comments.error) {
    return base.comments.permission ? { manual: true, detail: COMMENT_PERMISSION } : { ok: false, detail: `comments not read: ${redact(base.comments.error)}` };
  }
  const known = base.comments.fresh.map((f) => f.seq);
  const q = await quiet(ctx);
  if (!q.ok) return { warn: true, detail: notQuiet(q, false) };
  let failed = 0;
  let lastError = null;
  const w = await waitForEdit(ctx, {
    text: REMOTE_COMMENT_TEXT,
    pollMs: TIMES.COMMENT_POLL_MS,
    extra: { comments: { known } },
    detect: (read) => {
      lastError = read.comments?.error ? read.comments : null;
      if (lastError) failed += 1;
      return read.comments?.fresh?.find((f) => f.marked);
    },
  });
  if (!w.seen) {
    // a comment may have been posted: a failing read is not "nobody posted"
    if (lastError?.permission) return { manual: true, detail: `comments could not be read while waiting, so nothing was measured: ${COMMENT_PERMISSION}` };
    if (lastError) return { ok: false, detail: `comments could not be read while waiting (${failed} reads failed): ${redact(lastError.error)}` };
    const out = notDone(w);
    return failed ? { ...out, detail: `${out.detail}; ${failed} comment reads failed while waiting` } : out;
  }
  const { seq, mine } = w.what;
  const { pageId, users } = w.read;
  if (mine) made.threads.push({ pageId, seq });
  else {
    made.restore.push(async () => {
      ctx.say(REMOTE_COMMENT_UNDO_TEXT);
      const start = ctx.now();
      for (;;) {
        const read = await readSignals(ctx, { comments: { known } });
        if (read.pageId === pageId && !read.comments.error && !read.comments.fresh.some((f) => f.seq === seq)) return;
        if (ctx.now() - start >= UNDO_WAIT_MS || ctx.stopRequested?.()) break;
        await ctx.sleep(TIMES.COMMENT_POLL_MS);
      }
      throw new Error(`1 comment thread (#${seq}) written by the other account is left: delete it there`);
    });
  }
  if (!(users?.sessions >= 2)) return { manual: true, detail: ONE_SESSION };
  const o = await remoteWindow(ctx, w);
  return remoteResult(o, w, `new comment seen; sessions ${users.sessions}; thread owner is this user: ${mine ? 'yes' : 'no'}; ${signalText(o)} (this check cannot tell which tab wrote the comment)`);
}, TIMES.REMOTE_WINDOW_MS);

const guarded = (run) => async (ctx) => {
  try {
    return await run(ctx);
  } catch (e) {
    return { ok: false, detail: `threw: ${errText(e)}` };
  }
};

export const signalChecks = Object.freeze({
  control: guarded(control),
  script: guarded(script),
  toolShape: guarded(toolShape),
  toolTokens: guarded(toolTokens),
  toolColour: guarded(toolColour),
  toolOtherPage: guarded(toolOtherPage),
  toolComment: guarded(toolComment),
  personEdit: guarded(personEdit),
  remoteEdit: guarded(remoteEdit),
  remoteComment: guarded(remoteComment),
});
