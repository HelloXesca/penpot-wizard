// E2E-only. SRS-8 §8.1 Spike S-1 and §8.3 checks V-1 to V-5, run inside Penpot. Automated rows
// probe what Penpot's source cannot tell (runtime limits, Worker in the panel iframe, timings);
// MANUAL rows describe what a person has to do and look at.
//
// Every probe key is `skill.f-e2e-*`. The plugin API cannot remove a key, so each probe leaves a
// key holding '' in the file; the panel ignores those (FR-5.1). Run this in a scratch file.
import { createWorkerRunner, TIMEOUT_ERROR } from '@/skills/grepRunner.js';

const KEY = (name) => `skill.f-e2e-${name}`;

async function fileInfo(ctx) {
  const r = await ctx.send(ctx.ClientQueryType.GET_FILE_SKILLS, {});
  if (!r?.success || !r.payload?.fileId) throw new Error(`no file: ${r?.payload?.error ?? r?.message}`);
  return r.payload;
}

async function write(ctx, fileId, key, value, expected) {
  const t0 = ctx.now();
  const r = await ctx.send(ctx.ClientQueryType.SAVE_FILE_SKILL, { fileId, key, value, expected });
  return { r, ms: Math.round(ctx.now() - t0) };
}

async function readValue(ctx, key) {
  const { entries } = await fileInfo(ctx);
  return entries.find((e) => e.key === key)?.value ?? '';
}

/** Writes `value` over whatever the key holds, then reads it back. */
async function roundTrip(ctx, fileId, key, value) {
  const before = await readValue(ctx, key);
  const w = await write(ctx, fileId, key, value, before);
  const after = await readValue(ctx, key);
  return { ...w, same: after === value, before };
}

