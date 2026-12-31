// E2E-only. SRS-23 step 4, package M: the sizes the plan needs before the build (comment threads,
// layers, the library check). One check per command (`run-srs23-scale`, args.check): the make checks
// change the file and run only on a file whose name starts with "E2E". Results hold counts and times.
import { SRS23_PROBE } from '@/plugin/e2eSrs23Probe.js';
import { errText, probe, redact, stats } from './srs23Engine.js';

export const SCALE = Object.freeze({
  THREADS: 300, LAYERS: 2000, BATCH: 20, BOARDS: 2, MAKE_MS: 1200000, AT: Object.freeze([3, 6, 12, 24]), RUNS: 2,
});
const CALL_MS = 360000;

let args = {};
export function setScaleArgs(next) {
  args = { ...next };
}

const scale = (ctx, op, payload = {}) => probe(ctx, SRS23_PROBE.SCALE, { op, ...payload }, CALL_MS);
const guarded = (body) => async (ctx) => {
  try {
    return await body(ctx);
  } catch (e) {
    return e.unavailable ? { skip: true, detail: errText(e) } : { ok: false, detail: `threw: ${errText(e)}` };
  }
};
const errorsText = (r) => (r.errors ? `; errors ${r.errors}${r.rateLimit ? ' (looks like a rate limit)' : ''}: ${r.errorTexts.map(redact).join(' / ')}` : '');

const commentsMake = guarded(async (ctx) => {
  const target = args.target ?? SCALE.THREADS;
  const started = ctx.now();
  let { count } = await scale(ctx, 'comments-count');
  const before = count;
  let made = 0;
  let replies = 0;
  let ms = 0;
  let errors = '';
  while (count < target && ctx.now() - started < SCALE.MAKE_MS && !ctx.stopRequested()) {
    const r = await scale(ctx, 'comments-make', { from: count, n: Math.min(SCALE.BATCH, target - count) });
    made += r.made;
    replies += r.replies;
    ms += r.ms;
    count += r.made;
    ctx.say(`comment threads: ${count} of ${target}`);
    if (r.errors) {
      errors = errorsText(r);
      break;
    }
  }
  const detail = `${before} threads before, ${made} added with ${replies} replies, ${count} now (target ${target}); ${made ? Math.round(ms / made) : 0} ms per thread, 4 at a time${errors}`;
  return count >= target ? { ok: true, detail } : { warn: true, detail };
});

const readLine = (label, r) => `${label}: ${r.read} of ${r.threads} threads (${r.comments} comments) in ${r.ms} ms, ${r.read ? Math.round(r.ms / r.read) : 0} ms per thread, one call ${r.callMs} ms, slowest ${r.slowestMs} ms${errorsText(r)}`;

const commentsRead = guarded(async (ctx) => {
  const listed = await scale(ctx, 'threads-list', { runs: 5, keep: true });
  if (!listed.count) return { manual: true, detail: 'no comment thread in this file: run SCALE-comments-make first' };
  const l = stats(listed.times);
  const lines = [`list of ${listed.count} threads, ${l.n} runs: median ${l.median} ms, first ${l.first} ms, slowest ${l.max} ms`];
  let errors = 0;
  const run = async (label, payload) => {
    ctx.say(label);
    const r = await scale(ctx, 'comments-read', payload);
    errors += r.errors;
    lines.push(readLine(label, r));
  };
  for (let n = 1; n <= SCALE.RUNS; n += 1) {
    for (const at of SCALE.AT) await run(`${at} at a time, run ${n}`, { at });
  }
  for (const first of [30, 100]) await run(`first ${first}, 6 at a time`, { at: 6, first });
  await run('kept thread objects, 6 at a time', { at: 6, useKept: true });
  const reply = await scale(ctx, 'kept-reply');
  lines.push(reply.tried
    ? `a kept thread object after a new reply: ${reply.before} -> ${reply.after} comments (${reply.after > reply.before ? 'the reply is seen' : 'the reply is NOT seen'})`
    : 'kept thread object after a new reply: not tried (no own marker thread)');
  const detail = lines.join(' || ');
  return errors ? { warn: true, detail } : { ok: true, detail };
});

const commentsRemove = guarded(async (ctx) => {
  const started = ctx.now();
  const skip = [];
  let removed = 0;
  let ms = 0;
  for (;;) {
    const r = await scale(ctx, 'comments-remove', { n: SCALE.BATCH, skip });
    removed += r.removed;
    ms += r.ms;
    skip.push(...r.notOurs);
    ctx.say(`removed ${removed}, ${r.left} still to look at`);
    const stuck = r.errors > 0 && r.removed === 0;
    if (stuck || !r.left || ctx.now() - started > SCALE.MAKE_MS || ctx.stopRequested()) {
      const detail = `${removed} marker threads removed, ${removed ? Math.round(ms / removed) : 0} ms each, ${skip.length} own threads without the marker kept, ${r.left} not looked at${errorsText(r)}`;
      return r.errors || r.left ? { warn: true, detail } : { ok: true, detail };
    }
  }
});

