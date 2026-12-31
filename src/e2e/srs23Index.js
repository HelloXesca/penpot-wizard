// E2E-only. SRS-23 step 3: the project index in a running Penpot (AC-2, AC-3, AC-5, AC-8, AC-12,
// AC-9, AC-19(1), AC-19(3)). Every check builds its own index over ctx.send, with its own privacy
// gate, so the app's index and privacy setting are not touched. INDEX-write, -kinds, -late-change,
// -wait, CARD-create and NOTE-limit change the file and remove what they made: run them on a file made by the
// run. CARD-create also adds two chats to the list and removes them. Results hold counts and times
// only, never names or text.
import { createSkillFsTools } from '@/assets/tools/skillFsTools.js';
import { createProjectIndex, LIMITS } from '@/projectSearch/index.js';
import { bindPluginSignals } from '@/projectSearch/signals.js';
import { createLiveReader, PARTS } from '@/projectSearch/source.js';
import { buildProjectTree } from '@/projectSearch/tree.js';
import { MAX_OVERVIEW_CHARS } from '@/projectSearch/render.js';
import { PRIVACY_REFUSED } from '@/projectSearch/search.js';
import { MAX_NOTE } from '@/projectSearch/notes.js';
import { turnSummary } from '@/projectSearch/summary.js';
import { beginSearchTurn } from '@/projectSearch/turn.js';
import { $pendingApprovals, respondToApproval } from '@/stores/approvalStore.js';
import { createConversationMetadata, deleteConversationMetadata } from '@/stores/conversationsMetadataStore.js';
import { projectSearchOn, setProjectSearchOn } from '@/projectSearch/switch.js';
import { getDefaultGrepRunner } from '@/skills/grepRunner.js';
import { MARKER_PREFIX, SRS23_PROBE } from '@/plugin/e2eSrs23Probe.js';
import { errText, probe, stats } from './srs23Engine.js';

const RUNS = 5;
const SEARCH_LIMIT_MS = 1000; // NFR-1
const CATCH_UP_LIMIT_MS = 10000; // FR-2.5
const POLL_MS = 25;
const QUIET_MS = 4000; // no mark for this long before a change: a save comes 3 to 4 s after a write
const SLOW_MS = 1500;
const WAIT_LIMIT_MS = LIMITS.waitMs; // the product's: all of /project is waited for
const MARKER_SET = `${MARKER_PREFIX}index-set`;
const MARKER_TOKEN = 'e2e.srs23.index';
const AS = Object.freeze({ experimental_context: { delegationChain: ['e2e'] } });

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** Waits on the harness clock and in real time: the index uses real timers. */
const tickOf = (ctx) => Promise.all([ctx.sleep(POLL_MS), pause(POLL_MS)]);

/** True as soon as `done()` is, false after `ms`. */
async function until(ctx, done, ms, each) {
  const end = Date.now() + ms;
  for (;;) {
    if (done()) return true;
    if (Date.now() > end) return false;
    await each?.();
    await tickOf(ctx);
  }
}

/** The three tools over `index`, for an agent with no skills. */
function toolsFor(index, gate) {
  const [glob, read, grep] = createSkillFsTools({
    getSnapshot: () => ({ perAgent: { e2e: { visible: [] } } }),
    recordUse() {},
    runner: getDefaultGrepRunner(),
    project: { isOn: projectSearchOn, provider: index, gate },
  });
  return {
    glob: (args) => glob.function(args, AS),
    read: (args) => read.function(args, AS),
    grep: (args) => grep.function(args, AS),
  };
}

/**
 * An index of its own, listening to the plugin. `hold()` delays the replies of the next reads until
 * `release()`; `delayMs` delays every reply.
 */
