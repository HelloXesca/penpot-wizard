// @covers SRS-26 AC-15 (FR-4.3, D-8, NFR-4): the line under a reply.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest'
import { atom } from 'nanostores'

const messages = vi.hoisted(() => ({ list: [] }))
vi.mock('@/stores/activeConversationStore', () => ({
  $activeConversationFull: atom({ id: 'conv' }), getActiveConversationId: () => 'conv', $activeConversationId: atom('conv'),
  $activeConversationMessages: atom([]), setReviewClaimer: () => {}, patchMessageReviews: () => {},
  getActiveMessages: () => messages.list,
}))

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const { setOld } = await import('@/stores/__tests__/guardrailsTestKit')
const { $reuseLines, noteReuseLeft, closeReuseLine } = await import('@/stores/reuseLineStore')

const asset = { type: 'colour', id: 'c', libraryId: 'l', libraryName: 'Acme DS', name: 'Red' }
const F = (key) => ({ key, rule: 'R-1', level: 'warning', message: 'm', shapes: [{ id: `s-${key}`, name: key }], owner: { id: 'u', name: 'U', path: [] }, asset })
const context = { touchedIds: ['s-k1', 's-k2', 's-k3'], createdIds: ['s-k1', 's-k2', 's-k3'], baseline: { status: 'ok', keys: [] } }

let lints
let findings
const reply = (role, id, extra = {}) => ({ id, role, content: id, ...extra })

beforeEach(() => {
  store.__resetBeautyLint()
  setOld(settings)
  $reuseLines.set({})
  lints = []
  findings = [F('k1'), F('k2'), F('k3')]
  messages.list = [reply('user', 'u1'), reply('assistant', 'a1'), reply('system', 's', { hidden: true }), reply('assistant', 'a2')]
  store.setSuggestionContextProvider(async () => context)
  store.__setBeautyTransport(async () => { throw new Error('no plugin message is expected') })
  store.setLintRunner(async (req) => { lints.push(req); return { requestId: req.requestId, scope: { pageId: 'p' }, findings } })
})
afterAll(() => new Promise((r) => setTimeout(r, 1100)))

const run = () => noteReuseLeft({ conversationId: 'conv' })

describe('SRS-26 the line under a reply', () => {
  it('AC-15: the line is set on the last reply with the right count', async () => {
    await run()
    expect($reuseLines.get()).toEqual({ a2: { count: 3, keys: ['k1', 'k2', 'k3'], closed: false } })
    expect(lints).toHaveLength(1)
    expect(lints[0]).toMatchObject({ scope: 'page', rules: ['R-1', 'R-3', 'R-5'], sliced: true }) // SRS-15 NFR-2
  })

  it('AC-15: nothing left, Lint off, or Show me off for the three rules: no line and no lint', async () => {
    findings = []
    await run()
    expect($reuseLines.get()).toEqual({})
    lints = []
    const v2 = settings.$guardrailsV2.get()
    settings.$guardrailsV2.set({ ...v2, rules: { ...v2.rules, 'R-1': { warning: { show: false } }, 'R-3': { warning: { show: false } }, 'R-5': { hint: { show: false } } } })
    await run()
    settings.$guardrailsV2.set({ ...v2, types: { ...v2.types, lint: { on: false } } })
    await run()
    expect(lints).toEqual([])
    expect($reuseLines.get()).toEqual({})
  })

  it('AC-15: without a reply of the last turn, or in another conversation, or after a failed lint, no line', async () => {
    messages.list = [reply('assistant', 'a1'), reply('user', 'u2')]
    await run()
    expect($reuseLines.get()).toEqual({})
    messages.list = [reply('assistant', 'a1')]
    await noteReuseLeft({ conversationId: 'another' })
    store.setLintRunner(async () => { throw new Error('boom') })
    await run()
    expect($reuseLines.get()).toEqual({})
  })

  it('AC-15: the line stays with its reply when another turn starts during the check', async () => {
    store.setLintRunner(async (req) => {
      messages.list = [...messages.list, reply('user', 'u2'), reply('assistant', 'a3')]
      return { requestId: req.requestId, scope: { pageId: 'p' }, findings }
    })
    await run()
    expect(Object.keys($reuseLines.get())).toEqual(['a2'])
  })

  it('AC-15: closing it keeps it closed', async () => {
    await run()
    closeReuseLine('a2')
    expect($reuseLines.get().a2.closed).toBe(true)
  })

  it('NFR-4: no model call is made', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch')
    await run()
    expect(fetched).not.toHaveBeenCalled()
    fetched.mockRestore()
  })
})
