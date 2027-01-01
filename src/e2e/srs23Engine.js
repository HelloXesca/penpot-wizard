// E2E-only. Panel side of the SRS-23 measurement checks: probe calls, the quiet period, the
// observation window, waiting for a person and cleanup. Waits use ctx.sleep, round trips ctx.now(),
// signal times come from the plugin replies (t), so the tests can run on a fake clock.
import { SRS23_PROBE, MARKER_PREFIX, FIXTURE_COLOUR } from '@/plugin/e2eSrs23Probe.js';
import { message, withCleanup } from './researchChecks.js';

export const TIMES = Object.freeze({
  POLL_MS: 200, // revn and marker polling; the achieved gap is reported in every result
  QUIET_MS: 6000, // no save and no revn change for this long before a measurement (user saves took 3.2 to 4.1 s, SRS-23 7.1)
  QUIET_MAX_MS: 40000,
  WINDOW_MS: 12000, // how long a signal is waited for after an automatic change
  AFTER_SAVE_MS: 2000, // keep polling revn this long after the first save, then end the window
  CONTROL_MS: 8000,
  PERSON_WAIT_MS: 120000, // how long a person has for one step
  REMOTE_WINDOW_MS: 20000, // SRS-23 7.1 waited about 15 s for a save after an edit from another tab
  COMMENT_POLL_MS: 1000, // findCommentThreads may ask the backend: poll slowly
  SAY_EVERY_MS: 5000,
  LIB_POLL_MS: 300, LIB_START_WAIT_MS: 180000, LIB_SEEN_WAIT_MS: 30000, LIB_STEP_GAP_MS: 3000,
  LIB_RUN_MAX_MS: 240000, // how long the watcher follows a writer that started (it waits LIB_SEEN_WAIT_MS before removing)
});

export const COLOUR_FIXTURE_TEXT = `needs a library colour named exactly "${FIXTURE_COLOUR}" in THIS file: Assets > Local library > Colors > +, any plain colour, then rerun. The plugin API cannot delete library colours, so the check never creates one. Delete it by hand when the tests are finished.`;

/**
 * Plugin and Penpot messages quote library, page and people names, and results are posted to the
 * driver: everything from the first quote to the last goes, so a name with a quote leaves no tail.
 */
