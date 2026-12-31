// E2E-only. SRS-23 step 4, package C (plan 3.2 C8): the comments in a running Penpot. Every check
// builds its own index over ctx.send, so the app's index is not touched. COMMENTS-agent adds one marker
// thread and removes it, and runs only on a file whose name starts with "E2E". Results hold counts and
// times only, never names or text.
import { createSkillFsTools } from '@/assets/tools/skillFsTools.js';
import { createProjectIndex, LIMITS } from '@/projectSearch/index.js';
import { bindPluginSignals } from '@/projectSearch/signals.js';
import { createLiveReader } from '@/projectSearch/source.js';
import { buildProjectTree } from '@/projectSearch/tree.js';
import { WORDS } from '@/projectSearch/status.js';
import { projectSearchOn, setProjectSearchOn } from '@/projectSearch/switch.js';
import { getDefaultGrepRunner } from '@/skills/grepRunner.js';
import { MARKER_PREFIX } from '@/plugin/e2eSrs23Probe.js';
import { errText } from './srs23Engine.js';

const COMMENTS = 'project#comments';
const ROOT = '/project/comments';
const POLL_MS = 100;
const SLOW_MS = 3000;
const LATE_MS = 1000;
const PERSON_MS = 300000;
const AGENT_MARKER = `${MARKER_PREFIX}agent-comment`;
const OTHER_MARKER = `${MARKER_PREFIX}other-comment`;
const AS = Object.freeze({ experimental_context: { delegationChain: ['e2e'] } });

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(ctx, done, ms) {
  const end = Date.now() + ms;
  for (;;) {
    if (done()) return true;
    if (Date.now() > end) return false;
    await Promise.all([ctx.sleep(POLL_MS), pause(POLL_MS)]);
  }
}

/**
 * An index of its own over the plugin, and the grep tool over it. `kit.delayMs` delays each list of
 * threads; `kit.fail` makes it fail.
 */
async function withIndex(ctx, limits, body) {
  const before = projectSearchOn();
  setProjectSearchOn(true);
  const kit = { delayMs: 0, fail: false };
  const send = async (type, payload, options) => {
    if (payload?.part === 'threads') {
      if (kit.delayMs) await pause(kit.delayMs);
      if (kit.fail) return { success: false, message: 'made to fail by the check' };
    }
    return ctx.send(type, payload, options);
  };
  const index = createProjectIndex({ reader: createLiveReader({ send }), now: ctx.now, limits: { ...LIMITS, ...limits } });
  const unbind = bindPluginSignals(index);
  const [, , grep] = createSkillFsTools({
    getSnapshot: () => ({ perAgent: { e2e: { visible: [] } } }),
    recordUse() {},
    runner: getDefaultGrepRunner(),
    project: { isOn: projectSearchOn, provider: index },
  });
  kit.index = index;
  kit.state = () => index.view().state.sources[COMMENTS];
  kit.threads = () => index.view().sources[0]?.comments ?? [];
  kit.clean = (ms = LIMITS.commentsHardMs) => until(ctx, () => !kit.state().dirty && !kit.state().building, ms);
  kit.grep = async (pattern, more) => (await grep.function({ pattern, path: ROOT, ...more }, AS)).payload;
  try {
    await index.updateStart('project');
    return await body(kit);
  } catch (e) {
    return { ok: false, detail: `threw: ${errText(e)}` };
  } finally {
    unbind();
    setProjectSearchOn(before);
  }
}

const entry = (out) => (out.dirty ?? []).find((d) => d.source === ROOT);

const read = (ctx) =>
  withIndex(ctx, {}, async (kit) => {
    const t0 = ctx.now();
    kit.index.beginTurn();
    const inTime = await kit.clean(LIMITS.commentsMs);
    const label = inTime ? null : entry(await kit.grep('type: comment'))?.state;
    const clean = await kit.clean();
    const ms = Math.round(ctx.now() - t0);
    if (!clean) return { ok: false, detail: `not clean after ${ms} ms: ${kit.state().error ?? 'still reading'}` };
    const threads = kit.threads();
    const comments = threads.reduce((n, t) => n + t.comments.length, 0);
    const cut = buildProjectTree(kit.index.view()).sources[0].truncated.includes('comments');
    return {
      ok: inTime,
      warn: cut,
      detail: `${threads.length} threads, ${comments} comments, ${threads.filter((t) => t.resolved).length} resolved, ${threads.filter((t) => t.page).length} with a known page; clean after ${ms} ms (limit ${LIMITS.commentsMs})${label ? `; label while over: ${label}` : ''}; read in part ${cut}`,
    };
  });

