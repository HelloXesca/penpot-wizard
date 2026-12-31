// SRS-20 AC-8 (FR-7.2 to FR-7.5): the guardrail picture helper.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

let reads = true
const makeLookAtPicture = vi.fn()
vi.mock('@/assets/tools/previewTools', () => ({ chatModelReadsImages: () => reads }))
vi.mock('@/assets/tools/lookAtTool', () => ({ makeLookAtPicture: (...a) => makeLookAtPicture(...a) }))

const G = await import('../guardrailPicture')
const budget = await import('@/stores/turnBudget')
const OK = { ok: true, base64: 'B64', mediaType: 'image/png', text: 'PIC TEXT' }
const base = { shapeIds: ['a'], keys: ['k'], slot: 'turn', toolCallId: 't1' }

beforeEach(() => {
  reads = true
  makeLookAtPicture.mockReset().mockResolvedValue(OK)
  budget.resetTurnBudget()
  G.clearGuardrailPictureCache()
})
afterEach(() => vi.useRealTimers())

describe('pictureParts', () => {
  it('8 findings give 6 unique ids in listed order; items with ids work', () => {
    const items = Array.from({ length: 8 }, (_, i) => ({ fix: { shapeId: `s${i === 1 ? 0 : i}` } }))
    expect(G.pictureParts(items)).toEqual(['s0', 's2', 's3', 's4', 's5', 's6'])
    expect(G.pictureParts([{ ids: ['x', 'y'] }, { shapes: [{ id: 'z' }] }])).toEqual(['x', 'z'])
  })
})

describe('guardrailPictureFor', () => {
  it('makes one picture with the findings overlay and the keys', async () => {
    const r = await G.guardrailPictureFor({ ...base, shapeIds: ['a', 'b'] })
    expect(r.picture).toBe(OK)
    expect(makeLookAtPicture).toHaveBeenCalledTimes(1)
    expect(makeLookAtPicture).toHaveBeenCalledWith({ shapeIds: ['a', 'b'], context: 'surroundings', overlays: ['findings'] }, { findingKeys: ['k'], deadline: expect.any(Number), signal: undefined })
    expect(budget.getTurnBudgetUse()).toMatchObject({ guardrailPictures: 1, lookAts: 0 })
  })

  it('no ids: nothing, no budget', async () => {
    expect(await G.guardrailPictureFor({ ...base, shapeIds: [] })).toEqual({})
    expect(makeLookAtPicture).not.toHaveBeenCalled()
    expect(budget.getTurnBudgetUse().guardrailPictures).toBe(0)
  })

  it('no images: reason, make not called, budget 0', async () => {
    reads = false
    expect(await G.guardrailPictureFor({ ...base, toolCallId: undefined })).toEqual({ reason: G.REASONS.NO_IMAGES })
    expect(await G.guardrailPictureFor(base)).toEqual({ reason: G.REASONS.NO_IMAGES })
    expect(makeLookAtPicture).not.toHaveBeenCalled()
    expect(budget.getTurnBudgetUse().guardrailPictures).toBe(0)
  })

  it('tool slot without a call id: reason, no budget', async () => {
    expect(await G.guardrailPictureFor({ ...base, toolCallId: undefined })).toEqual({ reason: G.REASONS.NO_CALL })
    expect(budget.getTurnBudgetUse().guardrailPictures).toBe(0)
  })

  it('cap: the 4th turn call gets the reason; the end slot still gets one; look-ats stay 0', async () => {
    for (let i = 0; i < 3; i++) expect((await G.guardrailPictureFor({ ...base, toolCallId: `c${i}` })).picture).toBeTruthy()
    expect(await G.guardrailPictureFor({ ...base, toolCallId: 'c4' })).toEqual({ reason: G.REASONS.CAP })
    expect((await G.guardrailPictureFor({ ...base, slot: 'end', toolCallId: undefined })).picture).toBeTruthy()
    expect(budget.getTurnBudgetUse()).toMatchObject({ guardrailPictures: 4, lookAts: 0 })
  })

  it('export failure (ok false) and a throw refund', async () => {
    makeLookAtPicture.mockResolvedValueOnce({ ok: false, message: 'x' })
    expect(await G.guardrailPictureFor(base)).toEqual({ reason: G.REASONS.FAILED })
    makeLookAtPicture.mockRejectedValueOnce(new Error('boom'))
    expect(await G.guardrailPictureFor(base)).toEqual({ reason: G.REASONS.FAILED })
    expect(budget.getTurnBudgetUse().guardrailPictures).toBe(0)
  })

  it('timeout at 12 s refunds; a late result changes nothing', async () => {
    vi.useFakeTimers()
    let late
    makeLookAtPicture.mockReturnValueOnce(new Promise((res) => { late = res }))
    const p = G.guardrailPictureFor(base)
    await vi.advanceTimersByTimeAsync(11999)
    let done = false
    p.then(() => { done = true })
    await Promise.resolve()
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(2)
    expect(await p).toEqual({ reason: G.REASONS.TIMEOUT })
    late(OK)
    await Promise.resolve()
    expect(budget.getTurnBudgetUse().guardrailPictures).toBe(0)
  })

  it('abort while the export is pending: FAILED, refunded, timer cleared, late result changes nothing', async () => {
    vi.useFakeTimers()
    let late
    makeLookAtPicture.mockReturnValueOnce(new Promise((res) => { late = res }))
    const ac = new AbortController()
    const p = G.guardrailPictureFor({ ...base, signal: ac.signal })
    await vi.advanceTimersByTimeAsync(10)
    ac.abort()
    expect(await p).toEqual({ reason: G.REASONS.FAILED })
    expect(vi.getTimerCount()).toBe(0)
    late(OK)
    await Promise.resolve()
    expect(budget.getTurnBudgetUse().guardrailPictures).toBe(0)
  })

  it('abort refunds with the failed reason', async () => {
    const ac = new AbortController(); ac.abort()
    expect(await G.guardrailPictureFor({ ...base, signal: ac.signal })).toEqual({ reason: G.REASONS.FAILED })
    expect(budget.getTurnBudgetUse().guardrailPictures).toBe(0)
  })
})

describe('withPictureLine and toModelOutput', () => {
  it('adds the line only with a reason', () => {
    expect(G.withPictureLine('T', { reason: 'r' })).toBe('T\nNo picture: r.')
    expect(G.withPictureLine('T', { picture: {} })).toBe('T')
    expect(G.withPictureLine('T', {})).toBe('T')
  })

  it('image part only when cached; JSON when the model reads no images', async () => {
    const output = { success: true, message: 'm', payload: { suggestions: 'S' } }
    await G.guardrailPictureFor(base)
    const out = G.guardrailToModelOutput({ toolCallId: 't1', output })
    expect(out.type).toBe('content')
    expect(out.value[0].text).toContain(JSON.stringify(output))
    expect(out.value[0].text).toContain('PIC TEXT')
    expect(out.value[1]).toEqual({ type: 'image-data', data: 'B64', mediaType: 'image/png' })
    expect(G.guardrailToModelOutput({ toolCallId: 'other', output })).toEqual({ type: 'json', value: output })
    reads = false
    expect(G.guardrailToModelOutput({ toolCallId: 't1', output })).toEqual({ type: 'json', value: output })
  })
})