function ownIndex(ctx, { canRead = () => true, limits = {}, auto = true, send = ctx.send } = {}) {
  const live = createLiveReader({ send });
  const kit = { marks: [], phases: new Set(), delayMs: 0, stuck: false, release() {} };
  let held = null;
  kit.hold = () => {
    held = new Promise((resolve) => {
      kit.release = () => {
        held = null;
        resolve();
      };
    });
  };
  const reader = {
    ...live,
    read: async (...args) => {
      if (kit.stuck) return new Promise(() => {});
      const snapshot = await live.read(...args);
      if (held) await held;
      if (kit.delayMs) await pause(kit.delayMs);
      return snapshot;
    },
  };
  const index = createProjectIndex({
    reader,
    canRead,
    auto,
    now: ctx.now,
    limits: { ...LIMITS, ...limits },
    onChange: (state) => state.sources.forEach((s) => kit.phases.add(s.phase)),
  });
  const marked = {
    ...index,
    markDirty: (key, reason) => {
      kit.marks.push({ reason, at: Date.now() });
      index.markDirty(key, reason);
    },
  };
  kit.index = index;
  kit.unbind = bindPluginSignals(marked);
  kit.file = () => index.view().state.sources.project;
  kit.clean = (ms = CATCH_UP_LIMIT_MS) => until(ctx, () => !kit.file().dirty && !kit.file().building, ms);
  /** Clean, and no mark for a while: the save of an earlier change has arrived. */
  kit.quiet = () => {
    const quietMs = ctx.indexQuietMs ?? QUIET_MS;
    const since = Date.now();
    return until(ctx, () => !kit.file().dirty && Date.now() - Math.max(since, kit.marks.at(-1)?.at ?? 0) >= quietMs, 40000);
  };
  return kit;
}

/** Switch on for the check, and the own index of the check built and quiet. */
async function withIndex(ctx, options, body) {
  const before = projectSearchOn();
  setProjectSearchOn(true);
  const kit = ownIndex(ctx, options);
  try {
    // With auto: false nothing is scheduled, so the check runs the build itself.
    if (options.auto === false) await kit.index.updateStart('project');
    else {
      kit.index.start();
      await kit.clean(30000);
    }
    return await body(kit);
  } finally {
    kit.release();
    kit.unbind();
    setProjectSearchOn(before);
  }
}

const built = (ctx, body, options = {}) =>
  withIndex(ctx, options, async (kit) => {
    await kit.index.refreshLists();
    if (!(await kit.clean(30000)) || !kit.file().indexed) return { ok: false, detail: `the index was not built: ${errText(new Error(kit.file().error ?? 'still building'))}` };
    return body(kit, toolsFor(kit.index));
  });

async function createSet(ctx) {
  const reply = await ctx.send(ctx.ClientQueryType.CREATE_TOKENS_SET, {
    name: MARKER_SET,
    activate: false,
    tokens: [{ name: MARKER_TOKEN, type: 'number', value: '1' }],
  });
  if (!reply?.payload?.setId) throw new Error('the token set was not created');
  return reply.payload.setId;
}
const removeSet = (ctx, setId) => ctx.send(ctx.ClientQueryType.REMOVE_TOKENS_SET, { setId });

const dirtyFile = (out) => (out.payload.dirty ?? []).some((d) => d.source === '/project');
const found = async (tools) => (await tools.grep({ pattern: MARKER_TOKEN })).payload.results?.length > 0;

async function gate(ctx) {
  const before = projectSearchOn();
  setProjectSearchOn(true);
  let sent = 0;
  let open = false;
  const kit = ownIndex(ctx, {
    canRead: () => open,
    send: (...args) => {
      sent += 1;
      return ctx.send(...args);
    },
  });
  try {
    const tools = toolsFor(kit.index, () => (open ? null : PRIVACY_REFUSED));
    kit.index.beginTurn();
    kit.index.markDirty();
    await kit.index.load({ waitForFresh: true });
    const refused = (await tools.glob({ pattern: '/project/**' })).message === PRIVACY_REFUSED;
    await pause(LIMITS.debounceMs * 2);
    const sentClosed = sent;
    open = true;
    kit.index.start();
    const ran = (await kit.clean(30000)) && kit.file().indexed;
    return { ok: refused && sentClosed === 0 && ran, detail: `gate closed: tools refused ${refused}, messages sent ${sentClosed}; gate open: build ran ${ran}` };
  } finally {
    kit.unbind();
    setProjectSearchOn(before);
  }
}