const turn = (ctx) =>
  withIndex(ctx, { commentsMs: LATE_MS }, async (kit) => {
    kit.index.beginTurn();
    if (!(await kit.clean())) return { ok: false, detail: 'the first read did not end' };
    kit.delayMs = SLOW_MS;
    const t0 = ctx.now();
    await kit.index.beginTurn();
    const turnMs = Math.round(ctx.now() - t0);
    const early = entry(await kit.grep('type: comment'))?.state;
    await pause(LATE_MS * 1.5);
    const late = entry(await kit.grep('type: comment'))?.state;
    await kit.clean();
    const after = entry(await kit.grep('type: comment'));
    kit.delayMs = 0;
    kit.fail = true;
    await kit.index.beginTurn();
    await until(ctx, () => kit.state().phase === 'failed', 5000);
    const failed = entry(await kit.grep('type: comment'));
    const ok = turnMs < 1000 && early === WORDS.reading && late === WORDS.comments && !after && failed?.state === WORDS.comments && !!failed.failed;
    return { ok, detail: `turn started after ${turnMs} ms with a ${SLOW_MS} ms read; before the limit "${early}", past it "${late}", after the read ${after ? 'still listed' : 'not listed'}; failed read "${failed?.state}"` };
  });

async function agent(ctx) {
  const named = await ctx.run('return penpot.currentFile.name.startsWith("E2E");', { surface: 'penpot' });
  if (!named.success || named.result !== true) return { skip: true, detail: 'the open file is not named "E2E ...": nothing was written' };
  return withIndex(ctx, {}, async (kit) => {
    kit.index.beginTurn();
    if (!(await kit.clean())) return { ok: false, detail: 'the first read did not end' };
    let seq;
    try {
      const t0 = Date.now();
      const reply = await ctx.send(ctx.ClientQueryType.ADD_COMMENT, { position: { x: 0, y: 0 }, content: AGENT_MARKER });
      seq = reply?.payload?.seqNumber;
      if (seq === undefined) return { ok: false, detail: 'the comment was not added' };
      const dirty = await until(ctx, () => kit.state().dirty || kit.threads().some((t) => t.seq === seq), 2000);
      const out = await kit.grep(AGENT_MARKER, { waitForFresh: true });
      const found = out.results?.length > 0;
      return { ok: dirty && found && !entry(out), detail: `marked at once ${dirty}; found ${found} after ${Date.now() - t0} ms; comments clean ${!entry(out)}` };
    } finally {
      if (seq !== undefined) await ctx.send(ctx.ClientQueryType.DELETE_COMMENT, { seqNumber: seq });
    }
  });
}

const other = (ctx) =>
  withIndex(ctx, {}, async (kit) => {
    kit.index.beginTurn();
    if (!(await kit.clean())) return { ok: false, detail: 'the first read did not end' };
    ctx.say(`PERSON (${PERSON_MS / 1000} s): in a second tab, same file, add a comment with the text ${OTHER_MARKER}. Delete it when this check has ended.`);
    const end = Date.now() + PERSON_MS;
    let turns = 0;
    while (Date.now() < end && !ctx.stopRequested()) {
      await pause(10000);
      kit.index.beginTurn();
      turns += 1;
      if (!(await kit.clean())) continue;
      if ((await kit.grep(OTHER_MARKER)).results?.length) return { ok: true, detail: `found by the read of a new turn (turn ${turns} of this check)` };
    }
    return { manual: true, detail: `the marker comment was not seen in ${turns} turns` };
  });

export const commentChecks = Object.freeze({ read, turn, agent, other });
