// E2E-only. SRS-23 step 4, package B (plan 3.2 B6): the screens in a running Penpot. Every check builds
// its own index over ctx.send, so the app's index is not touched. The checks that write draw one marker
// rectangle and remove it, and run only on a file whose name starts with "E2E". Results hold counts and
// times only, never names or text.
import { createSkillFsTools } from '@/assets/tools/skillFsTools.js';
import { createProjectIndex, LIMITS } from '@/projectSearch/index.js';
import { bindPluginSignals } from '@/projectSearch/signals.js';
import { createLiveReader } from '@/projectSearch/source.js';
import { buildProjectTree, createProjectVfs } from '@/projectSearch/tree.js';
import { readScreens } from '@/projectSearch/readers/screens.js';
import { oneLine } from '@/projectSearch/render.js';
import { projectSearchOn, setProjectSearchOn } from '@/projectSearch/switch.js';
import { getDefaultGrepRunner } from '@/skills/grepRunner.js';
import { escapeSkillDelimiters } from '@/skills/text.js';
import { MARKER_PREFIX, SRS23_PROBE } from '@/plugin/e2eSrs23Probe.js';
import { errText, probe } from './srs23Engine.js';

const SCREENS = 'project#screens';
const SLICE_LIMIT_MS = 50;
const CATCH_UP_LIMIT_MS = 10000; // FR-2.5
const BUILD_LIMIT_MS = 60000;
const POLL_MS = 25;
const STEADY_POLL_MS = 500;
const QUIET_MS = 4000; // a save comes 3 to 4 s after a write
const SLOW_MS = 1500;
const SAMPLE = 50;
const MARKER = `${MARKER_PREFIX}screens`;
const AS = Object.freeze({ experimental_context: { delegationChain: ['e2e'] } });

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const tickOf = (ctx) => Promise.all([ctx.sleep(POLL_MS), pause(POLL_MS)]);
async function until(ctx, done, ms) {
  const end = Date.now() + ms;
  for (;;) {
    if (done()) return true;
    if (Date.now() > end) return false;
    await tickOf(ctx);
  }
}

function toolsFor(index) {
  const [glob, read, grep] = createSkillFsTools({
    getSnapshot: () => ({ perAgent: { e2e: { visible: [] } } }),
    recordUse() {},
    runner: getDefaultGrepRunner(),
    project: { isOn: projectSearchOn, provider: index },
  });
  return { glob: (a) => glob.function(a, AS), read: (a) => read.function(a, AS), grep: (a) => grep.function(a, AS) };
}

/**
 * An index of its own over the plugin. `kit.after(payload, reply)` may hold back a reply of the
 * screens; `kit.messages` counts them.
 */
function ownIndex(ctx, { auto = true, limits = {} } = {}) {
  const kit = { marks: [], progress: [], messages: 0, maxSliceMs: 0, workMs: 0, after: null };
  const send = async (type, payload, options) => {
    const reply = await ctx.send(type, payload, options);
    if (payload?.part === 'pages') kit.maxSliceMs = Math.max(kit.maxSliceMs, reply?.payload?.maxSliceMs ?? 0);
    if (payload?.part === 'screens') {
      kit.messages += 1;
      kit.maxSliceMs = Math.max(kit.maxSliceMs, reply?.payload?.maxSliceMs ?? 0);
      kit.workMs += reply?.payload?.workMs ?? 0;
    }
    if (payload?.part) await kit.after?.(payload, reply);
    return reply;
  };
  const index = createProjectIndex({
    reader: createLiveReader({ send }),
    auto,
    now: ctx.now,
    limits: { ...LIMITS, ...limits },
    onChange: (state) => {
      const done = state.sources.find((s) => s.key === SCREENS)?.progress?.done;
      if (done !== undefined && done !== kit.progress.at(-1)) kit.progress.push(done);
    },
  });
  kit.index = index;
  kit.unbind = bindPluginSignals({
    ...index,
    markDirty: (key, reason) => {
      kit.marks.push(Date.now());
      index.markDirty(key, reason);
    },
  });
  const state = (key) => index.view().state.sources[key];
  kit.screens = () => state(SCREENS);
  kit.assets = () => state('project');
  kit.clean = (ms = CATCH_UP_LIMIT_MS) =>
    until(ctx, () => [kit.assets(), kit.screens()].every((s) => !s.dirty && !s.building), ms);
  kit.build = async () => {
    await index.updateStart('project');
    await index.updateStart(SCREENS);
  };
  kit.quiet = () => {
    const quietMs = ctx.indexQuietMs ?? QUIET_MS;
    const since = Date.now();
    return until(ctx, () => !kit.screens().dirty && !kit.assets().dirty && Date.now() - Math.max(since, kit.marks.at(-1) ?? 0) >= quietMs, 40000);
  };
  return kit;
}