const itemCount = (index) => {
  const [{ assets } = {}] = index.view().sources;
  return PARTS.map((p) => `${p} ${assets?.[p]?.length ?? 0}`).join(', ');
};

async function firstBuild(ctx) {
  const times = [];
  const phases = new Set();
  let items = '';
  let failed = 0;
  for (let i = 0; i < RUNS; i += 1) {
    await withIndex(ctx, {}, async (kit) => {
      if (!kit.file().indexed) failed += 1;
      else times.push(Math.round(kit.file().firstBuildMs));
      items = itemCount(kit.index);
      kit.phases.forEach((p) => phases.add(p));
    });
  }
  const s = stats(times);
  const seen = phases.has('indexing') && phases.has('clean');
  return { ok: !failed && seen, detail: `${RUNS} builds, ${failed} failed; median ${s.median} ms, slowest ${s.max} ms; phases ${[...phases].join(', ')}; items: ${items}` };
}

const searchTime = (ctx) =>
  built(ctx, async (kit, tools) => {
    const times = { glob: [], grep: [], read: [] };
    let failed = 0;
    const timed = async (list, call) => {
      const t0 = ctx.now();
      const out = await call();
      list.push(Math.round(ctx.now() - t0));
      if (!out.success) failed += 1;
    };
    for (let i = 0; i < RUNS; i += 1) {
      await timed(times.glob, () => tools.glob({ pattern: '/project/**' }));
      await timed(times.grep, () => tools.grep({ pattern: 'id:', outputMode: 'content' }));
      await timed(times.read, () => tools.read({ path: '/project/overview.md' }));
    }
    const show = (list) => `median ${stats(list).median} ms, slowest ${stats(list).max} ms`;
    const fast = Object.values(times).every((list) => Math.max(...list) < SEARCH_LIMIT_MS);
    return { ok: !failed && fast, detail: `with the revision check: glob ${show(times.glob)}; content grep ${show(times.grep)}; read ${show(times.read)}${failed ? `; ${failed} calls failed` : ''}` };
  });

const memory = (ctx) =>
  built(ctx, async (kit) => {
    const view = kit.index.view();
    const tree = buildProjectTree(view);
    const snapshot = JSON.stringify(view.sources).length;
    const text = tree.entries.reduce((n, e) => n + e.text.length + e.path.length, 0);
    return { ok: true, detail: `${tree.entries.length} files; snapshot ${snapshot} characters, file texts and paths ${text} characters (report only, no budget set)` };
  });

const write = (ctx) =>
  built(ctx, async (kit, tools) => {
    if (!(await kit.quiet())) return { ok: false, detail: 'the file did not get quiet' };
    let setId = null;
    try {
      kit.hold();
      const t0 = Date.now();
      let msDirty = null;
      const watch = until(ctx, () => kit.file().dirty, CATCH_UP_LIMIT_MS).then((d) => (d ? (msDirty = Date.now() - t0) : null));
      setId = await createSet(ctx);
      await watch;
      const partial = await tools.grep({ pattern: 'id:' });
      const marked = (partial.payload.results ?? []).every((r) => r.outOfDate);
      kit.release();
      const clean = await kit.clean();
      const msClean = Date.now() - t0;
      const after = await tools.grep({ pattern: MARKER_TOKEN });
      const isFound = (after.payload.results?.length ?? 0) > 0;
      const ok = partial.payload.status === 'partial' && dirtyFile(partial) && marked && clean && !dirtyFile(after) && isFound;
      return {
        ok,
        detail: `after the write: partial ${partial.payload.status === 'partial'}, file named ${dirtyFile(partial)}, matches marked ${marked}; dirty after ${msDirty} ms, clean after ${msClean} ms (limit ${CATCH_UP_LIMIT_MS}); then dirty entry ${dirtyFile(after)}, new token found ${isFound}`,
      };
    } finally {
      kit.release();
      if (setId) await removeSet(ctx, setId);
    }
  });