export function addSkillChecks(add) {
  add('skills', 'S1-Q1-one', 'S-1 Q1', 'one key holds a 256,000-character skill and reads back', async (ctx) => {
    const { fileId } = await fileInfo(ctx);
    const value = JSON.stringify({ probe: 'x'.repeat(256000) });
    const rt = await roundTrip(ctx, fileId, KEY('big1'), value);
    ctx.store.bigFileId = fileId;
    return { ok: rt.r?.success && rt.same, detail: `${value.length} chars, write ${rt.ms} ms, success=${rt.r?.success} ${rt.r?.payload?.error ?? ''}` };
  });

  add('skills', 'S1-Q1-total', 'S-1 Q1', 'two such keys (512,000 characters in the file) read back', async (ctx) => {
    const { fileId } = await fileInfo(ctx);
    const value = JSON.stringify({ probe: 'y'.repeat(256000) });
    const rt = await roundTrip(ctx, fileId, KEY('big2'), value);
    const first = await readValue(ctx, KEY('big1'));
    return { ok: rt.r?.success && rt.same && first.length > 256000, detail: `second write ${rt.ms} ms; first still ${first.length} chars` };
  });

  add('skills', 'S1-Q4', 'S-1 Q4', "a deleted skill ('') is no longer listed", async (ctx) => {
    const { fileId } = await fileInfo(ctx);
    for (const k of [KEY('big1'), KEY('big2')]) {
      const cur = await readValue(ctx, k);
      if (cur) await write(ctx, fileId, k, '', cur);
    }
    const { entries } = await fileInfo(ctx);
    const left = entries.filter((e) => e.key.startsWith('skill.f-e2e-big'));
    return { ok: left.length === 0, detail: `listed after delete: ${left.length}` };
  });

  add('skills', 'S1-Q11', 'S-1 Q11', '50 consecutive writes: time', async (ctx) => {
    const { fileId } = await fileInfo(ctx);
    let prev = await readValue(ctx, KEY('burst'));
    const t0 = ctx.now();
    let failed = 0;
    for (let i = 0; i < 50; i++) {
      const v = `{"n":${i}}`;
      const { r } = await write(ctx, fileId, KEY('burst'), v, prev);
      if (!r?.success) failed += 1;
      else prev = v;
    }
    const ms = Math.round(ctx.now() - t0);
    await write(ctx, fileId, KEY('burst'), '', prev);
    return { ok: failed === 0, detail: `50 writes in ${ms} ms (${(ms / 50).toFixed(1)} ms each), failed ${failed}. Undo entries: see S1-Q5` };
  });

  add('skills', 'S1-conflict', 'FR-5.2', 'a write with a stale expected value is refused', async (ctx) => {
    const { fileId } = await fileInfo(ctx);
    const prev = await readValue(ctx, KEY('conflict'));
    await write(ctx, fileId, KEY('conflict'), '{"v":1}', prev);
    const { r } = await write(ctx, fileId, KEY('conflict'), '{"v":2}', '{"v":0}'); // stale: the file holds v1
    const now = await readValue(ctx, KEY('conflict'));
    await write(ctx, fileId, KEY('conflict'), '', now);
    return { ok: r?.payload?.conflict === true && now === '{"v":1}', detail: `conflict=${r?.payload?.conflict} value=${now}` };
  });

  add('skills', 'V5-regex', 'V-5 / S-1 Q12', 'skill-grep runs a regular expression in a Worker', async () => {
    const runner = createWorkerRunner();
    const r = await runner.search({ files: [{ path: '/skills/x/SKILL.md', text: 'alpha\nbeta 42\n' }], pattern: '\\d+', outputMode: 'content' });
    return { ok: r.ok && r.mode === 'regex' && r.results.length === 1, detail: `mode=${r.mode} ${r.notice ?? ''} ${r.error ?? ''}` };
  });

  add('skills', 'V5-timeout', 'V-5', 'a catastrophic pattern is stopped after 1 s', async (ctx) => {
    const runner = createWorkerRunner();
    const t0 = ctx.now();
    const r = await runner.search({ files: [{ path: '/skills/x/a.txt', text: `${'a'.repeat(40)}!` }], pattern: '(a+)+$' });
    const ms = Math.round(ctx.now() - t0);
    return { ok: !r.ok && r.error === TIMEOUT_ERROR && ms < 2500, detail: `${ms} ms: ${r.error ?? r.mode}` };
  });

  const manual = (id, ac, name, detail) => add('skills', id, ac, `MANUAL: ${name}`, async () => ({ manual: true, detail }));
  manual('S1-Q2', 'S-1 Q2', 'skills survive reload, other browser, duplicate, export/import, version restore',
    'Save a file skill; check the Skills tab after: reload; another browser; Duplicate file; export .penpot and import; restore a version.');
  manual('S1-Q3', 'S-1 Q3', 'view-only user', 'Open the file as a viewer and save a skill to the file: expect "Couldn\'t save to this file", nothing saved.');
  manual('S1-Q5', 'S-1 Q5', 'undo history', 'Save a file skill, then press Ctrl+Z in the canvas. Source says the write is in the undo stack: the skill disappears or reverts (it then shows as needing review or is gone). Record which.');
  manual('S1-Q6', 'S-1 Q6', 'dev and published builds read the same data', 'Save a skill with the dev build, open the file with the published plugin: the skill is listed.');
  manual('S1-Q7', 'S-1 Q7', 'connected library', 'Not used by this release (Q-1). Record whether library plugin data is readable.');
  manual('V1', 'V-1', 'two users',
    'User A adds a file skill with two reference files; reload; user B opens the file: "Needs your review" and the chat notice. B approves: it is used. A edits it: B sees it to review again.');
  manual('V2', 'V-2', 'designer reads and keeps a skill',
    'Assign a skill to Designer and ask for a matching task: it reads SKILL.md, then a reference file, and follows it; the next message applies it without a new read.');
  manual('V3', 'V-3', 'reads per prompt', 'Ten matching and ten unrelated prompts with the built-ins: count reads and characters read (tool calls in the chat).');
  manual('V4', 'V-4', '/name (superseded by V4-a, V4-b, V4-c: run-v4)', 'SUPERSEDED by the automated rows V4-a to V4-c (command run-v4). Manual version: /name with a user-only skill works; "/home page needs a header" is sent as text; /name of a skill that is off is sent as text.');

  addPersistChecks(add);
  addV4Checks(add);
}

// Persistence probes for S-1 Q2 (reload) and Q5 (undo). Two single-row groups, run on demand with
// run-persist-write and run-persist-read, with a person or a browser action in between.
function addPersistChecks(add) {
  add('persist-write', 'PERSIST-write', 'S-1 Q2/Q5', 'writes the probe key skill.f-e2e-persist', async (ctx) => {
    const { fileId } = await fileInfo(ctx);
    const value = JSON.stringify({ marker: `persist-${Date.now()}` });
    const before = await readValue(ctx, KEY('persist'));
    const w = await write(ctx, fileId, KEY('persist'), value, before);
    const after = await readValue(ctx, KEY('persist'));
    return { ok: w.r?.success && after === value, detail: `wrote ${value}` };
  });
  add('persist-read', 'PERSIST-read', 'S-1 Q2/Q5', 'reads the probe key skill.f-e2e-persist', async (ctx) => {
    const v = await readValue(ctx, KEY('persist'));
    return { ok: true, detail: `value=${v === '' ? '(empty or missing)' : v}` };
  });
}

// ---------------------------------------------------------------------------------------------
// V-4 automated (command run-v4, group 'v4', not part of run-all: it sends real chat messages).
// Each row uses a fresh conversation with the designer agent and cleans up in finally.

export const V4_NAME = 'e2e-useronly';
const V4_AGENT = 'designer';

