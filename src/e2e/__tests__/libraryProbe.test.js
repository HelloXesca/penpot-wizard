import { describe, it, expect } from 'vitest'
import { summarizeLibraries } from '../../plugin/e2eLibraryProbe.js'
import { s1LibraryCheck } from '../libraryProbe.js'
import { ClientQueryType } from '@/types/types'

const fakeLib = (name, data) => ({
  name,
  getSharedPluginDataKeys: (ns) => (ns === 'penpot-ai-wizard' ? Object.keys(data) : []),
  getSharedPluginData: (ns, key) => (ns === 'penpot-ai-wizard' ? data[key] : undefined),
})

describe('summarizeLibraries (S-1 research probe, plugin side)', () => {
  it('lists skill keys and their lengths per library, ignoring other keys, never the text', () => {
    const rows = summarizeLibraries([
      fakeLib('E2E-S1-Library', { 'skill.e2e-s1': 'abcd', other: 'x' }),
      fakeLib('Empty', {}),
    ])
    expect(rows).toEqual([
      { name: 'E2E-S1-Library', keys: 2, skills: [{ key: 'skill.e2e-s1', chars: 4 }] },
      { name: 'Empty', keys: 0, skills: [] },
    ])
    expect(JSON.stringify(rows)).not.toContain('abcd')
  })

  it('does not count a deleted skill (empty value) as present', () => {
    const rows = summarizeLibraries([fakeLib('L', { 'skill.gone': '', 'skill.live': 'x' })])
    expect(rows[0].skills).toEqual([{ key: 'skill.live', chars: 1 }])
    expect(rows[0].keys).toBe(2)
  })
})

describe('s1LibraryCheck (sends the probe query through ctx.send)', () => {
  const ctx = (reply, calls = []) => ({
    ClientQueryType,
    send: async (type, payload) => { calls.push({ type, payload }); return reply },
  })

  it('asks the plugin for the probe query', async () => {
    const calls = []
    await s1LibraryCheck(ctx({ success: true, payload: { libraries: [] } }, calls))
    expect(calls).toEqual([{ type: ClientQueryType.E2E_PROBE_LIBRARY_SKILLS, payload: {} }])
  })

  it('is MANUAL when no library is connected', async () => {
    const r = await s1LibraryCheck(ctx({ success: true, payload: { libraries: [] } }))
    expect(r.manual).toBe(true)
  })

  it('passes when the connected library data can be read', async () => {
    const r = await s1LibraryCheck(ctx({ success: true, payload: { libraries: [{ name: 'E2E-S1-Library', keys: 1, skills: [{ key: 'skill.e2e-s1', chars: 5 }] }] } }))
    expect(r.ok).toBe(true)
    expect(r.detail).toContain('[skill.e2e-s1 5 chars]')
  })

  it('fails when the plugin reports an error', async () => {
    const r = await s1LibraryCheck(ctx({ success: false, message: 'library read threw: denied' }))
    expect(r.ok).toBe(false)
    expect(r.detail).toContain('denied')
  })
})