/** One kind of change: a quiet index, the change, the time until it is dirty and then clean again. */
async function change(ctx, kit, make) {
  if (!(await kit.quiet())) return { line: 'the file did not get quiet', ok: false };
  const from = kit.marks.length;
  kit.hold();
  const t0 = Date.now();
  let msDirty = null;
  let undo;
  try {
    const watch = until(ctx, () => kit.file().dirty, CATCH_UP_LIMIT_MS, async () => {
      // The revision number is the other way to see it (FR-2.9): give the save event 5 s first.
      if (Date.now() - t0 > 5000) await kit.index.checkRevn();
    }).then((d) => (d ? (msDirty = Date.now() - t0) : null));
    undo = await make();
    await watch;
    kit.release();
    const clean = await kit.clean();
    const reasons = [...new Set(kit.marks.slice(from).map((m) => m.reason))].join('+') || 'revn';
    return { ok: msDirty !== null && clean, line: `dirty ${msDirty === null ? 'never' : `after ${msDirty} ms`} (${reasons}), clean ${clean}` };
  } finally {
    kit.release();
    await undo?.();
  }
}

const kinds = (ctx) =>
  built(ctx, async (kit) => {
    // With the page named, the wrong-page guard is not tripped by what an agent read earlier.
    const { pageId } = await probe(ctx, SRS23_PROBE.SIGNALS, { op: 'read' });
    const deleteShape = (shapeId) => () => ctx.send(ctx.ClientQueryType.DELETE_SHAPE, { pageId, shapeId });
    const cases = {
      'draw tool': async () => {
        const reply = await ctx.send(ctx.ClientQueryType.DRAW_SHAPE, { pageId, shapeType: 'rectangle', params: { name: `${MARKER_PREFIX}index`, x: 0, y: 0, width: 10, height: 10 } });
        const id = reply?.payload?.shape?.id;
        if (!id) throw new Error('the shape was not drawn');
        return deleteShape(id);
      },
      'script run': async () => {
        const r = await ctx.run(`const s = penpot.createRectangle(); s.name = ${JSON.stringify(`${MARKER_PREFIX}index`)}; return s.id;`, { surface: 'penpot' });
        if (!r.success || typeof r.result !== 'string') throw new Error('the script failed');
        return deleteShape(r.result);
      },
      'edit past the gate': async () => {
        const { shapeId } = await probe(ctx, SRS23_PROBE.SIGNALS, { op: 'touch' });
        return () => probe(ctx, SRS23_PROBE.SIGNALS, { op: 'untouch', shapeId });
      },
    };
    const lines = [];
    let ok = true;
    for (const [name, make] of Object.entries(cases)) {
      let out;
      try {
        out = await change(ctx, kit, make);
      } catch (e) {
        out = { ok: false, line: errText(e) };
      }
      ok &&= out.ok;
      lines.push(`${name}: ${out.line}`);
    }
    return { ok, detail: lines.join('; ') };
  });

const lateChange = (ctx) =>
  built(
    ctx,
    async (kit, tools) => {
      let setId = null;
      try {
        kit.delayMs = SLOW_MS;
        const running = kit.index.updateStart('project');
        await pause(SLOW_MS / 3); // the plugin has read by now; only its reply is late
        setId = await createSet(ctx);
        await running;
        const stayed = kit.file().dirty;
        kit.delayMs = 0;
        const next = await tools.glob({ pattern: '/project/**' });
        await kit.index.updateStart('project');
        const clean = !kit.file().dirty;
        const isFound = await found(tools);
        return {
          ok: stayed && next.payload.status === 'partial' && dirtyFile(next) && clean && isFound,
          detail: `write during a ${SLOW_MS} ms update: dirty when it ended ${stayed}; next search names the file ${dirtyFile(next)}; second update clean ${clean}, new token found ${isFound}`,
        };
      } finally {
        if (setId) await removeSet(ctx, setId);
      }
    },
    // No update by itself: the check starts both, so the order is certain.
    { auto: false }
  );