export function redact(text) {
  let s = String(text ?? '');
  const first = s.search(/["“”]/);
  if (first >= 0) {
    const last = Math.max(s.lastIndexOf('"'), s.lastIndexOf('“'), s.lastIndexOf('”'));
    s = `${s.slice(0, first)}"..."${last > first ? s.slice(last + 1) : ''}`;
  }
  return s.replace(/(^|[\s(:=])'[\s\S]*'(?=$|[\s.,:;)!?])/, "$1'...'");
}

/** A thrown error as it may appear in a result. */
export const errText = (e) => redact(message(e));

export function stats(list) {
  const s = [...list].sort((a, b) => a - b);
  return { n: s.length, median: s.length ? s[Math.floor(s.length / 2)] : 0, max: s.length ? s[s.length - 1] : 0, first: list[0] ?? 0 };
}

export async function probe(ctx, type, payload = {}, timeoutMs = 20000) {
  let reply;
  try {
    reply = await ctx.send(type, payload, { timeoutMs });
  } catch {
    throw new Error(`probe ${type} timed out after ${timeoutMs} ms`);
  }
  if (reply?.success !== true) {
    const why = redact(reply?.message ?? 'no reply');
    const err = new Error(`probe ${type} failed: ${why}`);
    if (/unknown command/i.test(why)) {
      err.unavailable = true;
      err.message = `this plugin build has no SRS-23 probes: use npm run build:e2e:srs23 (${why})`;
    }
    throw err;
  }
  return reply.payload;
}

/** An agent tool query, the same message the tool sends. */
export const tool = (ctx, type, payload = {}) => ctx.send(ctx.ClientQueryType[type], payload);

const PAST_END = Number.MAX_SAFE_INTEGER;

/** Once per harness run: listeners on, then one warm-up script so the session checkpoint is taken first. */
export async function startWatch(ctx) {
  if (ctx.store.srs23) return ctx.store.srs23;
  const started = await probe(ctx, SRS23_PROBE.SIGNALS, { op: 'start' });
  const why = started.unsupported?.contentsave;
  if (why !== undefined) {
    ctx.store.srs23 = { supported: false, skip: true, detail: `this Penpot has no contentsave event: ${redact(why)}`, cursor: 0 };
    return ctx.store.srs23;
  }
  let note = '';
  try {
    const r = await ctx.run('return 0', { surface: 'penpot' });
    if (!r.success) note = `warm-up script failed: ${redact(r.error?.message)}`;
  } catch (e) {
    note = `warm-up script failed: ${errText(e)}`;
  }
  const { total } = await probe(ctx, SRS23_PROBE.SIGNALS, { op: 'read', from: PAST_END });
  ctx.store.srs23 = { supported: true, warm: !note, note, cursor: total };
  return ctx.store.srs23;
}

export async function readSignals(ctx, extra = {}) {
  const read = await probe(ctx, SRS23_PROBE.SIGNALS, { op: 'read', from: ctx.store.srs23?.cursor ?? 0, ...extra });
  if (ctx.store.srs23) ctx.store.srs23.cursor = read.total;
  return read;
}

/**
 * Waits for QUIET_MS without a save, rollback or revn change. With expectSave the save of the
 * caller's own change (stamped at or after `since`, the plugin time read before it) must have arrived.
 */
export async function quiet(ctx, { expectSave = false, since } = {}) {
  let read = await readSignals(ctx);
  const start = read.t;
  const from = since ?? start;
  let last = start;
  let revn = read.revn;
  let sawSave = false;
  for (;;) {
    for (const e of read.events) {
      last = Math.max(last, e.t);
      if (e.ev === 'contentsave' && e.t >= from) sawSave = true;
    }
    if (read.revn !== revn) {
      revn = read.revn;
      last = read.t;
    }
    const out = { waitedMs: read.t - start, sawSave, revn };
    if (read.t - last >= TIMES.QUIET_MS && (!expectSave || sawSave)) return { ok: true, ...out };
    if (read.t - start >= TIMES.QUIET_MAX_MS) return { ok: false, ...out };
    await ctx.sleep(TIMES.POLL_MS);
    read = await readSignals(ctx);
  }
}

export const notQuiet = (q, expectSave) => (expectSave && !q.sawSave
  ? 'not measured: the save of the setup never arrived'
  : `not measured: the file was not quiet for ${TIMES.QUIET_MS} ms within ${TIMES.QUIET_MAX_MS} ms`);

/** Polls until the window is over. `first` is a read already made (it may hold the signal). */
export async function watchWindow(ctx, { t0, revn0, windowMs = TIMES.WINDOW_MS, afterSaveMs = TIMES.AFTER_SAVE_MS, pollMs = TIMES.POLL_MS, first }) {
  const o = {
    limitMs: windowMs, windowMs: 0, saves: 0, firstSaveMs: null, strays: 0, rollbacks: 0, revn0, revn1: revn0,
    revnChangedMs: null, revnAfterPrevMs: null, revnUnreadable: revn0 === null, polls: 0, pollGapMs: pollMs,
  };
  const gaps = [];
  let lastOld = t0;
  let prevT = null;
  let firstSaveT = null;
  let read = first ?? await readSignals(ctx);
  for (;;) {
    o.polls += 1;
    if (prevT !== null) gaps.push(read.t - prevT);
    prevT = read.t;
    for (const e of read.events) {
      if (e.t < t0) o.strays += 1;
      else if (e.ev === 'contentrollback') o.rollbacks += 1;
      else {
        o.saves += 1;
        if (firstSaveT === null) {
          firstSaveT = e.t;
          o.firstSaveMs = e.t - t0;
        }
      }
    }
    if (read.revn === null) o.revnUnreadable = true;
    else {
      o.revn1 = read.revn;
      if (o.revnChangedMs === null && revn0 !== null) {
        if (read.revn === revn0) lastOld = read.t;
        else {
          o.revnChangedMs = read.t - t0;
          o.revnAfterPrevMs = lastOld - t0;
        }
      }
    }
    o.windowMs = read.t - t0;
    if (o.windowMs >= windowMs || (firstSaveT !== null && read.t - firstSaveT >= afterSaveMs)) break;
    await ctx.sleep(pollMs);
    read = await readSignals(ctx);
  }
  if (gaps.length) o.pollGapMs = stats(gaps).median;
  return o;
}

/** Sends one change and watches for its signals. t0 is taken before the change is sent. */
export async function observe(ctx, change, opts = {}) {
  const r0 = await readSignals(ctx);
  const start = ctx.now();
  const result = await change();
  const changeMs = Math.round(ctx.now() - start);
  const o = await watchWindow(ctx, { ...opts, t0: r0.t, revn0: r0.revn });
  return { ...o, changeMs, result };
}

/** Shows `text` and polls until detect(read, baseline) is truthy, the time is over or Stop is pressed. */
export async function waitForEdit(ctx, { text, detect, waitMs = TIMES.PERSON_WAIT_MS, pollMs = TIMES.POLL_MS, extra = {} }) {
  const base = await readSignals(ctx, extra);
  ctx.say(text);
  let prev = base;
  let said = base.t;
  const gaps = [];
  // signals of polls before the edit was visible: they must not turn into "no signal"
  let earlySaves = 0;
  let earlyRevn = false;
  for (;;) {
    await ctx.sleep(pollMs);
    const read = await readSignals(ctx, extra);
    gaps.push(read.t - prev.t);
    const what = detect(read, base);
    if (what) {
      return { seen: true, what, seenAt: read.t, prevAt: prev.t, revnPrev: prev.revn, revnSeen: read.revn, read, pollGapMs: stats(gaps).median, earlySaves, earlyRevn };
    }
    if (ctx.stopRequested?.()) return { seen: false, stopped: true };
    if (read.t - base.t >= waitMs) return { seen: false };
    earlySaves += read.events.filter((e) => e.ev === 'contentsave').length;
    if (read.revn !== prev.revn) earlyRevn = true;
    if (read.t - said >= TIMES.SAY_EVERY_MS) {
      said = read.t;
      ctx.say(`${text}\n(waiting: ${Math.ceil((waitMs - (read.t - base.t)) / 1000)} s left)`);
    }
    prev = read;
  }
}

export const hasSignal = (o) => o.firstSaveMs !== null || o.revnChangedMs !== null;

export function signalText(o) {
  const save = o.firstSaveMs === null
    ? `contentsave NO (none in ${o.limitMs} ms)`
    : `contentsave yes +${o.firstSaveMs} ms (${o.saves} save${o.saves === 1 ? '' : 's'})`;
  let revn = `revn ${o.revn0}->${o.revn1} unchanged for ${o.windowMs} ms`;
  if (o.revnChangedMs !== null) revn = `revn ${o.revn0}->${o.revn1} changed +${o.revnChangedMs} ms (between +${o.revnAfterPrevMs} and +${o.revnChangedMs} ms)`;
  else if (o.revnUnreadable) revn = 'revn unreadable';
  return `${save}; ${revn}; poll ${o.pollGapMs} ms; rollbacks ${o.rollbacks}${o.strays ? `; strays ${o.strays}` : ''}`;
}

/** The fixture colour of the open file, or the reason it cannot be used. */
export async function colourFixture(ctx) {
  const { colors } = await probe(ctx, SRS23_PROBE.MARKERS, { where: 'local' });
  if (!colors.length) return { why: COLOUR_FIXTURE_TEXT };
  if (colors.length > 1) return { why: `${colors.length} colours are named "${FIXTURE_COLOUR}": keep one and make it one plain colour` };
  if (!colors[0].plain) return { why: `"${FIXTURE_COLOUR}" has a gradient or an image: make it one plain colour` };
  return { id: colors[0].id, original: colors[0].color };
}

const sameColour = (a, b) => String(a).toUpperCase() === String(b).toUpperCase();
export const otherColour = (current) => (sameColour(current, '#12AB34') ? '#12AB35' : '#12AB34');

/** Sets the fixture colour back when it differs; throws when it cannot be verified. */
export async function restoreColour(ctx, { id, original }) {
  const value = async () => (await probe(ctx, SRS23_PROBE.MARKERS, { where: 'local' })).colors.find((c) => c.id === id)?.color;
  if (sameColour(await value(), original)) return;
  await tool(ctx, 'MODIFY_LIBRARY_COLOR', { colorId: id, color: original });
  if (!sameColour(await value(), original)) throw new Error('fixture colour not restored');
}

const many = (n, what) => `${n} marker ${what}${n === 1 ? '' : 's'}`;

/**
 * Runs body(made, origin, stale); whatever happens, removes only what `made` lists and reports what is
 * left. `stale` holds marker shapes (current page) and pages of a crashed run: reported, never deleted.
 */
export async function withMade(ctx, body) {
  let origin;
  let leftovers = 0;
  let old;
  try {
    origin = (await probe(ctx, SRS23_PROBE.SIGNALS, { op: 'read', from: PAST_END })).pageId;
    let found = await probe(ctx, SRS23_PROBE.MARKERS, { where: 'local' });
    const assets = { components: found.components.map((c) => c.id), tokenSets: found.tokenSets.map((s) => s.id) };
    leftovers = assets.components.length + assets.tokenSets.length;
    if (leftovers) {
      await probe(ctx, SRS23_PROBE.CLEANUP, assets);
      found = await probe(ctx, SRS23_PROBE.MARKERS, { where: 'local' }); // a component takes its board along
    }
    old = { shapes: found.shapes ?? [], pages: found.pages ?? [] };
  } catch (e) {
    return e.unavailable ? { skip: true, detail: errText(e) } : { ok: false, detail: `threw: ${errText(e)}` };
  }

  const made = { components: [], shapes: [], tokenSets: [], threads: [], pages: [], sweep: false, restore: [] };
  let out;
  try {
    out = await body(made, origin, old);
  } catch (e) {
    out = e.unavailable ? { skip: true, detail: errText(e) } : { ok: false, detail: `threw: ${errText(e)}` };
  }

  const problems = [];
  const notes = leftovers ? [`removed ${leftovers} leftovers of an earlier run`] : [];
  if (old.shapes.length || old.pages.length) {
    notes.push(`left by a crashed run, not deleted: ${many(old.shapes.length, 'shape')} on this page (button "Clean up created shapes"), ${many(old.pages.length, 'page')} (delete by hand)`);
  }
  const { restore, ...items } = made; // functions cannot be posted to the plugin
  for (const f of restore) {
    try {
      await f();
    } catch (e) {
      problems.push(errText(e));
    }
  }
  try {
    const r = await probe(ctx, SRS23_PROBE.CLEANUP, { ...items, openPage: origin });
    for (const l of r.left) problems.push(`1 ${l.kind} left (${l.id}${l.why ? `, ${l.why}` : ''})`);
    problems.push(...r.errors.map(redact));
    if (r.swept) notes.push(`swept ${r.swept} shapes by name`);
    if (r.pageId !== origin) problems.push('NOT back on the starting page');
  } catch (e) {
    problems.push(`cleanup did not run: ${errText(e)}`);
  }
  if (notes.length) out = { ...out, detail: [out.detail, ...notes].join(' | ') };
  return withCleanup(out, problems);
}

/** One check result out of case results ({ line, ok } | { line, warn } | { line, manual }). */
export function worst(results) {
  const detail = results.map((r) => r.line).join(' || ');
  if (results.some((r) => r.ok === false)) return { ok: false, detail };
  if (results.some((r) => r.manual)) return { manual: true, detail };
  if (results.some((r) => r.warn)) return { warn: true, detail };
  return { ok: true, detail };
}

export const markerName = (suffix) => `${MARKER_PREFIX}${suffix}`;
