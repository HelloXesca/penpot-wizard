// E2E-only. SRS-23 step 4, package A: the turn-start check of the connected libraries in a running
// Penpot (AC-2, AC-15 to AC-18). Every check builds its own index over ctx.send and changes nothing.
// Run it on a file with at least one connected library. Results hold counts and times, never names.
import { createSkillFsTools } from '@/assets/tools/skillFsTools.js';
import { createProjectIndex, LIMITS } from '@/projectSearch/index.js';
import { createLiveReader } from '@/projectSearch/source.js';
import { getDefaultGrepRunner } from '@/skills/grepRunner.js';
import { errText, stats } from './srs23Engine.js';

const RUNS = 5;
const SLOW_MS = 1500;
const AS = Object.freeze({ experimental_context: { delegationChain: ['e2e'] } });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const NO_LIBRARY = { manual: true, detail: 'connect a library to this file, then run again' };

/** An index of its own; `set.delayMs` delays each library check and `set.fail` makes it fail. */
function ownIndex(ctx) {
  const live = createLiveReader({ send: ctx.send });
  const set = { delayMs: 0, fail: false, replies: [] };
  const reader = {
    ...live,
    check: async (known) => {
      if (set.delayMs) await pause(set.delayMs);
      if (set.fail) throw new Error('made to fail by the check');
      const reply = await live.check(known);
      set.replies.push(reply);
      return reply;
    },
  };
  const index = createProjectIndex({ reader, now: Date.now, limits: LIMITS });
  const [glob, read, grep] = createSkillFsTools({
    getSnapshot: () => ({ perAgent: { e2e: { visible: [] } } }),
    recordUse() {},
    runner: getDefaultGrepRunner(),
    project: { isOn: () => true, provider: index },
  });
  return {
    index,
    set,
    glob: (args) => glob.function(args, AS),
    read: (args) => read.function(args, AS),
    grep: (args) => grep.function(args, AS),
    libraries: () => Object.values(index.view().state.sources).filter((s) => s.kind === 'library'),
  };
}

/** A turn, waited for until its check ends (not only the 1 s the turn waits). */
async function turn(kit) {
  const t0 = performance.now();
  await kit.index.beginTurn();
  const turnMs = Math.round(performance.now() - t0);
  await kit.index.checkLibraries();
  return turnMs;
}

/** Builds the index; null when no library is connected. */
async function withLibraries(ctx, body) {
  const kit = ownIndex(ctx);
  try {
    await turn(kit);
    await kit.index.waitForFresh();
    if (!kit.libraries().length) return NO_LIBRARY;
    return await body(kit);
  } catch (e) {
    return { ok: false, detail: `threw: ${errText(e)}` };
  } finally {
    kit.index.reset();
  }
}

/** The /libraries status of a search, without names. */
const said = (payload) =>
  `${payload.status}; ${(payload.dirty ?? []).filter((d) => d.source.startsWith('/libraries')).map((d) => `${d.state}${d.checked === undefined ? '' : ` (checked ${d.checked} min ago)`}`).join(', ') || 'no library out of date'}`;
const search = async (kit) => (await kit.glob({ pattern: '/libraries/**' })).payload;

const checkTime = (ctx) => withLibraries(ctx, async (kit) => {
  const turns = [];
  const checks = [];
  for (let i = 0; i < RUNS; i += 1) {
    const t0 = performance.now();
    turns.push(await turn(kit));
    checks.push(Math.round(performance.now() - t0));
  }
  const t = stats(turns);
  const c = stats(checks);
  const detail = `${kit.libraries().length} libraries, ${RUNS} turns: turn held median ${t.median} ms, slowest ${t.max} ms; whole check median ${c.median} ms, slowest ${c.max} ms (limit ${LIMITS.checkMs} ms)`;
  return c.max <= LIMITS.checkMs ? { ok: true, detail } : { warn: true, detail };
});

const complete = (ctx) => withLibraries(ctx, async (kit) => {
  await turn(kit);
  await kit.index.waitForFresh();
  const p = await search(kit);
  const unconnected = p.notConnectedTotal ?? 0;
  const only = !p.dirty && !p.notRead && !p.listsUnreadable && !p.listsNotRead;
  const detail = `after a check in time: ${said(p)}; ${unconnected} libraries not connected; ${p.paths.length} paths`;
  if (unconnected) return { manual: only, ok: only, detail: `${detail}. For AC-17(1) use a file with no unconnected library` };
  return { ok: p.status === 'complete', detail };
});

const slow = (ctx) => withLibraries(ctx, async (kit) => {
  const lines = [];
  let ok = true;
  for (const [name, change] of [['slow', { delayMs: SLOW_MS }], ['failed', { delayMs: 0, fail: true }]]) {
    Object.assign(kit.set, change);
    const t0 = performance.now();
    await kit.index.beginTurn();
    const held = Math.round(performance.now() - t0);
    const p = await search(kit);
    const labelled = (p.dirty ?? []).some((d) => d.unchecked && d.checked !== undefined);
    ok &&= held < LIMITS.checkMs + 500 && p.status === 'partial' && labelled;
    lines.push(`${name}: turn held ${held} ms, ${said(p)}`);
    await kit.index.checkLibraries();
  }
  return { ok, detail: lines.join(' || ') };
});

const never = async (ctx) => {
  const kit = ownIndex(ctx);
  try {
    kit.set.fail = true;
    await turn(kit);
    await kit.index.waitForFresh(LIMITS.listsMs);
    if (!kit.libraries().length) return NO_LIBRARY;
    const p = await search(kit);
    const states = (p.dirty ?? []).filter((d) => d.source.startsWith('/libraries'));
    const ok = p.status === 'partial' && states.length === kit.libraries().length && states.every((d) => d.state === 'not read yet' && d.unchecked);
    return { ok, detail: `${kit.libraries().length} libraries never checked: ${said(p)}` };
  } catch (e) {
    return { ok: false, detail: `threw: ${errText(e)}` };
  } finally {
    kit.index.reset();
  }
};

const ownFile = (ctx) => withLibraries(ctx, async (kit) => {
  const sources = kit.index.view().sources;
  const file = sources.find((s) => s.kind === 'file');
  const connected = kit.set.replies.at(-1).connected;
  const doubled = connected.some((l) => l.id === file.id);
  return { ok: !doubled, detail: `${connected.length} connected libraries in the check, the open file ${doubled ? 'IS' : 'is not'} among them; ${sources.length - 1} library sources` };
});

const librarySearch = (ctx) => withLibraries(ctx, async (kit) => {
  const { paths } = await search(kit);
  let opened = 0;
  let found = 0;
  let tried = 0;
  for (const { path } of paths) {
    const r = await kit.read({ path });
    if (!r.success) continue;
    opened += 1;
    const word = /# (\S{4,})/.exec(r.payload.content)?.[1]; // the item's name is its title
    if (!word || tried >= 5 || path.endsWith('/overview.md')) continue;
    tried += 1;
    const g = await kit.grep({ pattern: word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), path: path.split('/').slice(0, 3).join('/') });
    if (g.success && g.payload.results.length) found += 1;
  }
  const detail = `${kit.libraries().length} libraries, ${paths.length} paths listed, ${opened} opened; a word found by grep ${found} of ${tried}`;
  return { ok: opened === paths.length && found === tried && tried > 0, detail };
});

export const libraryCheckChecks = Object.freeze({ checkTime, complete, slow, never, ownFile, search: librarySearch });