const wait = (ctx) =>
  built(
    ctx,
    async (kit, tools) => {
      let setId = null;
      try {
        if (!(await kit.quiet())) return { ok: false, detail: 'the file did not get quiet' };
        setId = await createSet(ctx);
        const t0 = Date.now();
        const out = await tools.grep({ pattern: MARKER_TOKEN, waitForFresh: true });
        const ms = Date.now() - t0;
        const fresh = !dirtyFile(out) && (out.payload.results?.length ?? 0) > 0;
        await kit.quiet();
        kit.stuck = true;
        kit.index.markDirty('project', 'check');
        const t1 = Date.now();
        const late = await tools.grep({ pattern: 'id:', waitForFresh: true });
        const msLimit = Date.now() - t1;
        return {
          ok: fresh && dirtyFile(late) && msLimit >= WAIT_LIMIT_MS - POLL_MS,
          detail: `after a write, waitForFresh answered in ${ms} ms, file clean and token found ${fresh}; with a read that never ends it answered in ${msLimit} ms (limit ${WAIT_LIMIT_MS}), file named ${dirtyFile(late)}`,
        };
      } finally {
        if (setId) await removeSet(ctx, setId);
      }
    },
    { limits: { waitMs: WAIT_LIMIT_MS } }
  );

const lists = (ctx) =>
  built(ctx, async (kit, tools) => {
    const t0 = ctx.now();
    await kit.index.refreshLists();
    const ms = Math.round(ctx.now() - t0);
    const read = kit.index.view().state.lists;
    const probed = await probe(ctx, SRS23_PROBE.READ, { lists: true, entries: true });
    const { connected = [], available = [] } = probed.entries?.file?.lists ?? {};
    const ids = new Set(connected.map((l) => l.id));
    const notConnected = (available ?? []).filter((l) => !ids.has(l.id)).length;
    const same = read.phase === 'done' && read.connected.length === connected.length && read.notConnected.length === notConnected;
    let complete = 0;
    for (let i = 0; i < 10; i += 1) {
      const out = await tools.glob({ pattern: '/project/**' });
      if (out.payload.status === 'complete') complete += 1;
    }
    // Connected libraries are searched (step 4): only one that is not connected forbids "complete".
    const honest = !read.notConnected.length || complete === 0;
    const detail = `lists read in ${ms} ms; connected ${read.connected.length} (probe ${connected.length}), not connected ${read.notConnected.length} (probe ${notConnected}); ${complete} of 10 searches complete`;
    return { ok: same && honest, warn: same && honest && !read.connected.length, detail };
  });

async function fileState(ctx) {
  const read = await probe(ctx, SRS23_PROBE.READ, { sources: ['local'], parts: [...PARTS] });
  const signals = await probe(ctx, SRS23_PROBE.SIGNALS, { op: 'read' });
  const keys = await probe(ctx, SRS23_PROBE.SIGNALS, { op: 'keys' });
  return { hash: read.hash, revn: signals.revn, keys: JSON.stringify(keys) };
}

async function readOnly(ctx) {
  const before = await fileState(ctx);
  return built(ctx, async (kit, tools) => {
    let failed = 0;
    for (let i = 0; i < 20; i += 1) {
      const calls = [
        () => tools.glob({ pattern: '/project/**' }),
        () => tools.grep({ pattern: 'id:' }),
        () => tools.read({ path: '/project/overview.md' }),
      ];
      if (!(await calls[i % 3]()).success) failed += 1;
    }
    const after = await fileState(ctx);
    const same = before.hash === after.hash && before.revn === after.revn && before.keys === after.keys;
    return {
      ok: same && !failed,
      detail: `build and 20 searches, ${failed} failed; content hash unchanged ${before.hash === after.hash}; revn unchanged ${before.revn === after.revn}; plugin data keys unchanged ${before.keys === after.keys}`,
    };
  });
}

