// E2E-only. SRS-23 step 2 part 2: project search in a running Penpot (AC-18, AC-15, AC-8, NFR-1).
// Each check turns the switch on for itself and off again. Nothing is written to the file.
// Results hold counts and times only, never names or text.
import { createSkillFsTools, notYetMessage } from '@/assets/tools/skillFsTools.js';
import { projectSearchOn, setProjectSearchOn } from '@/projectSearch/switch.js';
import { createLiveProvider, PARTS } from '@/projectSearch/source.js';
import { buildProjectTree, createProjectVfs, TYPE_FOLDER_NAMES } from '@/projectSearch/tree.js';
import { escapeName } from '@/projectSearch/paths.js';
import { oneLine } from '@/projectSearch/render.js';
import { getDefaultGrepRunner } from '@/skills/grepRunner.js';
import { escapeSkillDelimiters } from '@/skills/text.js';
import { SRS23_PROBE } from '@/plugin/e2eSrs23Probe.js';
import { probe, stats } from './srs23Engine.js';

const RUNS = 5;
const PER_TYPE = 50;
const SEARCH_LIMIT_MS = 1000; // NFR-1
const AS = Object.freeze({ experimental_context: { delegationChain: ['e2e'] } });

/** The three tools as agents get them, over `provider`, for an agent with no skills. */
function toolsFor(provider) {
  const [glob, read, grep] = createSkillFsTools({
    getSnapshot: () => ({ perAgent: { e2e: { visible: [] } } }),
    recordUse() {},
    runner: getDefaultGrepRunner(),
    project: { isOn: projectSearchOn, provider },
  });
  return {
    glob: (args) => glob.function(args, AS),
    read: (args) => read.function(args, AS),
    grep: (args) => grep.function(args, AS),
  };
}

/** A provider that always gives the same snapshot: stands in for a built index. */
const fixed = (snapshot) => ({ load: async () => snapshot });

async function withSearch(on, body) {
  const before = projectSearchOn();
  setProjectSearchOn(on);
  try {
    return await body();
  } finally {
    setProjectSearchOn(before);
  }
}

/** One load of the open file, shared by the whole check. */
async function loaded(ctx) {
  const snapshot = await createLiveProvider({ send: ctx.send }).load();
  return { snapshot, tree: buildProjectTree(snapshot), tools: toolsFor(fixed(snapshot)) };
}

const assetsOf = (tree) => tree.entries.filter((e) => e.type !== 'overview');
const folderOf = (tree, e) => e.path.slice(tree.sources.find((s) => s.key === e.sourceKey).root.length + 1).split('/')[0];
const unreadText = (tree) => tree.sources.flatMap((s) => [...s.unread.map((p) => `${p} not read`), ...s.truncated.map((p) => `${p} cut`)]).join(', ') || 'none';

/** How many files the snapshot must give: one per item, one per variant set, one overview per source. */
function expectedFiles(snapshot) {
  let n = 0;
  for (const { assets } of snapshot.sources) {
    const sets = new Set(assets.components.filter((c) => c.set).map((c) => c.set));
    n += 1 + sets.size + assets.components.filter((c) => !c.set).length + assets.colors.length + assets.typographies.length + assets.tokens.length;
  }
  return n;
}

function setsThatDiffer(snapshot) {
  const sets = new Map();
  for (const c of snapshot.sources.flatMap((s) => s.assets.components)) {
    if (!c.set) continue;
    if (!sets.has(c.set)) sets.set(c.set, new Set());
    sets.get(c.set).add(JSON.stringify([c.path, c.name]));
  }
  return [...sets.values()].filter((names) => names.size > 1).length;
}

async function off(ctx) {
  let sent = 0;
  const send = (...args) => {
    sent += 1;
    return ctx.send(...args);
  };
  return withSearch(false, async () => {
    const out = await toolsFor(createLiveProvider({ send })).glob({ pattern: '/project/**' });
    const refused = out.success === false && out.message === notYetMessage('/project');
    return { ok: refused && sent === 0, detail: `switch off: refused as in part 1: ${refused}; reads sent to the plugin: ${sent}` };
  });
}

