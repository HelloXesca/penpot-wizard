import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../testing/fakePenpot10'
import { runGated } from '../gate'
import { resetTurnState, beginTurn, getTurnState } from '../turnState'
import { versionHandlers } from '../versions'
import { API10_QUERY_TYPES as Q } from '../queryTypes'
import { PluginMessageType } from '@/types/types'
import { toolsVersions } from '@/assets/tools/toolsVersions'

let fake
const call = (type, payload) => runGated(type, payload, versionHandlers[type].run, versionHandlers[type].gate)
beforeEach(() => {
  fake = createFakePenpot10({ validationErrors: [{ code: 'bad-parent', hint: 'x', shapeId: 's1', pageId: 'p1' }] })
  globalThis.penpot = fake.penpot
  resetTurnState()
})
afterEach(() => { delete globalThis.penpot })

describe('versions (FR-9)', () => {
  it('save-version returns label and createdAt', async () => {
    const r = await call(Q.SAVE_VERSION, { label: 'Before redesign' })
    expect(r.success).toBe(true)
    expect(r.payload.label).toBe('Before redesign')
    expect(r.payload.createdAt).toMatch(/^2026-/)
  })

  it('save-version refuses the reserved checkpoint prefix, so pruning cannot be gamed', async () => {
    for (const label of ['AI Wizard checkpoint: backup', '  ai wizard CHECKPOINT: x']) {
      const r = await call(Q.SAVE_VERSION, { label })
      expect(r.success).toBe(false)
      expect(r.message).toMatch(/reserved/)
    }
    const r = await call(Q.LIST_VERSIONS, { includeAutosaves: true })
    expect(r.payload.versions).toEqual([])
  })

  it('list-versions sorts newest first, hides autosaves by default, shows them as Autosave', async () => {
    fake.addVersion('A')
    fake.addVersion('internal/snapshot/1', { autosave: true })
    fake.addVersion('B', { by: fake.otherUser })
    fake.addVersion('C')
    const r = await call(Q.LIST_VERSIONS, {})
    expect(r.payload.versions.map((v) => v.label)).toEqual(['C', 'B', 'A'])
    const all = await call(Q.LIST_VERSIONS, { includeAutosaves: true, limit: 2 })
    expect(all.payload.versions.map((v) => v.label)).toEqual(['C', 'B'])
    expect(all.payload).toMatchObject({ truncated: true, total: 4 })
    const auto = await call(Q.LIST_VERSIONS, { includeAutosaves: true })
    expect(auto.payload.versions.find((v) => v.isAutosave).label).toBe('Autosave')
    const mine = await call(Q.LIST_VERSIONS, { mine: true })
    expect(mine.payload.versions.map((v) => v.label)).toEqual(['C', 'A'])
  })

  it('restore-version takes the checkpoint, marks the page context changed and tells the panel', async () => {
    const v = fake.addVersion('Release 1')
    beginTurn({ label: 'go back to release 1' })
    const r = await call(Q.RESTORE_VERSION, { createdAt: v.createdAt.toISOString(), label: 'Release 1' })
    expect(r.success).toBe(true)
    expect(fake.calls).toContain('version.restore')
    expect(fake.versionsRaw.map((x) => x.label)).toContain('AI Wizard checkpoint: go back to release 1')
    expect(getTurnState().observedPageId).toBe(null)
    expect(fake.messages).toContainEqual({ type: PluginMessageType.FILE_CHANGE, payload: { event: 'restore' } })
  })

  it('restore-version refuses an unknown or mismatched version', async () => {
    const v = fake.addVersion('Release 1')
    expect((await call(Q.RESTORE_VERSION, { createdAt: '2020-01-01T00:00:00.000Z', label: 'x' })).message).toMatch(/No version saved at/)
    expect((await call(Q.RESTORE_VERSION, { createdAt: v.createdAt.toISOString(), label: 'Other' })).message).toMatch(/labelled "Release 1"/)
    expect(fake.calls).not.toContain('version.restore')
  })

  it('pin-version works only on autosaves', async () => {
    const kept = fake.addVersion('Kept')
    const auto = fake.addVersion('internal/snapshot/7', { autosave: true })
    expect((await call(Q.PIN_VERSION, { createdAt: kept.createdAt.toISOString(), label: 'Kept' })).message).toMatch(/Only autosaves can be pinned/)
    const r = await call(Q.PIN_VERSION, { createdAt: auto.createdAt.toISOString(), label: 'Autosave' })
    expect(r.success).toBe(true)
    expect(auto.isAutosave).toBe(false)
  })

  it('validate-file returns the errors', async () => {
    const r = await call(Q.VALIDATE_FILE, {})
    expect(r.payload.errors).toEqual([{ code: 'bad-parent', hint: 'x', shapeId: 's1', pageId: 'p1' }])
  })

  it('tool descriptions are short; versions are long-running calls', () => {
    for (const t of toolsVersions) expect(t.description.length, t.id).toBeLessThan(600)
  })
})