const summary = (ctx) =>
  built(ctx, async (kit) => {
    const view = kit.index.view();
    const text = turnSummary(view);
    const [{ assets }] = view.sources;
    const counts = buildProjectTree(view).sources.find((s) => s.kind === 'file').counts;
    const stated = text.match(/This file: (\d+) components?, (\d+) colours?, (\d+) typograph(?:y|ies), (\d+) tokens?/)?.slice(1).map(Number);
    // Variant sets count as one component, as in the tree.
    const expected = [counts.components ?? 0, assets.colors.length, assets.typographies.length, assets.tokens.length];
    const right = JSON.stringify(stated) === JSON.stringify(expected);
    return {
      ok: right && text.length <= MAX_OVERVIEW_CHARS,
      detail: `summary of ${text.length} characters (limit ${MAX_OVERVIEW_CHARS}); counts in it ${stated?.join(', ')}; in the index ${expected.join(', ')}`,
    };
  });

/** The app's own create-component tool, with the question before creating (toolsStore.js). */
async function appCreateComponent() {
  const { initializeTools, getToolById } = await import('@/stores/toolsStore.js');
  await initializeTools();
  return (input, options) => getToolById('create-component').instance.execute(input, options);
}

const CARD_LABELS = Object.freeze({ decline: 'Do not create', always: 'Create, and do not ask again in this chat' });

/** Answers the card with its button in the page; without one, through the store. */
function answerCard(request, answer) {
  const button = [...(globalThis.document?.querySelectorAll('[role="alertdialog"] button') ?? [])].find((b) => b.textContent === CARD_LABELS[answer]);
  if (button) button.click();
  else respondToApproval(request.id, answer === 'always' ? 'always' : false);
  return !!button;
}

const card = (ctx) =>
  built(ctx, async (kit, tools) => {
    const create = ctx.runTool ?? (await appCreateComponent());
    const reader = createLiveReader({ send: ctx.send });
    const components = async () => (await reader.read(reader.refs()[0])).assets.components.length;
    const { pageId } = await probe(ctx, SRS23_PROBE.SIGNALS, { op: 'read' });
    const chats = [createConversationMetadata('e2e'), createConversationMetadata('e2e')];
    const made = { shapes: [], components: [] };
    const stop = new AbortController();
    let inPage = true;

    /** One creation after a search that was partial for indexing; `answer` presses the card, if any. */
    async function attempt(chat, answer) {
      const drawn = await ctx.send(ctx.ClientQueryType.DRAW_SHAPE, { pageId, shapeType: 'rectangle', params: { name: `${MARKER_PREFIX}card`, x: 0, y: 0, width: 10, height: 10 } });
      const shapeId = drawn?.payload?.shape?.id;
      if (!shapeId) throw new Error('the shape was not drawn');
      made.shapes.push(shapeId);
      beginSearchTurn(chat);
      kit.hold();
      kit.index.markDirty('project', 'check');
      const search = await tools.glob({ pattern: '/project/**' });
      kit.release();
      const before = await components();
      let done = null;
      const running = create({ shapeIds: [shapeId], name: `${MARKER_PREFIX}card` }, { abortSignal: stop.signal }).then((out) => {
        done = out;
      });
      const pending = () => $pendingApprovals.get().find((r) => r.toolId === 'create-component');
      await until(ctx, () => done || pending(), 10000);
      const request = pending();
      if (request) {
        await pause(POLL_MS); // the card renders
        inPage = answerCard(request, answer) && inPage;
      }
      await running;
      const { componentId, mainInstanceId } = done?.payload ?? {};
      if (componentId) made.components.push(componentId);
      // Penpot may wrap the shape in a new board: that is what stays on the page.
      if (mainInstanceId && mainInstanceId !== shapeId) made.shapes.push(mainInstanceId);
      return { partial: dirtyFile(search), asked: !!request, added: (await components()) - before };
    }

    try {
      const declined = await attempt(chats[0], 'decline');
      const always = await attempt(chats[0], 'always');
      const after = await attempt(chats[0], 'decline');
      const other = await attempt(chats[1], 'decline');
      const ok =
        [declined, always, after, other].every((a) => a.partial) &&
        declined.asked && declined.added === 0 &&
        always.asked && always.added === 1 &&
        !after.asked && after.added === 1 &&
        other.asked && other.added === 0;
      const line = (name, a) => `${name}: asked ${a.asked}, components added ${a.added}`;
      return {
        ok,
        warn: ok && !inPage,
        detail: `${line('"Do not create"', declined)}; ${line('"do not ask again"', always)}; ${line('next in the same chat', after)}; ${line('another chat', other)}; card buttons in the page ${inPage}`,
      };
    } finally {
      stop.abort();
      kit.release();
      for (const componentId of made.components) await ctx.send(ctx.ClientQueryType.DELETE_COMPONENT, { componentId });
      for (const shapeId of made.shapes) await ctx.send(ctx.ClientQueryType.DELETE_SHAPE, { pageId, shapeId });
      chats.forEach(deleteConversationMetadata);
    }
  });