const screensMake = guarded(async (ctx) => {
  const target = args.target ?? SCALE.LAYERS;
  const { current } = await scale(ctx, 'screens-pages');
  const started = ctx.now();
  let made = 0;
  let ms = 0;
  let r;
  try {
    do {
      r = await scale(ctx, 'screens-make', { target, maxBoards: SCALE.BOARDS });
      made += r.made;
      ms += r.ms;
      ctx.say(`layers: ${r.layers} of ${target}`);
    } while (!r.done && r.made > 0 && ctx.now() - started < SCALE.MAKE_MS && !ctx.stopRequested());
  } finally {
    await scale(ctx, 'open', { pageId: current }).catch(() => {});
  }
  const detail = `${made} boards added, ${r.boards} of ${r.total} now (${r.layers} layers on 4 pages); ${made ? Math.round(ms / (made * 100)) : 0} ms per layer`;
  return r.done ? { ok: true, detail } : { warn: true, detail };
});

/** The planned screen file of one top-level item (plan 3.2 B3), to size the text the panel holds. */
function render(item) {
  const lines = [`# ${item.name}`, `id: ${item.id}   type: screen`, `layers: ${item.nodes.length - 1}`];
  for (const n of item.nodes.slice(1)) {
    lines.push(`${'  '.repeat(n.depth - 1)}- ${n.name} (${n.type})${n.text === undefined ? '' : `: "${n.text.replace(/\s+/g, ' ')}"`}`);
  }
  return lines.join('\n');
}

const screensRead = guarded(async (ctx) => {
  const { pages } = await scale(ctx, 'screens-pages');
  const items = [];
  const lines = [];
  const sum = { nodes: 0, work: 0, wall: 0, trip: 0, chars: 0, maxSlice: 0 };
  let lost = false;
  for (const [index, page] of pages.entries()) {
    const p = { nodes: 0, work: 0, wall: 0, trip: 0, chars: 0, maxSlice: 0, slices: 0, calls: 0 };
    let from = 0;
    while (from !== null) {
      const t0 = ctx.now();
      const r = await scale(ctx, 'screens-read', { pageId: page.id, from, maxNodes: 4000 });
      p.trip += Math.round(ctx.now() - t0);
      p.calls += 1;
      p.nodes += r.nodes;
      p.work += r.workMs;
      p.wall += r.wallMs;
      p.slices += r.slices;
      p.maxSlice = Math.max(p.maxSlice, r.maxSliceMs);
      p.chars += JSON.stringify(r.items).length;
      lost ||= r.lost;
      items.push(...r.items);
      from = r.next;
    }
    lines.push(`page ${index + 1}: ${p.nodes} layers, work ${p.work} ms, wall ${p.wall} ms, ${p.slices} slices, longest ${p.maxSlice} ms, ${p.calls} messages, ${p.chars} chars, round trip minus work ${p.trip - p.work} ms`);
    for (const k of ['nodes', 'work', 'wall', 'trip', 'chars']) sum[k] += p[k];
    sum.maxSlice = Math.max(sum.maxSlice, p.maxSlice);
  }
  let t0 = ctx.now();
  const files = items.map(render);
  const build = Math.round(ctx.now() - t0);
  t0 = ctx.now();
  let hits = 0;
  const word = /scale word/i;
  for (const file of files) for (const line of file.split('\n')) if (word.test(line)) hits += 1;
  const grep = Math.round(ctx.now() - t0);
  const held = files.reduce((n, f) => n + f.length, 0);
  const detail = [
    `TOTAL ${pages.length} pages, ${sum.nodes} layers: work ${sum.work} ms (${sum.nodes ? (sum.work / sum.nodes).toFixed(3) : 0} ms per layer), wall ${sum.wall} ms, round trips ${sum.trip} ms, longest slice ${sum.maxSlice} ms, ${sum.chars} chars sent${lost ? '; SOME LAYERS NOT READ' : ''}`,
    `panel: ${files.length} screen files built in ${build} ms, search of every line ${grep} ms (${hits} hits), ${held} chars held`,
    ...lines,
  ].join(' || ');
  return lost ? { warn: true, detail } : { ok: true, detail };
});

const libraryCheck = guarded(async (ctx) => {
  const r = await scale(ctx, 'library-check', { runs: 5 });
  const c = stats(r.connected);
  const lines = [`connected list: median ${c.median} ms, first ${c.first} ms, slowest ${c.max} ms`];
  r.libraries.forEach((l, i) => {
    const read = stats(l.read);
    const hash = stats(l.hash);
    lines.push(`library ${i + 1}: ${l.items} items, ${l.chars} chars, read median ${read.median} ms (slowest ${read.max}), hash median ${hash.median} ms (slowest ${hash.max})`);
  });
  if (!r.libraries.length) return { manual: true, detail: `${lines[0]} || no connected library: connect one for the hash times` };
  return { ok: true, detail: lines.join(' || ') };
});

export const scaleChecks = Object.freeze({ commentsMake, commentsRead, commentsRemove, screensMake, screensRead, libraryCheck });
