import { describe, it, expect, vi, afterEach } from 'vitest'
import { handleCreateTokensSet, addSetCompat, addTokenCompat, handleApplyTokens, applyTokensToShape } from '../tokenHandlers.js'

afterEach(() => { delete globalThis.penpot })

const fakeCatalog17 = () => {
  const added = []
  const set = { id: 's1', active: true, addToken: vi.fn((arg) => { if (typeof arg !== 'object') throw new TypeError('object expected'); added.push(arg); return arg }) }
  const catalog = { addSet: vi.fn((arg) => { if (typeof arg !== 'object') throw new TypeError('object expected'); catalog.last = arg; return set }) }
  return { catalog, set, added }
}

describe('token handlers use the plugin API 1.7 object signatures', () => {
  it('addSet({ name, active }) and addToken({ type, name, value }) with string values', () => {
    const { catalog, set, added } = fakeCatalog17()
    globalThis.penpot = { library: { local: { tokens: catalog } } }
    const r = handleCreateTokensSet({ name: 'Tasko', tokens: [{ type: 'color', name: 'brand.primary', value: '#4F46E5' }, { type: 'spacing', name: 'space.md', value: 16 }] })
    expect(r.success).toBe(true)
    expect(catalog.last).toEqual({ name: 'Tasko', active: true })
    expect(added).toEqual([
      { type: 'color', name: 'brand.primary', value: '#4F46E5' },
      { type: 'spacing', name: 'space.md', value: '16' },
    ])
    expect(r.payload.tokensCreated).toBe(2)
    expect(set.addToken).toHaveBeenCalledTimes(2)
  })
  it('honours activate: false', () => {
    const { catalog } = fakeCatalog17()
    globalThis.penpot = { library: { local: { tokens: catalog } } }
    handleCreateTokensSet({ name: 'Draft', activate: false, tokens: [] })
    expect(catalog.last.active).toBe(false)
  })
  it('falls back to positional arguments only on a TypeError (older API)', () => {
    const set = { active: false, toggleActive: vi.fn(function () { this.active = true }), addToken: vi.fn((a) => { if (typeof a === 'object') throw new TypeError('x'); }) }
    const catalog = { addSet: vi.fn((a) => { if (typeof a === 'object') throw new TypeError('x'); return set }) }
    addSetCompat(catalog, 'old', true)
    expect(set.toggleActive).toHaveBeenCalled()
    addTokenCompat(set, 'color', 'a', '#fff')
    expect(set.addToken).toHaveBeenLastCalledWith('color', 'a', '#fff')
  })
  it('does not mask a real validation error from Penpot', () => {
    const catalog = { addSet: () => { throw new Error('Value not valid') } }
    expect(() => addSetCompat(catalog, 'x')).toThrow('Value not valid')
  })
})

import { toTokenValue, handleGetTokensSets, handleModifyTokensSet, handleRemoveTokensSet, handleActivateTokensSet } from '../tokenHandlers.js'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { tokenSchema, API_TOKEN_TYPES } from '@/types/tokensTypes'

describe('SRS-10 FR-5.1: the 17 API token types and their values', () => {
  it('has exactly the API types: string and boolean gone, borderRadius, shadow, typography added', () => {
    expect(API_TOKEN_TYPES).toHaveLength(17)
    expect(API_TOKEN_TYPES).not.toContain('string')
    expect(API_TOKEN_TYPES).not.toContain('boolean')
    for (const t of ['borderRadius', 'shadow', 'typography']) expect(API_TOKEN_TYPES).toContain(t)
    expect(tokenSchema.safeParse({ type: 'string', name: 'a', value: 'x' }).success).toBe(false)
    expect(tokenSchema.safeParse({ type: 'color', name: 'a', value: true }).success).toBe(false)
  })
  it('serialises shadow and typography objects as Penpot expects; keeps references', () => {
    expect(toTokenValue('shadow', { color: '#000', offsetX: 0, offsetY: 2, blur: 4 })).toEqual([
      { color: '#000', offsetX: '0', offsetY: '2', blur: '4', spread: '0', inset: 'false' },
    ])
    expect(toTokenValue('typography', { fontFamilies: ['Inter'], fontSizes: 16, fontWeight: 600, lineHeight: 1.5 })).toEqual({
      fontFamilies: ['Inter'], fontSizes: '16', fontWeight: '600', lineHeight: '1.5',
    })
    expect(toTokenValue('color', '{brand.primary}')).toBe('{brand.primary}')
    expect(toTokenValue('spacing', 8)).toBe('8')
    expect(tokenSchema.safeParse({ type: 'shadow', name: 'e.sm', value: { color: '#000', offsetX: 0, offsetY: 1, blur: 2 } }).success).toBe(true)
  })
  it('creates shadow and borderRadius tokens with a description in the fake', () => {
    const fake = createFakePenpot10()
    globalThis.penpot = fake.penpot
    const r = handleCreateTokensSet({ name: 'core', tokens: [
      { type: 'borderRadius', name: 'radius.md', value: 8, description: 'Cards' },
      { type: 'shadow', name: 'elevation.sm', value: { color: '#000', offsetX: 0, offsetY: 1, blur: 2 } },
    ] })
    expect(r.success).toBe(true)
    expect(r.payload.tokensCreated).toBe(2)
    expect(fake.tokenSetsRaw[0].tokens[0].description).toBe('Cards')
    expect(Array.isArray(fake.tokenSetsRaw[0].tokens[1].value)).toBe(true)
  })
})