/** AC-11: the note limit, on a marker component that is made and removed. */
const noteLimit = (ctx) =>
  built(ctx, async (kit, tools) => {
    const { pageId } = await probe(ctx, SRS23_PROBE.SIGNALS, { op: 'read' });
    const name = `${MARKER_PREFIX}note`;
    const atLimit = `${'n'.repeat(MAX_NOTE - 5)}zzend`;
    let shapeId = null;
    let componentId = null;
    let mainId = null;
    try {
      const drawn = await ctx.send(ctx.ClientQueryType.DRAW_SHAPE, { pageId, shapeType: 'rectangle', params: { name, x: 0, y: 0, width: 10, height: 10 } });
      shapeId = drawn?.payload?.shape?.id ?? null;
      if (!shapeId) throw new Error('the shape was not drawn');
      const made = await ctx.send(ctx.ClientQueryType.CREATE_COMPONENT, { shapeIds: [shapeId], name });
      ({ componentId = null, mainInstanceId: mainId = null } = made?.payload ?? {});
      if (!componentId) throw new Error('the component was not made');

      const saved = await ctx.send(ctx.ClientQueryType.MODIFY_COMPONENT, { componentId, annotation: atLimit });
      const readBack = saved?.payload?.annotation === atLimit;
      await kit.index.updateStart('project');
      const page = await tools.read({ path: `/project/components/${name}.md` });
      const readInFull = JSON.stringify(page.payload).includes(atLimit);
      const long = await ctx.send(ctx.ClientQueryType.MODIFY_COMPONENT, { componentId, annotation: `${atLimit}x` });
      const refused = !long?.success && String(long?.message).includes(String(MAX_NOTE + 1));

      // Past our tool: what Penpot itself takes. The emoji count 1 or 2 each, by how it counts.
      const rawNote = (note) => probe(ctx, SRS23_PROBE.SIGNALS, { op: 'note', componentId, note });
      await rawNote(atLimit);
      const over = await rawNote(`${atLimit}x`);
      const emoji = await rawNote(`${'n'.repeat(MAX_NOTE - 10)}${'\u{1F600}'.repeat(10)}`);
      const ok = readBack && readInFull && refused;
      const raw = (r) => `threw ${r.threw}, stored ${r.stored}, kept length ${r.keptLength}`;
      return {
        ok,
        warn: ok && over.stored,
        detail: `${MAX_NOTE} characters: read back equal ${readBack}, in full in read ${readInFull}; ${MAX_NOTE + 1} by our tool refused with the length ${refused}; raw API, ${MAX_NOTE + 1}: ${raw(over)}; raw API, ${MAX_NOTE} visible with 10 emoji (length ${MAX_NOTE + 10}): ${raw(emoji)}`,
      };
    } finally {
      if (componentId) await ctx.send(ctx.ClientQueryType.DELETE_COMPONENT, { componentId });
      for (const id of new Set([shapeId, mainId])) if (id) await ctx.send(ctx.ClientQueryType.DELETE_SHAPE, { pageId, shapeId: id });
    }
  });

export const indexChecks = Object.freeze({ gate, firstBuild, searchTime, memory, summary, write, kinds, lateChange, wait, lists, readOnly, card, noteLimit });