async function globRead(ctx) {
  return withSearch(true, async () => {
    const { snapshot, tree, tools } = await loaded(ctx);
    const vfs = createProjectVfs(tree);
    const byPath = new Map(tree.entries.map((e) => [e.path, e]));
    const problems = [];
    const count = (what, n) => { if (n) problems.push(`${n} ${what}`); };

    count('paths used twice', tree.entries.length - byPath.size);
    count('paths the tree cannot open', tree.entries.filter((e) => !vfs.read({ path: e.path }).ok).length);
    const expected = expectedFiles(snapshot);
    if (tree.entries.length !== expected) problems.push(`${tree.entries.length} files for ${expected} items`);

    const groups = tree.sources.flatMap((s) => s.groups.map((g) => `${s.root}/${g.label}/**`));
    const patterns = ['/project/**', ...TYPE_FOLDER_NAMES.map((f) => `/project/${f}/**`), ...groups.filter((p) => !/[*?{}]/.test(p.slice(0, -3)) && p.length <= 200)];
    const seen = new Set();
    let failedGlobs = 0;
    let failedReads = 0;
    for (const pattern of patterns) {
      const out = await tools.glob({ pattern });
      if (!out.success) failedGlobs += 1;
      for (const { path } of out.payload.paths ?? []) {
        if (seen.has(path)) continue;
        seen.add(path);
        const r = await tools.read({ path });
        const e = byPath.get(path);
        const content = r.success ? r.payload.content : '';
        // without the line that opens the content markers (FR-3.3)
        const [first = '', second = ''] = content.split('\n').slice(content.startsWith('<project-content>') ? 1 : 0);
        const shows = !!e && (e.type === 'overview' || (first.endsWith(`# ${escapeSkillDelimiters(oneLine(e.name))}`) && second.includes(`id: ${oneLine(e.id)}`)));
        if (!shows) failedReads += 1;
      }
    }
    count('glob calls failed', failedGlobs);
    count('paths from glob that read did not show with name and id', failedReads);

    const assets = assetsOf(tree);
    const perType = TYPE_FOLDER_NAMES.map((f) => `${f} ${assets.filter((e) => folderOf(tree, e) === f).length}`).join(', ');
    const detail = `files per type: ${perType}; glob patterns ${patterns.length}, paths opened ${seen.size}; suffixed paths ${assets.filter((e) => e.path.includes(' ~')).length}; escaped names ${assets.filter((e) => escapeName(e.name) !== e.name).length}; sets whose components differ in name or path ${setsThatDiffer(snapshot)}; parts: ${unreadText(tree)}`;
    return { ok: !problems.length, detail: problems.length ? `${problems.join('; ')} | ${detail}` : detail };
  });
}

