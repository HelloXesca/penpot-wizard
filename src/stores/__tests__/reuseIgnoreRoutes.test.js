// SRS-26 FR-4.5, AC-10: what "Ignore on this page" hides reaches no list and not the agent, by any route.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

vi.mock('@/utils/guardrailPicture', async (orig) => ({ ...(await orig()), guardrailPictureFor: async () => ({}) }))
vi.mock('@/assets/agents/agents', () => ({ agents: [] }))
vi.mock('@/utils/streamingMessageUtils', () => ({ StreamHandler: class {} }))

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const { setOld } = await import('./guardrailsTestKit')
await import('@/stores/agentsStore') // enters the tools/stores import cycle from the stores side
const R = await import('../beautyReview')
const { suggestionsFor, fullCheckFor } = await import('@/assets/tools/beautyTools')
const { fixRequest } = await import('@/utils/beautySuggestions')
const { requestCards, groupFindings } = await import('@/utils/findingGroups')
const { ClientQueryType } = await import('@/types/types')

const asset = { type: 'colour', id: 'c', libraryId: 'acme', libraryName: 'Acme DS', name: 'Red', value: { color: '#d92d20', opacity: 1 } }
const F = (key) => ({
  key, rule: 'R-1', level: 'warning', shapes: [{ id: `s-${key}`, name: 'Box' }], owner: { id: 'u', name: 'Home', role: 'screen', path: ['Home'] },
  measured: { kind: 'colour' }, message: 'm', fix: { shapeId: `s-${key}`, text: 'Link it' }, unitLevel: false, asset,
})
let present
const reply = (req) => ({
  requestId: req.requestId, scope: { kind: 'page', pageId: 'p1', pageName: 'Home' }, checked: 3, findings: present,
  units: [], truncated: false, dropped: 0, layout: 'ok', rules: req.rules,
})

beforeEach(async () => {
  present = [F('k1'), F('k2')]
  store.__resetBeautyLint()
  R.__resetBeautyReview()
  R.installBeautyReview()
  setOld(settings, { reviewAfterTurn: true })
  const { $activeConversationId } = await import('@/stores/activeConversationStore')
  $activeConversationId.set('conv1')
  store.setLintRunner(async (req) => reply(req))
  R.__setReviewTransport(async (type) => (type === ClientQueryType.GET_TURN_CHANGES
    ? { success: true, payload: { rootTurnId: R.rootTurnIdFor(1), active: false, pageId: 'p1', changedIds: ['s-k1', 's-k2', 's-k3'], createdIds: ['s-k1', 's-k2', 's-k3'], parentIds: [], global: false, reasons: [], overflow: false } }
    : { success: false }))
  await store.checkAgain()
})
afterEach(() => { store.__resetBeautyLint(); R.__resetBeautyReview() })

const view = () => store.$beautyView.get()
const ignoreTheGroup = () => store.ignoreGroupOnPage(groupFindings(view().warnings)[0], 'not-a-problem')

describe('SRS-26 AC-10 Ignore on this page', () => {
  it('stores one entry', () => {
    ignoreTheGroup()
    const { ignored } = store.$beautyFile.get()
    expect(Object.keys(ignored)).toEqual(['g|R-1|warning|colour:acme:c|p1'])
    expect(Object.values(ignored)[0]).toMatchObject({ label: 'Red (Acme DS)', reason: 'not-a-problem' })
  })

  it('what it hides is not counted, also a later place, and Restore brings it back', async () => {
    ignoreTheGroup()
    present = [F('k1'), F('k2'), F('k3')]
    await store.checkAgain()
    expect(view().counts.warnings).toBe(0)
    expect(view().ignored).toEqual([])
    expect(view().ignoredGroups).toMatchObject([{ count: 3 }])
    store.restoreGroupOnPage(view().ignoredGroups[0].key)
    expect(view().counts.warnings).toBe(3)
  })

  it('is not given to the agent: send to agent', async () => {
    ignoreTheGroup()
    present = [F('k1'), F('k2'), F('k3')]
    const r = await suggestionsFor()
    expect(r.count).toBe(0)
    expect(r.text).not.toContain('[k3]')
    expect(r.leftOut.ignored).toBe(3)
  })

  it('is not given to the agent: beauty-check tags it as ignored by the user', async () => {
    ignoreTheGroup()
    const r = await fullCheckFor()
    expect(r.counts).toMatchObject({ open: 0, ignored: 2 })
    expect(r.text).toContain('ignored by user')
  })

  it('is not given to the agent: end of turn', async () => {
    ignoreTheGroup()
    await R.beginSuggestionTurn({ turnId: 1, conversationId: 'conv1' })
    present = [F('k1'), F('k2'), F('k3')]
    const decision = await R.endSuggestionTurn({ turnId: 1, outcome: 'done', userStopped: false, directorId: 'dir', directorCanDismiss: true })
    expect(decision).toBeNull()
  })

  it('end of turn does give a finding that no entry hides', async () => {
    await R.beginSuggestionTurn({ turnId: 1, conversationId: 'conv1' })
    present = [F('k1'), F('k2'), F('k3')]
    const decision = await R.endSuggestionTurn({ turnId: 1, outcome: 'done', userStopped: false, directorId: 'dir', directorCanDismiss: true })
    expect(decision?.text ?? JSON.stringify(decision)).toContain('k3')
  })

  it('is not given to the agent: "Ask the agent to fix these"', () => {
    ignoreTheGroup()
    expect(fixRequest(requestCards(view())).text).toBe('')
  })
})