/** Switch on for the check, and the own index built. `beginTurn` gives the screens their interest. */
async function built(ctx, body, options = {}) {
  const before = projectSearchOn();
  setProjectSearchOn(true);
  const kit = ownIndex(ctx, options);
  try {
    await kit.build();
    if (!kit.screens().indexed) return { ok: false, detail: `the screens were not read: ${errText(new Error(kit.screens().error ?? 'no reply'))}` };
    return await body(kit, toolsFor(kit.index));
  } catch (e) {
    return { ok: false, detail: `threw: ${errText(e)}` };
  } finally {
    kit.unbind();
    setProjectSearchOn(before);
  }
}

const pagesOf = (index) => index.view().sources[0]?.pages ?? [];
function counts(pages) {
  const boards = pages.reduce((n, p) => n + p.boards.length, 0);
  const layers = pages.reduce((n, p) => n + p.loose.length + p.boards.reduce((m, b) => m + b.nodes.length + 1, 0), 0);
  return `${pages.length} pages, ${boards} boards, ${layers} layers`;
}

async function build(ctx) {
  const before = projectSearchOn();
  setProjectSearchOn(true);
  const kit = ownIndex(ctx, { auto: false });
  try {
    await kit.index.updateStart('project');
    const t0 = ctx.now();
    await kit.index.updateStart(SCREENS);
    const ms = Math.round(ctx.now() - t0);
    const state = kit.screens();
    if (!state.indexed) return { ok: false, detail: `not read after ${ms} ms: ${state.error}` };
    const pages = pagesOf(kit.index);
    const up = kit.progress.every((n, i) => i === 0 || n > kit.progress[i - 1]) && kit.progress.at(-1) === pages.length;
    const cut = buildProjectTree(kit.index.view()).sources[0].truncated.includes('pages');
    return {
      ok: up && !state.dirty && kit.maxSliceMs < SLICE_LIMIT_MS && ms < BUILD_LIMIT_MS,
      warn: cut,
      detail: `${counts(pages)} in ${ms} ms (${kit.workMs} ms in Penpot, ${kit.messages} messages), longest slice ${kit.maxSliceMs} ms (limit ${SLICE_LIMIT_MS}); pages counted up ${up}; clean ${!state.dirty}; read in part ${cut}`,
    };
  } finally {
    kit.unbind();
    setProjectSearchOn(before);
  }
}

const sampled = (list) => list.filter((_, i) => i % Math.max(1, Math.ceil(list.length / SAMPLE)) === 0);