async function realV4Deps() {
  const [actions, active, meta, skills, agents] = await Promise.all([
    import('@/stores/conversationActionsStore.js'),
    import('@/stores/activeConversationStore.js'),
    import('@/stores/conversationsMetadataStore.js'),
    import('@/stores/skillsStore.js'),
    import('@/stores/agentsStore.js'),
  ]);
  return {
    agentId: V4_AGENT,
    newConversation: () => actions.createNewConversation(V4_AGENT),
    send: (t) => actions.sendUserMessage(t),
    messages: () => active.$activeConversationMessages.get(),
    conversationId: () => active.$activeConversationId.get(),
    sticky: (id) => meta.getStickySkills(id),
    prepareSkill: skills.prepareSkill,
    addSkill: skills.addSkill,
    deleteSkill: skills.deleteSkill,
    setSkillOn: skills.setSkillOn,
    personalSkills: () => skills.personalSkillsForResolver(),
    agentExists: () => !!agents.getAgentById(V4_AGENT),
  };
}

function skillFiles(marker) {
  return {
    'SKILL.md': `---\nname: ${V4_NAME}\ndescription: E2E probe, user only. Never use it on your own.\ndisable-model-invocation: true\n---\n\nThis is an E2E probe skill. When the user invokes it, include the word ${marker} in your reply.\n`,
  };
}

async function withV4Skill(d, marker, fn) {
  for (const s of d.personalSkills()) if (s.name === V4_NAME) d.deleteSkill(s.id); // leftovers of an earlier run
  const files = skillFiles(marker);
  const { ok, hash, parsed } = await d.prepareSkill(files, { scope: 'personal' });
  if (!ok) throw new Error(`probe skill does not parse: ${parsed.errors?.[0]}`);
  const saved = await d.addSkill(files, { agents: [V4_AGENT], reviewedHash: hash });
  if (!saved.ok) throw new Error(`could not save the probe skill: ${saved.error}`);
  try {
    return await fn(saved.id);
  } finally {
    d.deleteSkill(saved.id); // also prunes its on/off and assignment settings
  }
}

/** Sends `text` in a fresh conversation; returns the user message, its sticky entries and the reply. */
async function sendFresh(d, text) {
  await d.newConversation();
  const before = d.messages().length;
  await d.send(text);
  const msgs = d.messages().slice(before);
  const user = msgs.find((m) => m.role === 'user' && !m.hidden);
  const assistant = msgs.filter((m) => m.role === 'assistant');
  return {
    user,
    sticky: d.sticky(d.conversationId()) || [],
    reply: String(assistant[assistant.length - 1]?.content || ''),
    toolCalls: assistant.flatMap((m) => m.toolCalls || []).map((c) => c.toolName || c.name),
  };
}

export function addV4Checks(add) {
  const deps = async (ctx) => ctx.v4Deps ?? realV4Deps();
  const marker = () => `zebrafish${Math.random().toString(36).slice(2, 7)}`;

  add('v4', 'V4-a', 'V-4', 'automated: /e2e-useronly (user-only skill) is invoked', async (ctx) => {
    const d = await deps(ctx);
    const m = marker();
    return withV4Skill(d, m, async (id) => {
      const text = `/${V4_NAME} say hi`;
      const r = await sendFresh(d, text);
      const chip = r.user?.skill === V4_NAME;
      const stuck = r.sticky.some((e) => e.skillId === id && e.by === 'user');
      return {
        ok: chip && stuck,
        detail: `chip=${r.user?.skill ?? 'none'} stickyByUser=${stuck} replyHasMarker=${r.reply.includes(m)} toolCalls=${r.toolCalls.join(',') || 'none'}`,
      };
    });
  }, { timeoutMs: 300000 });

  add('v4', 'V4-b', 'V-4', 'automated: "/home page needs a header" invokes nothing and is sent unchanged', async (ctx) => {
    const d = await deps(ctx);
    return withV4Skill(d, marker(), async () => {
      const text = '/home page needs a header';
      const r = await sendFresh(d, text);
      const unchanged = r.user?.content === text;
      const none = !r.user?.skill && !r.sticky.some((e) => e.by === 'user');
      return { ok: unchanged && none, detail: `unchanged=${unchanged} chip=${r.user?.skill ?? 'none'} userUses=${r.sticky.filter((e) => e.by === 'user').length}` };
    });
  }, { timeoutMs: 300000 });

  add('v4', 'V4-c', 'V-4', 'automated: /e2e-useronly with the skill off is sent as plain text', async (ctx) => {
    const d = await deps(ctx);
    return withV4Skill(d, marker(), async (id) => {
      d.setSkillOn(id, false);
      const text = `/${V4_NAME} say hi`;
      const r = await sendFresh(d, text);
      const unchanged = r.user?.content === text;
      const none = !r.user?.skill && !r.sticky.some((e) => e.skillId === id);
      return { ok: unchanged && none, detail: `unchanged=${unchanged} chip=${r.user?.skill ?? 'none'} stickyForSkill=${r.sticky.some((e) => e.skillId === id)}` };
    });
  }, { timeoutMs: 300000 });
}
