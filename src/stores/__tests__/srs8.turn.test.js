// SRS-8 AC-7: turns. Real: conversationActionsStore, skillsStore, the snapshot, the resolver, the
// skill tools, streamingMessageStore and conversationsMetadataStore. Fake: the agent and the
// conversation's message storage.
import { describe, it, expect, vi, beforeEach } from 'vitest'

class MemoryStorage {
  #m = new Map()
  getItem(k) { return this.#m.has(k) ? this.#m.get(k) : null }
  setItem(k, v) { this.#m.set(k, String(v)) }
  removeItem(k) { this.#m.delete(k) }
  clear() { this.#m.clear() }
}
Object.defineProperty(globalThis, 'localStorage', { value: new MemoryStorage(), configurable: true, writable: true })

let behave = async () => {}
const seen = []
vi.mock('@/stores/agentsStore', async () => {
  const { atom } = await import('nanostores')
  const agent = (id) => ({
    id,
    instance: {
      stream: async ({ experimental_context }) => {
        await behave(id, experimental_context)
        return { fullStream: (async function* () { yield { type: 'text-delta', text: 'ok' } })() }
      },
    },
  })
  return {
    getAgentById: (id) => agent(id),
    $activeAgent: atom('designer'),
    setActiveAgent: vi.fn(),
    $combinedAgents: atom([{ id: 'designer' }, { id: 'drawer' }]),
  }
})
const added = []
vi.mock('@/stores/activeConversationStore', async () => {
  const { atom } = await import('nanostores')
  return {
    $activeConversationId: atom('conv'), $activeConversationFull: atom({ id: 'conv' }),
    $activeConversationMessages: atom([]), setReviewClaimer: () => {}, patchMessageReviews: () => {}, // SRS-24 FR-10
    loadActiveConversation: vi.fn(), clearActiveConversation: vi.fn(),
    addMessageToActive: (m) => { added.push(m); return `id${added.length}` }, addMessageTo: () => true, getActiveMessages: () => [],
  }
})
vi.mock('@/utils/messagesStorageUtils', () => ({ deleteConversationData: vi.fn(), saveMessagesToStorage: vi.fn(), loadMessagesFromStorage: () => [] }))
vi.mock('@/utils/messagesForAgentUtils', () => ({ convertMessagesForAgent: (m) => m }))
vi.mock('@/utils/streamingMessageUtils', () => ({
  StreamHandler: class {
    constructor(s) { this.s = s }
    async handleStream() { for await (const c of this.s) void c; return '' }
  },
}))
vi.mock('@/utils/modelUtils', () => ({ createModelInstance: vi.fn() }))

const { sendUserMessage } = await import('@/stores/conversationActionsStore')
const { $activeConversationId } = await import('@/stores/activeConversationStore')
const { $conversationsMetadata, getStickySkills } = await import('@/stores/conversationsMetadataStore')
const { getTurnSkills, abortCurrentStream, setPendingHandoff } = await import('@/stores/streamingMessageStore')
const { addSkill, prepareSkill, setSkillOn, setSkillAgents, deleteSkill, __reloadSkillsStores } = await import('@/stores/skillsStore')
const { skillFsTools } = await import('@/assets/tools/skillFsTools')
const { __setFileSkillsTransport, __resetFileSkills } = await import('@/stores/fileSkillsStore')
const { noFileTransport } = await import('@/skills/testing/fakePenpotFile')
const [, skillRead] = skillFsTools

const md = (name, body) => `---\nname: ${name}\ndescription: About ${name}\n---\n${body}\n`
async function addPersonal(name, body = `Rules of ${name}.`, agents = ['designer'], extra = {}) {
  const files = { 'SKILL.md': md(name, body) }
  if (extra.userOnly) files['SKILL.md'] = files['SKILL.md'].replace('---\n' + body, 'disable-model-invocation: true\n---\n' + body)
  const { hash } = await prepareSkill(files)
  const r = await addSkill(files, { reviewedHash: hash, agents })
  if (!r.ok) throw new Error(r.error)
  return r.id
}
const visibleNames = (snap, agent) => snap.perAgent[agent].visible.map((s) => s.name)

beforeEach(() => {
  localStorage.clear()
  __reloadSkillsStores()
  __setFileSkillsTransport(noFileTransport)
  __resetFileSkills()
  added.length = 0
  seen.length = 0
  behave = async () => {}
  $activeConversationId.set('conv')
  $conversationsMetadata.set([
    { id: 'conv', agentId: 'designer', createdAt: new Date(), messageCount: 0 },
    { id: 'other', agentId: 'designer', createdAt: new Date(), messageCount: 0 },
  ])
})

describe('SRS-8 AC-7: the snapshot is fixed for the turn (FR-7.1, FR-7.2)', () => {
  it('changes during a turn apply from the next message', async () => {
    const id = await addPersonal('brand')
    const del = await addPersonal('gone')
    behave = async (agent) => {
      seen.push(visibleNames(getTurnSkills(), agent))
      setSkillOn(id, false) // the user turns it off mid-turn
      deleteSkill(del)
      setSkillAgents('builtin:penpot-naming', ['designer'])
      seen.push(visibleNames(getTurnSkills(), agent))
    }
    await sendUserMessage('hi')
    expect(seen[0]).toEqual(seen[1])
    expect(seen[0]).toEqual(expect.arrayContaining(['brand', 'gone', 'icon-libraries']))
    expect(seen[0]).not.toContain('penpot-naming')
    expect(getTurnSkills()).toBeNull()

    seen.length = 0
    behave = async (agent) => { seen.push(visibleNames(getTurnSkills(), agent)) }
    await sendUserMessage('again')
    expect(seen[0]).not.toContain('brand')
    expect(seen[0]).not.toContain('gone')
    expect(seen[0]).toContain('penpot-naming')
  })

  it('built-in skills in the snapshot carry all their files', async () => {
    behave = async (agent) => { seen.push(getTurnSkills().perAgent[agent].visible.find((s) => s.name === 'icon-libraries')) }
    await sendUserMessage('icons')
    expect(Object.keys(seen[0].files)).toEqual(expect.arrayContaining(['SKILL.md', 'libraries/lucide.md', 'names/lucide-outline.txt']))
  })
})

describe('SRS-8 AC-7: /name (FR-6.6)', () => {
  it('an exact winner is invoked for the active agent, shown as a chip, and becomes sticky', async () => {
    await addPersonal('release', 'Ship it.', [], { userOnly: true })
    behave = async (agent) => { seen.push(getTurnSkills().perAgent[agent]) }
    await sendUserMessage('/release now please')
    expect(seen[0].invoked).toBe(seen[0].visible.find((x) => x.name === 'release').id)
    expect(seen[0].loaded.map((s) => s.name)).toEqual(['release'])
    expect(seen[0].listed.map((s) => s.name)).not.toContain('release') // user-only
    expect(added[0]).toMatchObject({ role: 'user', content: '/release now please', skill: 'release' })
    expect(getStickySkills('conv')).toEqual([expect.objectContaining({ agentId: 'designer', by: 'user' })])

    // next turn: still loaded, though never assigned
    seen.length = 0
    await sendUserMessage('and again')
    expect(seen[0].loaded.map((s) => s.name)).toEqual(['release'])
  })

  it('other text starting with / is ordinary text', async () => {
    const id = await addPersonal('release', 'Ship it.', [])
    behave = async () => { seen.push(getTurnSkills()) }
    for (const text of ['/releases x', '/release,now', 'use /release', '/Release x']) await sendUserMessage(text)
    for (const snap of seen) expect(snap.invoked).toBeNull()
    expect(added.every((m) => !m.skill)).toBe(true)
    setSkillOn(id, false)
    seen.length = 0
    await sendUserMessage('/release x')
    expect(seen[0].invoked).toBeNull()
  })
})

describe('SRS-8 AC-7: skill uses become sticky (FR-7.3)', () => {
  const readBrand = async (agent, ctx) => {
    const r = await skillRead.function({ path: '/skills/brand/SKILL.md' }, { experimental_context: { delegationChain: [...ctx.delegationChain, ...(agent === 'designer' ? [] : [agent])] } })
    expect(r.success).toBe(true)
  }

  it.each([
    ['answered', async () => {}],
    ['failed', async () => { throw new Error('model down') }],
    ['stopped', async () => { abortCurrentStream() }],
  ])('on a turn that is %s', async (_, after) => {
    await addPersonal('brand')
    behave = async (agent, ctx) => { await readBrand(agent, ctx); await after() }
    await sendUserMessage('hi')
    expect(getStickySkills('conv')).toEqual([expect.objectContaining({ agentId: 'designer', skillId: expect.stringMatching(/^p-/), by: 'read' })])
  })

  it('keeps uses from before a handoff, and the handoff continues on the same snapshot', async () => {
    await addPersonal('brand')
    const snaps = []
    let calls = 0
    behave = async (agent, ctx) => {
      snaps.push(getTurnSkills())
      if (calls++ === 0) {
        await readBrand(agent, ctx)
        setPendingHandoff({ agentId: 'drawer', handoffContent: 'over to you' })
        abortCurrentStream()
      }
    }
    await sendUserMessage('hi')
    expect(calls).toBe(2)
    expect(snaps[1]).toBe(snaps[0])
    expect(getStickySkills('conv')).toEqual([expect.objectContaining({ agentId: 'designer', by: 'read' })])
  })

  it('uses the conversation id captured at send, even if the user switches mid-turn', async () => {
    await addPersonal('brand')
    behave = async (agent, ctx) => { $activeConversationId.set('other'); await readBrand(agent, ctx) }
    await sendUserMessage('hi')
    expect(getStickySkills('conv')).toHaveLength(1)
    expect(getStickySkills('other')).toEqual([])
  })

  it('a read sticky skill is re-added next turn while listed', async () => {
    const id = await addPersonal('brand', 'Use red.')
    behave = readBrand
    await sendUserMessage('hi')
    behave = async (agent) => { seen.push(getTurnSkills().perAgent[agent].loaded.map((s) => s.name)) }
    await sendUserMessage('more')
    expect(seen[0]).toEqual(['brand'])
    setSkillAgents(id, [])
    await sendUserMessage('more')
    expect(seen[1]).toEqual([])
  })
})
