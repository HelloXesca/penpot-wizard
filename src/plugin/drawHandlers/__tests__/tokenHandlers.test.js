import { describe, it, expect, vi, afterEach } from 'vitest'
import { handleCreateTokensSet, addSetCompat, addTokenCompat } from '../tokenHandlers.js'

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