describe('SRS-10 FR-5.2, FR-5.3, FR-5.6', () => {
  it('get-tokens-sets returns themes, isEditable and descriptions', () => {
    const fake = createFakePenpot10()
    globalThis.penpot = fake.penpot
    const cat = fake.penpot.library.local.tokens
    const s = cat.addSet({ name: 'light', active: true })
    s.addToken({ type: 'color', name: 'bg', value: '#FFF' }).description = 'Page'
    const th = cat.addTheme({ group: 'mode', name: 'Light' })
    th.addSet(s)
    const r = handleGetTokensSets()
    expect(r.payload.isEditable).toBe(true)
    expect(r.payload.themes).toEqual([{ id: th.id, group: 'mode', name: 'Light', active: false, setIds: [s.id] }])
    expect(r.payload.sets[0].tokens[0]).toMatchObject({ name: 'bg', description: 'Page' })
  })
  it('modify-tokens-set changes a description without recreating, and keeps it on a value change', () => {
    const fake = createFakePenpot10()
    globalThis.penpot = fake.penpot
    const s = fake.penpot.library.local.tokens.addSet({ name: 'x' })
    s.addToken({ type: 'color', name: 'bg', value: '#FFF' })
    handleModifyTokensSet({ setId: s.id, tokensToModify: [{ name: 'bg', description: 'Background' }] })
    handleModifyTokensSet({ setId: s.id, tokensToModify: [{ name: 'bg', value: '#000' }] })
    expect(fake.tokenSetsRaw[0].tokens[0]).toMatchObject({ value: '#000', description: 'Background' })
  })
  it('token writes refuse when the tokens come from another library', () => {
    const fake = createFakePenpot10({ tokensEditable: false })
    globalThis.penpot = fake.penpot
    for (const r of [
      handleCreateTokensSet({ name: 'x', tokens: [] }),
      handleModifyTokensSet({ setId: 'x', tokensToModify: [] }),
      handleRemoveTokensSet({ setId: 'x' }),
      handleActivateTokensSet({ setId: 'x' }),
    ]) {
      expect(r.success).toBe(false)
      expect(r.message).toMatch(/Edit them there\.$/)
    }
    expect(handleGetTokensSets().payload.isEditable).toBe(false)
  })
})

// Penpot 2.20.2: applyToken removes a token that is already applied, and the change lands later.
function fakeApply({ layers = 1, names = ['brand.primary'], land = true } = {}) {
  const sent = []
  const history = { begun: 0, finished: 0 }
  const shapes = Array.from({ length: layers }, (_, i) => {
    const tokens = {}
    return {
      id: `s${i}`,
      tokens,
      applyToken: vi.fn((token, [attr]) => {
        const key = attr.replace(/-(\w)/g, (_, c) => c.toUpperCase())
        sent.push(key)
        if (!land) return
        setTimeout(() => {
          if (tokens[key] === token.name) delete tokens[key]
          else tokens[key] = token.name
        }, 5)
      }),
    }
  })
  globalThis.penpot = {
    library: { local: { tokens: { sets: [{ active: true, tokens: names.map((name) => ({ name })) }] } } },
    currentPage: { getShapeById: (id) => shapes.find((s) => s.id === id) ?? null },
    history: { undoBlockBegin: () => { history.begun += 1; return 1 }, undoBlockFinish: () => { history.finished += 1 } },
  }
  return { shapes, sent, history, ids: shapes.map((s) => s.id) }
}
const later = () => new Promise((resolve) => setTimeout(resolve, 20))
const fill = { tokenName: 'brand.primary', attr: 'fill' }

