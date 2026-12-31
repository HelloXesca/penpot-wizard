import { describe, it, expect, vi, beforeEach } from 'vitest'

const state = vi.hoisted(() => ({ log: [] }))
vi.mock('@/assets/tools/ragTools', () => ({
  ragTools: [{
    id: 'penpot-user-guide-rag',
    function: async ({ query }) => {
      state.log.push('start')
      await new Promise((r) => setTimeout(r, 5))
      state.log.push('end')
      return { success: true, payload: { results: [{ text: 'secret result text' }], query } }
    },
  }],
}))
// as on the build before the phase: none of the new exports
vi.mock('@/utils/ragUtils', () => ({ searchModelStats: undefined, warmUpSearchModel: undefined }))

import { ragTrial } from '../ragTrial.js'

const call = (args) => ragTrial({ step: 'search', tool: 'penpot-user-guide-rag', query: 'private words', ...args })

describe('panel-rag (SRS-34 AC-13 measuring)', () => {
  beforeEach(() => { state.log = [] })

  it('refuses an unknown tool, step or query', async () => {
    expect(await call({ tool: 'other' })).toEqual({ ok: false, error: 'unknown tool' })
    expect(await call({ query: 'x'.repeat(201) })).toEqual({ ok: false, error: 'bad query' })
    expect(await ragTrial({ step: 'toString' })).toEqual({ ok: false, error: 'unknown step' })
    expect(state.log).toEqual([])
  })

  it('replies with counts and times only', async () => {
    const reply = await call({ times: 2 })
    expect(reply).toMatchObject({ ok: true, success: true, results: 1, model: null })
    expect(reply.ms).toHaveLength(2)
    expect(state.log).toEqual(['start', 'end', 'start', 'end'])
    const text = JSON.stringify(reply)
    expect(text).not.toContain('private words')
    expect(text).not.toContain('secret result text')
  })

  it('starts the calls of `together` before any ends', async () => {
    await call({ times: 3, together: true })
    expect(state.log).toEqual(['start', 'start', 'start', 'end', 'end', 'end'])
  })

  it('says when there is no background load or no Cache API', async () => {
    expect(await ragTrial({ step: 'warm' })).toEqual({ ok: false, error: 'not built' })
    expect(await ragTrial({ step: 'stats' })).toEqual({ ok: true, cacheApi: false })
  })
})
