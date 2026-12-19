// SRS-8 AC-12, §10.4: model-based test. Random action sequences drive the REAL store
// (skillsStore), resolver, turn snapshot and skill file system tools, and after every step check
// the invariants of specs/quint/srs8_skills.qnt:
//   inv_readVisible, inv_visibleIsRule, inv_injectedAllowed, inv_fileApproved, inv_offNeverUsed,
//   inv_userOnlyNotListed, inv_usedAreWinners, inv_uniqueNamesPerAgent, inv_uniqueNamesInScope,
//   inv_builtinIntact, inv_listCap;
// and of specs/quint/srs8_file_storage.qnt:
//   inv_noLostUpdate, inv_approvedExisted, inv_turnApproved, inv_turnSameFile.
// File skills go through the real storage: two fake Penpot files reached through the real plugin
// handlers (src/skills/testing/fakePenpotFile.js), the real fileSkillsStore (reads, the 3 s
// fallback, filechange), the real saves, edits and approvals, and the real captureTurnSkills.
// Collaborators write straight into the fake file, including broken values. Bounds: RUNS runs of
// STEPS steps, 3 names, 2 agents, cap 2, 2 files (as in the models). A passing run is evidence,
// not proof.
import { describe, it, expect } from 'vitest'

class MemoryStorage {
  #m = new Map()
  getItem(k) { return this.#m.has(k) ? this.#m.get(k) : null }
  setItem(k, v) { this.#m.set(k, String(v)) }
  removeItem(k) { this.#m.delete(k) }
  clear() { this.#m.clear() }
}
Object.defineProperty(globalThis, 'localStorage', { value: new MemoryStorage(), configurable: true, writable: true })

const store = await import('@/stores/skillsStore')
const fileStore = await import('@/stores/fileSkillsStore')
const { encodeFileSkill, fileSkillKey } = await import('@/skills/fileSkills')
const { computeSkillHash } = await import('@/skills/hash')
const { createFakePenpotFile } = await import('@/skills/testing/fakePenpotFile')
const { PluginMessageType } = await import('@/types/types')
const { resolveSkills, unusableReason } = await import('@/skills/resolve')
const { mergeSticky } = await import('@/skills/sticky')
const { createSkillFsTools } = await import('@/assets/tools/skillFsTools')
const { literalRunner } = await import('@/skills/grepRunner')

const RUNS = Number(process.env.SRS8_MODEL_RUNS ?? 200)
const STEPS = Number(process.env.SRS8_MODEL_STEPS ?? 25)
const NAMES = ['alpha', 'beta', 'gamma']
const AGENTS = ['a0', 'a1']
const CAP = 2

/** Small seeded PRNG (mulberry32), so a failure prints a seed that reproduces it. */
function rng(seed) {
  let t = seed >>> 0
  const next = () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
  return { next, pick: (arr) => arr[Math.floor(next() * arr.length)], chance: (p) => next() < p }
}

const md = (name, body, userOnly) => `---\nname: ${name}\ndescription: About ${name}\n${userOnly ? 'disable-model-invocation: true\n' : ''}---\n${body}\n`

const BUILTINS = NAMES.slice(0, 2).map((name) => ({
  id: `builtin:${name}`, scope: 'builtin', name, description: `About ${name}`, body: `builtin ${name}`,
  disableModelInvocation: false, agents: [...AGENTS], hash: 'builtin:x',
  files: { 'SKILL.md': md(name, `builtin ${name}`), 'ref.md': `builtin ref ${name}` },
}))
const BUILTIN_SNAPSHOT = JSON.stringify(BUILTINS)
// Witnesses (as in the model): states the run must reach, so a pass is not vacuous.
const witness = {
  fileVisible: 0, reAdded: 0, overCap: 0, invoked: 0, readOk: 0, readHidden: 0, hiddenByWinner: 0,
  savedToFile: 0, conflictRefused: 0, readbackRefused: 0, fallbackUsed: 0, switchedFile: 0,
}

async function runOnce(seed) {
  const r = rng(seed)
  localStorage.clear()
  store.__reloadSkillsStores()
  fileStore.__resetFileSkills()
  const fakes = [createFakePenpotFile({ id: 'F1', userName: 'me' }), createFakePenpotFile({ id: 'F2', userName: 'me' })]
  let open = fakes[0]
  fileStore.__setFileSkillsTransport(open.transport)
  await fileStore.readFileSkills()
  let sticky = []
  let fileSeq = 0
  const existed = new Set() // ghost: every `fileId hash` a file held (inv_approvedExisted)
  const log = []

  const fileSkills = () => fileStore.$fileSkills.get().skills
  /** What a file holds now: id -> record, straight from the fake (no panel involved). */
  const held = (fake) => {
    const out = new Map()
    for (const [k, v] of fake.spaces.get('penpot-ai-wizard') ?? []) {
      if (!v) continue
      try { out.set(k.slice('skill.'.length), JSON.parse(v)) } catch { out.set(k.slice('skill.'.length), { name: null }) }
    }
    return out
  }
  const read = () => fileStore.readFileSkills({ timeoutMs: 50 })
  /** The `existed` ghost comes from what the files really hold, never from what the code reports. */
  const scan = async () => {
    for (const fake of fakes) {
      for (const rec of held(fake).values()) {
        if (!rec.files || !rec.sizes) continue
        if (Object.entries(rec.sizes).some(([p, n]) => rec.files[p]?.length !== n)) continue
        const { ok, hash } = await store.prepareSkill(rec.files, { scope: 'file' })
        if (ok) existed.add(`${fake.file.id} ${hash}`)
      }
    }
  }

  const personalSkills = () => store.personalSkillsForResolver()
  const assertNamesUnique = () => {
    const ps = personalSkills().map((s) => s.name)
    expect(new Set(ps).size, `inv_uniqueNamesInScope personal, seed ${seed}`).toBe(ps.length)
    for (const fake of fakes) {
      const fs = [...held(fake).values()].map((x) => x.name).filter(Boolean)
      expect(new Set(fs).size, `inv_uniqueNamesInScope file ${fake.file.id}, seed ${seed}`).toBe(fs.length)
    }
  }
  // inv_approvedExisted: every approval is for content the file really held.
  const assertApprovalsExisted = () => {
    for (const [fileId, byId] of Object.entries(store.$fileSkillApprovals.get())) {
      for (const hash of Object.values(byId)) expect(existed.has(`${fileId} ${hash}`), `inv_approvedExisted ${fileId} seed ${seed}`).toBe(true)
    }
  }

  const actions = {
    async addPersonal() {
      const name = r.pick(NAMES)
      const files = { 'SKILL.md': md(name, `p ${r.next()}`, r.chance(0.2)), 'ref.md': `p ref ${name}` }
      const { hash } = await store.prepareSkill(files)
      await store.addSkill(files, { reviewedHash: hash, agents: AGENTS.filter(() => r.chance(0.6)) })
    },
    async renamePersonal() {
      const s = r.pick(store.$userSkills.get())
      if (!s) return
      const files = { ...s.files, 'SKILL.md': store.renameSkillMd(s.files['SKILL.md'], r.pick(NAMES)) }
      const { hash } = await store.prepareSkill(files)
      await store.updateSkill(s.id, files, { reviewedHash: hash })
    },
    async deletePersonal() {
      const s = r.pick(store.$userSkills.get())
      if (s) store.deleteSkill(s.id)
    },
    async toggle() {
      const ids = [...BUILTINS.map((b) => b.id), ...personalSkills().map((s) => s.id), ...fileSkills().map((s) => s.id)]
      const id = r.pick(ids)
      if (id) store.setSkillOn(id, r.chance(0.5))
    },
    async assign() {
      const ids = [...BUILTINS.map((b) => b.id), ...personalSkills().map((s) => s.id), ...fileSkills().map((s) => s.id)]
      const id = r.pick(ids)
      if (id) store.setSkillAgents(id, AGENTS.filter(() => r.chance(0.5)))
    },
    // A collaborator adds or changes a file skill in either file (FR-5.5); names stay unique in
    // the file (FR-1.2). Sometimes the value is broken (FR-5.3: incomplete).
    async collaboratorWrites() {
      const fake = r.chance(0.8) ? open : r.pick(fakes)
      const name = r.pick(NAMES)
      const existing = [...held(fake)].find(([, rec]) => rec.name === name)
      const id = existing?.[0] ?? `f-${name}-${++fileSeq}`
      const files = { 'SKILL.md': md(name, `f ${r.next()}`, r.chance(0.2)), 'ref.md': `file ref ${name}` }
      const { hash } = await store.prepareSkill(files, { scope: 'file' })
      const value = encodeFileSkill({ id, name, files, hash, updatedBy: 'collaborator' })
      fake.put(fileSkillKey(id), r.chance(0.1) ? value.replace('"ref.md":"file', '"ref.md":"fil') : value)
    },
    async collaboratorDeletes() {
      const ids = [...held(open).keys()]
      if (ids.length) open.put(fileSkillKey(r.pick(ids)), '')
    },
    // The user approves what the review screen showed: the hash computed from the last read.
    async approve() {
      if (r.chance(0.5)) await read()
      const st = fileStore.$fileSkills.get()
      const s = r.pick(st.skills.filter((x) => !x.incomplete))
      if (s) store.approveFileSkill(st.fileId, s.id, s.hash)
    },
    // This user saves a new skill to the open file (FR-5.1, FR-5.6).
    async userSavesFile() {
      const name = r.pick(NAMES)
      const files = { 'SKILL.md': md(name, `u ${r.next()}`, r.chance(0.2)), 'ref.md': `my ref ${name}` }
      const { hash } = await store.prepareSkill(files, { scope: 'file' })
      const res = await store.addSkill(files, { scope: 'file', reviewedHash: hash, agents: AGENTS.filter(() => r.chance(0.6)) })
      if (res.ok) witness.savedToFile++
      else if (!open.state.canEdit) witness.readbackRefused++
    },
    // This user edits a file skill from the last read, which may be stale (FR-5.2).
    async userEditsFile() {
      const s = r.pick(fileSkills().filter((x) => !x.incomplete))
      if (!s) return
      if (r.chance(0.4)) {
        await actions.collaboratorWrites()
        await scan()
      }
      const files = { ...s.files, 'SKILL.md': `${s.files['SKILL.md']}edit ${r.next()}\n` }
      const { hash } = await store.prepareSkill(files, { scope: 'file' })
      const before = open.get(fileSkillKey(s.id))
      const res = await store.updateSkill(s.id, files, { reviewedHash: hash, expectedRaw: s.raw })
      // inv_noLostUpdate: a save replaces only the version the user read; a refused save changes nothing.
      if (res.ok) {
        expect(before, `inv_noLostUpdate seed ${seed}`).toBe(s.raw)
      } else {
        expect(open.get(fileSkillKey(s.id)), `inv_noLostUpdate (refused) seed ${seed}`).toBe(before)
        if (res.conflict) witness.conflictRefused++
      }
    },
    async toggleEditRights() {
      open.state.canEdit = r.chance(0.7)
    },
    // FR-5.2: another file opens; the plugin sends filechange.
    async switchFile() {
      open = open === fakes[0] ? fakes[1] : fakes[0]
      fileStore.__setFileSkillsTransport(open.transport)
      window.dispatchEvent(new MessageEvent('message', { data: { type: PluginMessageType.FILE_CHANGE, payload: { event: 'filechange' } } }))
      witness.switchedFile++
    },
    async turn() {
      const active = r.pick(AGENTS)
      const text = r.chance(0.4) ? `/${r.pick(NAMES)} go` : 'go'
      open.state.hang = r.chance(0.25) // the read at send times out: the 3 s fallback (FR-7.1)
      const snap = await store.captureTurnSkills(
        { role: 'user', text, activeAgentId: active, agentIds: AGENTS, conversationId: 'c', sticky, fileTimeoutMs: 5 },
        { builtin: BUILTINS, loadBuiltins: async (ids) => ({ loaded: ids, failed: [] }), getBuiltin: (id) => BUILTINS.find((b) => b.id === id), maxListed: CAP },
      )
      open.state.hang = false
      expect(snap, `captureTurnSkills never fails, seed ${seed}`).not.toBeNull()
      // what the turn was built from: the store's state right after the read (or the fallback)
      const { file, approvals } = store.fileSkillsForResolver()
      const winnersNow = resolveSkills({ builtin: BUILTINS, personal: personalSkills(), file, on: store.$skillOn.get(), approvals, agentIds: AGENTS }).winners
      // inv_turnSameFile: the turn's file skills come from the open file (also on the fallback)
      expect(snap.fileId === null || snap.fileId === open.file.id, `inv_turnSameFile seed ${seed}`).toBe(true)
      await checkSnapshot(snap, winnersNow, approvals, seed)
      if (snap.fileNotice && Object.values(snap.perAgent).some((v) => v.visible.some((x) => x.scope === 'file'))) witness.fallbackUsed++
      if (snap.invoked) witness.invoked++
      for (const v of Object.values(snap.perAgent)) {
        if (v.visible.some((x) => x.scope === 'file')) witness.fileVisible++
        if (v.reAdded.length) witness.reAdded++
      }
      const st = Object.values(snap.status)
      if (st.some((x) => x.overCapFor.length)) witness.overCap++
      if (st.some((x) => x.reason === 'hidden')) witness.hiddenByWinner++

      // Reads through the real tools, with store changes mid-turn (FR-7.2).
      const uses = []
      if (snap.invoked) uses.push({ ...snap.invoked, by: 'user', seq: uses.length + 1 + log.length * 10 })
      const [glob, read] = createSkillFsTools({ getSnapshot: () => snap, recordUse: (u) => uses.push({ ...u, seq: uses.length + 1 + log.length * 10 }), runner: literalRunner })
      const before = JSON.stringify(snap.perAgent)
      for (let k = 0; k < 3; k++) {
        const agent = r.pick(AGENTS)
        const name = r.pick(NAMES)
        const path = `/skills/${name}/${r.chance(0.7) ? 'SKILL.md' : 'ref.md'}`
        const res = await read.function({ path }, { experimental_context: { delegationChain: ['x', agent] } })
        const vis = snap.perAgent[agent].visible.find((s) => s.name === name)
        // inv_readVisible: a read succeeds exactly when the skill is visible to that agent, and
        // serves the snapshot's version.
        expect(res.success, `inv_readVisible ${agent} ${path} seed ${seed}`).toBe(!!vis)
        witness[vis ? 'readOk' : 'readHidden']++
        if (vis) expect(res.payload.content).toContain(vis.files[path.split('/').at(-1)].split('\n')[0])
        if (r.chance(0.3)) await actions[r.pick(['toggle', 'assign', 'collaboratorWrites', 'deletePersonal'])]()
        const g = await glob.function({ pattern: '/skills/*/SKILL.md' }, { experimental_context: { delegationChain: [agent] } })
        expect(g.payload.paths.map((p) => p.path.split('/')[2]).sort()).toEqual(snap.perAgent[agent].visible.map((s) => s.name).sort())
      }
      expect(JSON.stringify(snap.perAgent), `FR-7.2 snapshot fixed, seed ${seed}`).toBe(before)
      sticky = mergeSticky(sticky, uses)
    },
  }

  async function checkSnapshot(snap, winnersNow, approvals, seed) {
    const on = store.$skillOn.get()
    const winnerIds = new Set(winnersNow.map((w) => w.id))
    for (const agent of AGENTS) {
      const v = snap.perAgent[agent]
      const ids = (list) => list.map((s) => s.id)
      // inv_listCap
      expect(v.listed.length, `inv_listCap seed ${seed}`).toBeLessThanOrEqual(CAP)
      // inv_userOnlyNotListed
      for (const s of v.listed) expect(s.disableModelInvocation, `inv_userOnlyNotListed seed ${seed}`).toBeFalsy()
      // inv_visibleIsRule: visible = listed ∪ re-added ∪ invoked
      const rule = new Set([...ids(v.listed), ...v.reAdded, ...(v.invoked ? [v.invoked] : [])])
      expect(new Set(ids(v.visible)), `inv_visibleIsRule seed ${seed}`).toEqual(rule)
      for (const s of v.visible) {
        // inv_usedAreWinners, inv_offNeverUsed, inv_fileApproved
        expect(winnerIds.has(s.id), `inv_usedAreWinners ${s.id} seed ${seed}`).toBe(true)
        expect(on[s.id], `inv_offNeverUsed ${s.id} seed ${seed}`).not.toBe(false)
        if (s.scope === 'file') {
          // inv_fileApproved / inv_turnApproved: approved for this file at the hash recomputed from
          // the very files the agents get, and that content was really in the file
          expect(approvals[s.id], `inv_fileApproved ${s.id} seed ${seed}`).toBe(s.hash)
          expect(await computeSkillHash(s.files), `inv_fileApproved (recomputed) ${s.id} seed ${seed}`).toBe(s.hash)
          expect(existed.has(`${snap.fileId} ${s.hash}`), `inv_turnApproved existed ${s.id} seed ${seed}`).toBe(true)
          expect(unusableReason(s, { on, approvals })).toBeNull()
        }
      }
      // inv_uniqueNamesPerAgent
      const names = v.visible.map((s) => s.name)
      expect(new Set(names).size, `inv_uniqueNamesPerAgent seed ${seed}`).toBe(names.length)
      // inv_injectedAllowed: each re-added skill is a winner, and was invoked by the user or is listed
      const listedIds = new Set(ids(v.listed))
      for (const id of v.reAdded) {
        const entry = sticky.filter((e) => e.agentId === agent && e.skillId === id)
        const byUser = entry.some((e) => e.by === 'user') || v.invoked === id
        expect(winnerIds.has(id) && (byUser || listedIds.has(id)), `inv_injectedAllowed ${id} seed ${seed}`).toBe(true)
      }
    }
  }

  for (let step = 0; step < STEPS; step++) {
    const name = r.pick(Object.keys(actions))
    log.push(name)
    await actions[name]()
    await scan()
    assertNamesUnique()
    assertApprovalsExisted()
    // inv_builtinIntact: the store has no way to change a built-in
    expect(JSON.stringify(BUILTINS), `inv_builtinIntact seed ${seed}`).toBe(BUILTIN_SNAPSHOT)
    expect((await store.updateSkill('builtin:alpha', { 'SKILL.md': md('alpha', 'x') }, { reviewedHash: 'x' })).ok).toBe(false)
    expect(store.deleteSkill('builtin:alpha').ok).toBe(false)
  }
  return log
}

describe(`SRS-8 AC-12: model-based test (${RUNS} runs × ${STEPS} steps)`, () => {
  it('holds every invariant of srs8_skills.qnt on the real code', async () => {
    const counts = {}
    for (let seed = 1; seed <= RUNS; seed++) {
      const log = await runOnce(seed)
      for (const a of log) counts[a] = (counts[a] ?? 0) + 1
    }
    // every action was exercised
    for (const a of ['addPersonal', 'renamePersonal', 'deletePersonal', 'toggle', 'assign', 'collaboratorWrites', 'approve', 'collaboratorDeletes', 'userSavesFile', 'userEditsFile', 'toggleEditRights', 'switchFile', 'turn']) {
      expect(counts[a] ?? 0, a).toBeGreaterThan(0)
    }
    for (const [w, n] of Object.entries(witness)) expect(n, `witness ${w}`).toBeGreaterThan(0)
    console.info('SRS-8 model-based test witnesses:', JSON.stringify(witness))
    fileStore.__setFileSkillsTransport(null)
  }, 240000)
})