describe('SRS-10 FR-1.8: apply-tokens never removes a token by toggling it', () => {
  it('SRS-10 FR-1.8: apply-tokens leaves a token that is already applied and says so', async () => {
    const f = fakeApply()
    const stroke = { tokenName: 'brand.primary', attr: 'stroke-color' }
    await handleApplyTokens({ shapeIds: f.ids, assignments: [fill, stroke] })
    const r = await handleApplyTokens({ shapeIds: f.ids, assignments: [fill, stroke] })
    await later()
    expect(f.shapes[0].tokens).toEqual({ fill: 'brand.primary', strokeColor: 'brand.primary' })
    expect(r.success).toBe(true)
    expect(r.payload).toMatchObject({ applied: 2, alreadyApplied: 2 })
    expect(r.message).toMatch(/2 were already applied/)
  })
  it('SRS-10 FR-1.8: the same assignment or shape id twice in one call is applied once', async () => {
    const f = fakeApply()
    const r = await handleApplyTokens({ shapeIds: ['s0', 's0'], assignments: [fill, { ...fill }] })
    await later()
    expect(f.shapes[0].applyToken).toHaveBeenCalledTimes(1)
    expect(f.shapes[0].tokens.fill).toBe('brand.primary')
    expect(r.payload).toMatchObject({ applied: 1, total: 1, shapesFound: 1 })
  })
  it('SRS-10 FR-1.8: a different token on the same attribute replaces the old one', async () => {
    const f = fakeApply({ names: ['brand.primary', 'brand.accent'] })
    f.shapes[0].tokens.fill = 'brand.primary'
    const r = await handleApplyTokens({ shapeIds: f.ids, assignments: [{ tokenName: 'brand.accent', attr: 'fill' }, fill] })
    await later()
    expect(f.shapes[0].tokens.fill).toBe('brand.primary')
    expect(r.payload.unconfirmed).toBeUndefined()
  })
  it('SRS-10 FR-1.8: modify-shape tokens (applyTokensToShape) does not remove an applied token', async () => {
    const f = fakeApply()
    f.shapes[0].tokens.fill = 'brand.primary'
    const r = applyTokensToShape(f.shapes[0], [fill])
    await later()
    expect(f.shapes[0].tokens.fill).toBe('brand.primary')
    expect(r).toEqual({ applied: 1, errors: [] })
  })
})

describe('SRS-10 FR-1.3: apply-tokens keeps its undo block open until Penpot applied', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('SRS-10 FR-1.3: apply-tokens returns only after Penpot shows the tokens on all 100 layers', async () => {
    const f = fakeApply({ layers: 100 })
    const r = await handleApplyTokens({ shapeIds: f.ids, assignments: [fill] })
    expect(f.shapes.every((s) => s.tokens.fill === 'brand.primary')).toBe(true)
    expect(r.payload).toMatchObject({ confirmed: 100 })
    expect(r.payload.unconfirmed).toBeUndefined()
  })
  it('SRS-10 FR-1.3: the wait ends at its limit and the result lists what was not confirmed', async () => {
    const f = fakeApply({ layers: 30, land: false })
    const start = Date.now()
    const r = await handleApplyTokens({ shapeIds: f.ids, assignments: [fill] })
    expect(Date.now() - start).toBeGreaterThanOrEqual(1100)
    expect(r.success).toBe(true)
    expect(r.message).toMatch(/had not confirmed 30 of 30 after \d+ ms; check with get-current-page/)
    expect(r.payload.confirmed).toBe(0)
    expect(r.payload.unconfirmed).toHaveLength(20)
    expect(r.payload.unconfirmed[0]).toEqual({ shapeId: 's0', tokenName: 'brand.primary', attr: 'fill' })
  })
  it('SRS-10 FR-1.3: with no timer the handler returns at once', async () => {
    const f = fakeApply({ land: false })
    vi.stubGlobal('setTimeout', undefined)
    const r = await handleApplyTokens({ shapeIds: f.ids, assignments: [fill] })
    expect(r.success).toBe(true)
    expect(r.payload.unconfirmed).toHaveLength(1)
  })
})
