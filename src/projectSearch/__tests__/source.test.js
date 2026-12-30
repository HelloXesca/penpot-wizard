// SRS-23 FR-1.10: the panel asks the plugin for the project content.
import { describe, it, expect, vi } from 'vitest'
import { createLiveProvider } from '../source.js'

const reply = (parts = {}) => ({
  success: true,
  payload: {
    file: { id: 'f', name: 'Checkout', revn: 7 },
    parts: { components: { items: [{ id: 'c' }] }, colors: { items: [] }, typographies: { items: [] }, tokens: { items: [] }, ...parts },
    truncated: ['components'],
    ms: 3,
  },
})

describe('SRS-23 FR-1.10: the live provider', () => {
  it('SRS-23 FR-1.10: maps the reply to the file as one source; libraries are not read', async () => {
    const send = vi.fn(async () => reply({ colors: { error: 'no list' } }))
    const out = await createLiveProvider({ send }).load()
    expect(send).toHaveBeenCalledWith('READ_PROJECT_ASSETS', { fromPanel: true }, { timeoutMs: 10000 })
    expect(out.notRead).toEqual(['/libraries'])
    expect(out.sources).toEqual([
      {
        key: 'project', kind: 'file', id: 'f', name: 'Checkout', revn: 7,
        assets: { components: [{ id: 'c' }], colors: [], typographies: [], tokens: [] },
        unread: ['colors'], truncated: ['components'],
      },
    ])
  })

  it('SRS-23 FR-1.10: calls in flight share one read, a later call reads again', async () => {
    const send = vi.fn(async () => reply())
    const provider = createLiveProvider({ send })
    const [a, b] = await Promise.all([provider.load(), provider.load()])
    expect(a).toBe(b)
    expect(send).toHaveBeenCalledTimes(1)
    await provider.load()
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('SRS-23 FR-1.10: a late, failed or missing answer throws, and the next call tries again', async () => {
    await expect(createLiveProvider({ send: () => new Promise(() => {}), timeoutMs: 10 }).load()).rejects.toThrow('did not answer within 10 ms')
    await expect(createLiveProvider({ send: async () => ({ success: false, message: 'no' }) }).load()).rejects.toThrow('no')
    await expect(createLiveProvider({ send: async () => ({ success: true, payload: { pluginUnavailable: true } }) }).load()).rejects.toThrow('not available')
    let n = 0
    const provider = createLiveProvider({ send: async () => (n++ ? reply() : { success: false, message: 'first' }) })
    await expect(provider.load()).rejects.toThrow('first')
    expect((await provider.load()).sources).toHaveLength(1)
  })
})