const search = (ctx) =>
  built(
    ctx,
    async (kit, tools) => {
      const tree = buildProjectTree(kit.index.view());
      const vfs = createProjectVfs(tree);
      const paths = tree.entries.filter((e) => e.part === 'screens').map((e) => e.path);
      if (!paths.length) return { manual: true, detail: 'no layer in this file' };
      const unread = paths.filter((path) => !vfs.read({ path }).ok).length;
      const nodes = pagesOf(kit.index).flatMap((p) => [...p.loose, ...p.boards.flatMap((b) => b.nodes)]);
      const words = [
        ...sampled(nodes).map((n) => oneLine(n.name)),
        ...sampled(nodes.filter((n) => n.text?.trim())).map((n) => oneLine(n.text).slice(0, 60)),
      ].filter((w) => w.trim());
      let missed = 0;
      for (const word of words) {
        const pattern = escapeSkillDelimiters(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const out = await tools.grep({ pattern, path: '/project/pages' });
        if (!out.payload.results?.length) missed += 1;
      }
      const texts = nodes.filter((n) => n.text !== undefined).length;
      return { ok: !unread && !missed, detail: `${paths.length} screen files, ${unread} did not open; ${words.length} names and texts searched (${texts} text layers in the file), ${missed} not found` };
    },
    { auto: false }
  );

/** Draws the marker rectangle on the open page; gives the function that removes it. */
async function draw(ctx, name = MARKER) {
  const { pageId } = await probe(ctx, SRS23_PROBE.SIGNALS, { op: 'read' });
  const reply = await ctx.send(ctx.ClientQueryType.DRAW_SHAPE, { pageId, shapeType: 'rectangle', params: { name, x: 0, y: 0, width: 10, height: 10 } });
  const shapeId = reply?.payload?.shape?.id;
  if (!shapeId) throw new Error('the shape was not drawn');
  return () => ctx.send(ctx.ClientQueryType.DELETE_SHAPE, { pageId, shapeId });
}

/** The checks that write: only on a file made by a run. */
const writing = (body) => async (ctx) => {
  const r = await ctx.run('return penpot.currentFile.name.startsWith("E2E");', { surface: 'penpot' });
  if (!r.success || r.result !== true) return { skip: true, detail: 'the open file is not named "E2E ...": nothing was written' };
  return body(ctx);
};

const marked = async (tools) => (await tools.grep({ pattern: MARKER, path: '/project/pages' })).payload.results?.length > 0;
const screensDirty = (out) => (out.payload.dirty ?? []).some((d) => d.source === '/project/pages');

const catchUp = writing((ctx) =>
  built(ctx, async (kit, tools) => {
    kit.index.beginTurn();
    if (!(await kit.quiet())) return { ok: false, detail: 'the file did not get quiet' };
    let release = () => {};
    const held = new Promise((resolve) => (release = resolve));
    kit.after = (payload) => (payload.part === 'screens' ? held : undefined);
    let undo = null;
    try {
      const t0 = Date.now();
      undo = await draw(ctx);
      const dirty = await until(ctx, () => kit.screens().dirty, CATCH_UP_LIMIT_MS);
      const msDirty = Date.now() - t0;
      const early = await tools.grep({ pattern: 'id:', path: '/project/pages' });
      await until(ctx, () => !kit.assets().dirty && !kit.assets().building, CATCH_UP_LIMIT_MS);
      // Only the screens are behind: a search of the components is not made partial by them.
      const other = await tools.glob({ pattern: '/project/components/**' });
      const otherFree = !screensDirty(other) && !(other.payload.dirty ?? []).some((d) => d.source === '/project');
      release();
      kit.after = null;
      const clean = await kit.clean();
      const msClean = Date.now() - t0;
      const found = await marked(tools);
      return {
        ok: dirty && screensDirty(early) && otherFree && clean && found,
        detail: `dirty after ${msDirty} ms, search of pages partial ${screensDirty(early)}, components not made partial by the screens ${otherFree}; clean after ${msClean} ms (limit ${CATCH_UP_LIMIT_MS}), marker found ${found}`,
      };
    } finally {
      release();
      await undo?.();
    }
  })
);

/** Scripts may not open a page (FR-4.13): the probe does. */
const openPage = (ctx, pageId) => probe(ctx, SRS23_PROBE.SCALE, { op: 'open', pageId });
const listPages = (ctx) => probe(ctx, SRS23_PROBE.SCALE, { op: 'screens-pages' });

const otherPage = writing((ctx) =>
  built(ctx, async (kit, tools) => {
    const { current, pages } = await listPages(ctx);
    const other = pages.find((p) => p.id !== current);
    if (!other) return { manual: true, detail: 'the file has one page: open a file with two' };
    /** Runs a script with the other page open, then opens the first one again. */
    const onPage = async (script) => {
      await openPage(ctx, other.id);
      try {
        return await ctx.run(script, { surface: 'penpot' });
      } finally {
        await openPage(ctx, current);
      }
    };
    kit.index.beginTurn();
    if (!(await kit.quiet())) return { ok: false, detail: 'the file did not get quiet' };
    const made = await onPage(`const s = penpot.createRectangle(); s.name = ${JSON.stringify(MARKER)}; return s.id;`);
    if (!made.success) return { ok: false, detail: 'the script failed' };
    try {
      const t0 = Date.now();
      const out = await tools.grep({ pattern: MARKER, path: '/project/pages', waitForFresh: true });
      let found = out.payload.results?.length > 0;
      // The save may come after that search: the catch-up then follows it.
      if (!found) found = (await until(ctx, () => kit.marks.length > 0, CATCH_UP_LIMIT_MS)) && (await kit.clean()) && (await marked(tools));
      const ms = Date.now() - t0;
      return { ok: found && ms < CATCH_UP_LIMIT_MS, detail: `a shape on a page that is not open: found ${found} after ${ms} ms (limit ${CATCH_UP_LIMIT_MS})` };
    } finally {
      await onPage(`penpot.currentPage.getShapeById(${JSON.stringify(made.result)})?.remove(); return true;`);
    }
  })
);

const duringRead = writing((ctx) =>
  built(
    ctx,
    async (kit, tools) => {
      if (!(await kit.quiet())) return { ok: false, detail: 'the file did not get quiet' };
      let undo = null;
      try {
        // The write is made after the first message of the screens is answered, before the next one.
        kit.after = async (payload) => {
          if (payload.part !== 'screens' || undo) return;
          undo = await draw(ctx);
          await pause(SLOW_MS);
        };
        await kit.index.updateStart(SCREENS);
        const stayed = kit.screens().dirty;
        kit.after = null;
        const quiet = await until(ctx, () => Date.now() - (kit.marks.at(-1) ?? 0) >= QUIET_MS, 20000);
        await kit.build();
        const clean = !kit.screens().dirty;
        const found = await marked(tools);
        return { ok: stayed && quiet && clean && found, detail: `write during a read: dirty when it ended ${stayed}; next read clean ${clean}, marker found ${found}` };
      } finally {
        kit.after = null;
        await undo?.();
      }
    },
    { auto: false }
  )
);

const idle = writing((ctx) =>
  built(
    ctx,
    async (kit) => {
      // With no turn and no search, the interest in the screens has never begun.
      await pause(QUIET_MS);
      await kit.build();
      let undo = null;
      try {
        const before = kit.messages;
        undo = await draw(ctx);
        const dirty = await until(ctx, () => kit.screens().dirty, CATCH_UP_LIMIT_MS);
        await pause(QUIET_MS);
        const unasked = kit.messages - before;
        kit.index.beginTurn();
        const read = await kit.clean();
        return { ok: dirty && !unasked && read && kit.messages > before, detail: `after a write with nobody asking: dirty ${dirty}, screen messages ${unasked}; after a turn began: ${kit.messages - before - unasked} messages, clean ${read}` };
      } finally {
        await undo?.();
      }
    },
    // The index of this check reads by itself, so that "nothing is read" means something.
    {}
  )
);

/** The layers the plugin gives for each page, in the order of the pages; `layers` null: not readable. */
async function layersPerPage(ctx) {
  const unread = new Set();
  const snapshot = await readScreens(async (payload) => {
    const reply = await ctx.send(ctx.ClientQueryType.READ_PROJECT_ASSETS, { ...payload, fromPanel: true });
    if (!reply?.success) throw new Error(reply?.message || 'the plugin could not read it');
    for (const p of reply.payload.pages ?? []) if (p.error) unread.add(p.id);
    if (reply.payload.error) unread.add(payload.pageId);
    return reply.payload;
  });
  return snapshot.pages.map((p) => ({
    id: p.id,
    layers: unread.has(p.id) ? null : p.loose.length + p.boards.reduce((n, b) => n + b.nodes.length + 1, 0),
  }));
}

/**
 * Does a page that was never opened give its layers, or an empty list that passes for an empty page?
 * Only a file loaded just before this check can tell: the operator reloads the Penpot tab first. Pages
 * are opened and the first one opened again; nothing is written. It proves something only when a page
 * other than the open one has layers.
 */
const fresh = async (ctx) => {
  try {
    const before = await layersPerPage(ctx);
    const { current, pages } = await listPages(ctx);
    try {
      for (const page of pages) await openPage(ctx, page.id);
    } finally {
      await openPage(ctx, current);
    }
    const after = await layersPerPage(ctx);
    const differ = after.filter((p, i) => p.layers !== before[i]?.layers).length + Math.max(0, before.length - after.length);
    const shown = (list) => list.map((p) => `${p.layers ?? 'not readable'}${p.id === current ? ' (open)' : ''}`).join(', ');
    const unread = before.filter((p) => p.layers === null).length;
    const detail = `${after.length} pages; layers per page before opening ${shown(before)}; after ${shown(after)}; pages that differ ${differ}; not readable before opening ${unread}. Valid only if the Penpot tab was reloaded just before`;
    if (differ) return { ok: false, detail };
    if (!after.some((p) => p.id !== current && p.layers > 0)) {
      return { manual: true, detail: `no page other than the open one has layers, so nothing is shown. ${detail}` };
    }
    return { ok: true, warn: unread > 0, detail };
  } catch (e) {
    return { ok: false, detail: `threw: ${errText(e)}` };
  }
};

async function state(ctx) {
  const signals = await probe(ctx, SRS23_PROBE.SIGNALS, { op: 'read' });
  const keys = await probe(ctx, SRS23_PROBE.SIGNALS, { op: 'keys' });
  return { revn: signals.revn, keys: JSON.stringify(keys), pageId: signals.pageId };
}

/** The save of an earlier write changes revn some seconds later: the state once revn stays the same. */
async function steady(ctx) {
  const quietMs = 2 * (ctx.indexQuietMs ?? QUIET_MS);
  const end = Date.now() + BUILD_LIMIT_MS;
  let last = await state(ctx);
  let since = Date.now();
  while (Date.now() - since < quietMs) {
    if (Date.now() > end) return null;
    await Promise.all([ctx.sleep(STEADY_POLL_MS), pause(STEADY_POLL_MS)]);
    const now = await state(ctx);
    if (now.revn !== last.revn) since = Date.now();
    last = now;
  }
  return last;
}

async function readOnly(ctx) {
  let before;
  try {
    before = await steady(ctx);
  } catch (e) {
    return { ok: false, detail: `threw: ${errText(e)}` };
  }
  if (!before) return { ok: false, detail: 'revn did not stay the same: something else is writing to the file' };
  return built(
    ctx,
    async (kit) => {
      const first = JSON.stringify(pagesOf(kit.index));
      await kit.index.updateStart(SCREENS);
      const same = first === JSON.stringify(pagesOf(kit.index));
      const after = await state(ctx);
      const untouched = before.revn === after.revn && before.keys === after.keys && before.pageId === after.pageId;
      return { ok: same && untouched, detail: `two reads gave the same screens ${same}; revn, plugin data keys and open page unchanged ${untouched}` };
    },
    { auto: false }
  );
}

export const screenChecks = Object.freeze({ fresh, build, search, catchUp, otherPage, duringRead, idle, readOnly });
