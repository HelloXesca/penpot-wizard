// @covers SRS-24 AC-39
// SRS-24 FR-8.4: the diagnostic is in the tool output for the chat and in nothing a model gets. Every request goes to a
// fake decide; fetch is stubbed to throw.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

vi.mock('@/assets/agents/agents', () => ({ agents: [] }))
vi.mock('@/utils/streamingMessageUtils', () => ({ StreamHandler: class {} }))
vi.mock('@/assets/tools/previewTools', () => ({ chatModelReadsImages: () => true }))

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const G = await import('@/stores/guardrailRoutingStore')
const J = await import('@/stores/judgeStore')
const { $activeConversationId } = await import('@/stores/activeConversationStore')
const { resetTurnBudget } = await import('@/stores/turnBudget')
const P = await import('@/utils/guardrailPicture')
const tools = await import('../judgeTools')
const { convertMessagesForAgent } = await import('@/utils/messagesForAgentUtils')
const { createWorld, noul, noNetwork } = await import('@/stores/__tests__/judgeWorld')

const CANARY = 'canary: 1 not sent'
let fetchStub
const setup = (answers = {}) => { createWorld({ store, J, settings, G }, { findings: {}, fx: { answers } }) }

beforeEach(() => {
  fetchStub = noNetwork(vi)
  store.__resetBeautyLint()
  J.__resetJudgeStore()
  P.clearGuardrailPictureCache()
  resetTurnBudget()
  $activeConversationId.set('conv1')
})
afterEach(() => {
  expect(fetchStub).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
  store.__resetBeautyLint()
  J.__resetJudgeStore()
})

const output = () => ({ success: true, message: 'm', payload: { judgements: 'J', count: 0, diagnostic: [CANARY] } })
const without = () => ({ success: true, message: 'm', payload: { judgements: 'J', count: 0 } })

describe('SRS-24 AC-39 FR-8.4 the diagnostic of beauty-judge', () => {
  it('SRS-24 AC-39 an unsure answer is in payload.diagnostic; a clean run and a refusal have none', async () => {
    setup({ clash: noul(0.5), clash__r1: noul(0.5), clash__r2: noul(0.5) })
    const r = await tools.runBeautyJudge({ shapeId: 'A', medium: 'website' })
    expect(r.payload.diagnostic).toEqual(['clash: unsure at 0.50, then 0.50 and 0.50, kept as unsure'])
    expect(r.message).not.toContain('unsure at')
    expect(r.payload.judgements).not.toContain('unsure at')
    store.__resetBeautyLint()
    J.__resetJudgeStore()
    resetTurnBudget()
    setup()
    const clean = await tools.runBeautyJudge({ shapeId: 'A', medium: 'website' })
    expect(clean.payload.status).toBe('done')
    expect(clean.payload).not.toHaveProperty('diagnostic')
    setup()
    const refused = await tools.runBeautyJudge({ shapeId: 'loose', medium: 'website' })
    expect(refused.payload).not.toHaveProperty('diagnostic')
  })

  const toModel = (args) => tools.judgeTools[0].toModelOutput(args)

  it('SRS-24 AC-39 toModelOutput without a picture (json): the field is gone and the output is not touched', () => {
    const o = output()
    const got = toModel({ toolCallId: 't1', output: o })
    expect(got.type).toBe('json')
    expect(JSON.stringify(got)).not.toMatch(/canary|diagnostic/)
    expect(got).toEqual(P.guardrailToModelOutput({ toolCallId: 't1', output: without() }))
    expect(o.payload.diagnostic).toEqual([CANARY])
  })

  it('SRS-24 AC-39 toModelOutput with a picture (content): the same', async () => {
    await P.guardrailPictureFor({ shapeIds: ['a'], slot: 'turn', toolCallId: 't1', make: async () => ({ ok: true, base64: 'B64', mediaType: 'image/png', text: 'PIC' }) })
    const o = output()
    const got = toModel({ toolCallId: 't1', output: o })
    expect(got.type).toBe('content')
    expect(JSON.stringify(got)).not.toMatch(/canary|diagnostic/)
    expect(got).toEqual(P.guardrailToModelOutput({ toolCallId: 't1', output: without() }))
    expect(o.payload.diagnostic).toEqual([CANARY])
  })

  it('SRS-24 AC-39 toModelOutput with no output and with a refusal is as before', () => {
    for (const o of [undefined, { success: true, message: 'm', payload: { refused: 'off' } }, { success: false }]) {
      expect(toModel({ toolCallId: 'x', output: o })).toEqual(P.guardrailToModelOutput({ toolCallId: 'x', output: o }))
    }
  })

  it('SRS-24 AC-39 a stored tool call is not replayed to the model, also after a reload', () => {
    const messages = [
      { id: '1', role: 'user', content: 'judge it' },
      { id: '2', role: 'assistant', content: 'done', toolCalls: [{ toolCallId: 't1', toolName: 'beautyJudge', output: output() }] },
    ]
    const out = convertMessagesForAgent(JSON.parse(JSON.stringify(messages)))
    expect(out).toHaveLength(2)
    expect(JSON.stringify(out)).not.toMatch(/canary|diagnostic/)
  })
})