/** A word of 4 or more letters from the name, note or value lines of an item's file. */
function wordOf(text) {
  const lines = text.split('\n').filter((l, i) => i === 0 || /^\s*(note|value):/.test(l));
  for (const line of lines) {
    const word = line.replace(/^\s*(#|note:|value:)/, '').match(/\p{L}{4,}/u)?.[0];
    if (word) return word;
  }
  return null;
}

const spaced = (list, max) => (list.length <= max ? list : Array.from({ length: max }, (_, i) => list[Math.floor((i * list.length) / max)]));
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function readGrep(ctx) {
  return withSearch(true, async () => {
    const { tree, tools } = await loaded(ctx);
    const assets = assetsOf(tree).filter((e) => e.sourceKey === 'project');
    const parts = [];
    let misses = 0;
    let empty = 0;
    for (const folder of TYPE_FOLDER_NAMES) {
      const items = spaced(assets.filter((e) => folderOf(tree, e) === folder), PER_TYPE);
      let tried = 0;
      let found = 0;
      for (const e of items) {
        const word = wordOf(e.text);
        if (!word) continue;
        tried += 1;
        const has = (out) => !!out.success && out.payload.results.some((x) => x.path === e.path);
        const pattern = escapeRegExp(word);
        let out = await tools.grep({ pattern, path: '/project' });
        if (!has(out) && out.payload.truncated) out = await tools.grep({ pattern, path: e.path });
        if (has(out)) found += 1;
      }
      if (!items.length) empty += 1;
      misses += tried - found;
      parts.push(`${folder}: ${found} of ${tried} found (${items.length} looked at)`);
    }
    return { ok: !misses, warn: !misses && empty > 0, detail: `${parts.join('; ')}${empty ? `; ${empty} types with no items` : ''}` };
  });
}

async function timed(ctx, f) {
  const t0 = ctx.now();
  const out = await f();
  return { ms: Math.round(ctx.now() - t0), out };
}

async function timing(ctx) {
  return withSearch(true, async () => {
    const times = { load: [], plugin: [], build: [], freshGlob: [], freshGrep: [], glob: [], grep: [], read: [] };
    const live = createLiveProvider({ send: ctx.send });
    const fresh = toolsFor(live);
    let failed = 0;
    let chars = 0;
    let files = 0;
    const search = async (list, call) => {
      const { ms, out } = await timed(ctx, call);
      if (!out.success) failed += 1;
      list.push(ms);
    };
    for (let i = 0; i < RUNS; i += 1) {
      const load = await timed(ctx, () => live.load());
      const snapshot = load.out;
      times.load.push(load.ms);
      times.plugin.push(snapshot.ms ?? 0);
      chars = JSON.stringify(snapshot).length;
      const build = await timed(ctx, async () => buildProjectTree(snapshot));
      times.build.push(build.ms);
      files = build.out.entries.length;
      const built = toolsFor(fixed(snapshot));
      // "id:" is in every item's file: the content search with the most to do
      const grepArgs = { pattern: 'id:', path: '/project', outputMode: 'content' };
      await search(times.freshGlob, () => fresh.glob({ pattern: '/project/**' }));
      await search(times.freshGrep, () => fresh.grep(grepArgs));
      await search(times.glob, () => built.glob({ pattern: '/project/**' }));
      await search(times.grep, () => built.grep(grepArgs));
      await search(times.read, () => built.read({ path: '/project/overview.md' }));
    }
    const show = (list) => {
      const s = stats(list);
      return `median ${s.median} ms, slowest ${s.max} ms`;
    };
    const over = (...lists) => lists.some((l) => Math.max(...l) > SEARCH_LIMIT_MS);
    const ok = !failed && !over(times.glob, times.grep);
    return {
      ok,
      warn: ok && over(times.freshGlob, times.freshGrep),
      detail: `${files} files, ${chars} characters; load: ${show(times.load)} (in the plugin: ${show(times.plugin)}); tree: ${show(times.build)}; fresh glob: ${show(times.freshGlob)}; fresh content grep: ${show(times.freshGrep)}; loaded glob: ${show(times.glob)}; loaded content grep: ${show(times.grep)}; read: ${show(times.read)}${failed ? `; ${failed} calls failed` : ''}`,
    };
  });
}

async function readOnly(ctx) {
  const state = async () => {
    const read = await probe(ctx, SRS23_PROBE.READ, { sources: ['local'], parts: [...PARTS] });
    const signals = await probe(ctx, SRS23_PROBE.SIGNALS, { op: 'read' });
    return { hash: read.hash, revn: signals.revn };
  };
  return withSearch(true, async () => {
    const before = await state();
    const snapshot = await createLiveProvider({ send: ctx.send }).load();
    const tree = buildProjectTree(snapshot);
    const tools = toolsFor(createLiveProvider({ send: ctx.send }));
    const listed = await tools.glob({ pattern: '/project/**' });
    const searched = await tools.grep({ pattern: 'id:', path: '/project' });
    const one = await tools.read({ path: '/project/overview.md' });
    const after = await state();

    const total = tree.entries.length;
    const shown = listed.payload.paths?.length ?? 0;
    const rest = listed.payload.more?.[0]?.count ?? 0;
    const counted = shown + rest === total && (total <= 200 || listed.payload.truncated === true);
    const same = before.hash === after.hash && before.revn === after.revn;
    const worked = listed.success && searched.success && one.success;
    return {
      ok: same && counted && worked,
      detail: `calls worked: ${worked}; content hash unchanged: ${before.hash === after.hash}; revn unchanged: ${before.revn === after.revn}; glob showed ${shown} and counted ${rest} more of ${total} files`,
    };
  });
}

export const searchChecks = Object.freeze({ off, globRead, readGrep, timing, readOnly });
