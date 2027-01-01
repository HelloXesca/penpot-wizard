import { describe, it, expect, vi } from 'vitest'
import { z } from 'zod'
import { createApiFacade, ApiError } from '../apiFacade'

function stubs() {
  const added = []
  const ops = []
  const ledger = { add: (id) => added.push(id), ids: () => added, countOp: (ok) => ops.push(ok) }
  const guard = { checkNow: vi.fn() }
  return { ledger, guard, added, ops }
}

const mkTools = (flagsSeen) => [
  {
    id: 'create-rectangle',
    inputSchema: z.object({ width: z.number(), nested: z.object({ n: z.number() }).optional() }),
    createsShapes: ['shape'],
    function: async ({ width }) => {
      flagsSeen?.push('during')
      return { success: true, message: 'ok', payload: { shape: { id: 's1', width }, when: undefined } }
    },
  },
  { id: 'fail-tool', inputSchema: z.object({}), function: async () => ({ success: false, message: 'nope', payload: { error: 'x' } }) },
  { id: 'throw-tool', inputSchema: z.object({}), function: async () => { throw new Error('boom') } },
  { id: 'live-tool', inputSchema: z.object({}), function: async () => ({ success: true, message: '', payload: { a: 1, d: new Date(0), f() {} } }) },
]

describe('createApiFacade', () => {
  it('exposes camelCase names and returns payload', async () => {
    const s = stubs()
    const api = createApiFacade({ tools: mkTools(), ...s })
    expect(Object.keys(api)).toEqual(['createRectangle', 'failTool', 'throwTool', 'liveTool'])
    const r = await api.createRectangle({ width: 5 })
    expect(r).toEqual({ shape: { id: 's1', width: 5 } })
  })

  it('throws ApiError with issue paths on validation failure and does not call the tool', async () => {
    const s = stubs()
    const tools = mkTools()
    const spy = vi.spyOn(tools[0], 'function')
    const api = createApiFacade({ tools, ...s })
    const err = await api.createRectangle({ width: 'x', nested: { n: 'y' } }).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.issues.map((i) => i.path).sort()).toEqual(['nested.n', 'width'])
    expect(err.issues[0]).toHaveProperty('message')
    expect(err.message).toContain('createRectangle')
    expect(spy).not.toHaveBeenCalled()
    expect(s.ops).toEqual([false])
  })

  it('treats undefined args as {}', async () => {
    const s = stubs()
    const api = createApiFacade({ tools: mkTools(), ...s })
    await expect(api.failTool()).rejects.toBeInstanceOf(ApiError)
  })

  it('throws on success:false with the tool message', async () => {
    const s = stubs()
    const api = createApiFacade({ tools: mkTools(), ...s })
    const err = await api.failTool({}).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.message).toContain('nope')
    expect(err.payload).toEqual({ error: 'x' })
    expect(s.ops).toEqual([false])
  })

  it('wraps thrown tool errors', async () => {
    const s = stubs()
    const api = createApiFacade({ tools: mkTools(), ...s })
    const err = await api.throwTool({}).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.message).toContain('boom')
  })

  it('returns a JSON clone', async () => {
    const s = stubs()
    const api = createApiFacade({ tools: mkTools(), ...s })
    const r = await api.liveTool({})
    expect(r).toEqual({ a: 1, d: new Date(0).toISOString() })
    expect(Object.getPrototypeOf(r)).toBe(Object.prototype)
  })

  it('counts ops, calls guard.checkNow and records created ids', async () => {
    const s = stubs()
    const api = createApiFacade({ tools: mkTools(), ...s })
    await api.createRectangle({ width: 1 })
    await api.failTool({}).catch(() => {})
    expect(s.ops).toEqual([true, false])
    expect(s.guard.checkNow.mock.calls.length).toBeGreaterThanOrEqual(3)
    expect(s.added).toEqual(['s1'])
  })

  it('does not run when the guard trips', async () => {
    const s = stubs()
    s.guard.checkNow.mockImplementation(() => { throw new Error('Aborted') })
    const tools = mkTools()
    const spy = vi.spyOn(tools[0], 'function')
    const api = createApiFacade({ tools, ...s })
    await expect(api.createRectangle({ width: 1 })).rejects.toThrow('Aborted')
    expect(spy).not.toHaveBeenCalled()
  })

  it('forces naturalChildOrdering=false during the call and restores it, also on throw', async () => {
    const s = stubs()
    const flags = { naturalChildOrdering: true }
    const seen = []
    const tools = mkTools()
    tools[0].function = async () => { seen.push(flags.naturalChildOrdering); return { success: true, message: '', payload: {} } }
    tools[2].function = async () => { seen.push(flags.naturalChildOrdering); throw new Error('x') }
    const api = createApiFacade({ tools, ...s, penpot: { flags } })
    await api.createRectangle({ width: 1 })
    expect(seen).toEqual([false])
    expect(flags.naturalChildOrdering).toBe(true)
    await api.throwTool({}).catch(() => {})
    expect(seen).toEqual([false, false])
    expect(flags.naturalChildOrdering).toBe(true)
    await api.createRectangle({ width: 'bad' }).catch(() => {})
    expect(flags.naturalChildOrdering).toBe(true)
  })

  // SRS-37 U-8: the first call to end must not give the order back while another still runs
  it('keeps the flag false while a second call is open, and restores it after both', async () => {
    const s = stubs()
    const flags = { naturalChildOrdering: true }
    const seen = []
    let endSlow
    const slowMayEnd = new Promise((resolve) => { endSlow = resolve })
    const tools = mkTools()
    tools[0].function = async () => ({ success: true, message: '', payload: {} })
    tools[3].function = async () => { await slowMayEnd; seen.push(flags.naturalChildOrdering); return { success: true, message: '', payload: {} } }
    const api = createApiFacade({ tools, ...s, penpot: { flags } })
    const fast = api.createRectangle({ width: 1 })
    const slow = api.liveTool({})
    await fast
    endSlow()
    await slow
    expect(seen).toEqual([false])
    expect(flags.naturalChildOrdering).toBe(true)
  })

  it('leaves flags alone when penpot.flags lacks the flag', async () => {
    const s = stubs()
    const flags = {}
    const api = createApiFacade({ tools: mkTools(), ...s, penpot: { flags } })
    await api.createRectangle({ width: 1 })
    expect('naturalChildOrdering' in flags).toBe(false)
  })
})
