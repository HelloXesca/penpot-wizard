// SRS-23 FR-1.10: the panel asks the plugin for the project content.
import { describe, it, expect, vi } from 'vitest'
import { createLiveProvider, createLiveReader } from '../source.js'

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

describe('SRS-23 step 3: the live reader', () => {
  const fileReply = { success: true, payload: { file: { id: 'f', name: 'F', revn: 7 }, parts: {} } }

  it('SRS-23 FR-2.9, FR-2.10 reads the file, its number and the library lists', async () => {
    const send = vi.fn(async (type, payload) => {
      if (type === 'GET_AVAILABLE_LIBRARIES') return { success: true, payload: { libraries: [{ id: 'a', name: 'A', connected: true, colors: 3 }, { id: 'b', name: 'B', connected: false }] } }
      return payload.only ? { success: true, payload: { file: { revn: 7 } } } : fileReply
    })
    const reader = createLiveReader({ send })
    expect(reader.refs().map((r) => r.key)).toEqual(['project', 'project#screens', 'project#comments'])
    expect(await reader.read(reader.refs()[0])).toMatchObject({ key: 'project', revn: 7 })
    expect(await reader.revn()).toEqual({ revn: 7, id: undefined })
    expect(await reader.lists()).toEqual({ connected: [{ id: 'a', name: 'A' }], notConnected: [{ id: 'b', name: 'B' }] })
    expect(send.mock.calls.every(([, payload]) => payload.fromPanel === true)).toBe(true)
  })

  it('SRS-23 FR-2.10 a reply that fails gives no number and no lists', async () => {
    for (const reply of [{ success: false, message: 'no' }, { success: true, payload: { pluginUnavailable: true } }]) {
      const reader = createLiveReader({ send: async () => reply })
      expect(await reader.revn()).toBeNull()
      await expect(reader.lists()).rejects.toThrow()
      await expect(reader.read(reader.refs()[0])).rejects.toThrow()
    }
  })

  it('SRS-23 FR-2.4 the check passes on which file it answered about', async () => {
    const send = async () => ({ success: true, payload: { file: { id: 'f2', name: 'F', revn: 1 }, connected: [], libraries: {} } })
    expect(await createLiveReader({ send }).check({})).toEqual({ file: { id: 'f2' }, connected: [], libraries: {} })
  })
})
