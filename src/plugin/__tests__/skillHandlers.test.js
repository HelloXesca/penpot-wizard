// SRS-8 AC-8: plugin handlers for file skills (FR-5.1, FR-5.6), with a fake `currentFile`.
import { describe, it, expect, afterEach } from 'vitest'
import { handleGetFileSkills, handleWriteFileSkill, handleDeleteFileSkill, SKILLS_NAMESPACE, READ_MAX_ENTRIES, READ_MAX_VALUE_CHARS } from '../skillHandlers.js'
import { dispatchClientQuery } from '../dispatch.js'
import { ClientQueryType } from '../../types/types.js'
import { createFakePenpotFile } from '../../skills/testing/fakePenpotFile.js'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10.js'
import { createGuardedPenpot, createLedger } from '../script/guardedPenpot.js'
import { createGuard } from '../script/guard.js'

afterEach(() => { delete globalThis.penpot })

describe('GET_FILE_SKILLS', () => {
  it('lists only non-empty skill.* keys of the namespace, with the file and user', () => {
    const f = createFakePenpotFile({ id: 'F1', name: 'Brand', userName: 'Ana' })
    f.put('skill.f-a', '{"a":1}')
    f.put('skill.f-b', '') // deleted: '' counts as missing
    f.put('other', 'x')
    f.put('skill.f-c', 'y', 'another-plugin')
    const r = handleGetFileSkills({}, f.penpot)
    expect(r.success).toBe(true)
    expect(r.payload).toEqual({ fileId: 'F1', fileName: 'Brand', userName: 'Ana', entries: [{ key: 'skill.f-a', value: '{"a":1}' }], skipped: 0 })
  })

  it('stops at the read bounds, whatever another client wrote (PYA VULN-015)', () => {
    const f = createFakePenpotFile()
    f.put('skill.big', 'x'.repeat(READ_MAX_VALUE_CHARS + 1))
    for (let i = 0; i < READ_MAX_ENTRIES + 5; i++) f.put(`skill.s${i}`, 'v')
    const r = handleGetFileSkills({}, f.penpot)
    expect(r.payload.entries).toHaveLength(READ_MAX_ENTRIES)
    expect(r.payload.entries.some((e) => e.key === 'skill.big')).toBe(false)
    expect(r.payload.skipped).toBe(6)
  })

  it('answers with no file when none is open', () => {
    expect(handleGetFileSkills({}, { currentFile: null }).payload).toEqual({ fileId: null, entries: [] })
  })

  it('is reached through dispatchClientQuery with the global penpot', async () => {
    const f = createFakePenpotFile()
    f.put('skill.f-a', 'v')
    globalThis.penpot = f.penpot
    const r = await dispatchClientQuery(ClientQueryType.GET_FILE_SKILLS, {})
    expect(r.payload.entries).toHaveLength(1)
  })
})

describe('SAVE_FILE_SKILL and DELETE_FILE_SKILL', () => {
  const save = (f, extra) => handleWriteFileSkill({ fileId: 'file-1', key: 'skill.f-a', value: 'v1', expected: '', ...extra }, f.penpot)

  it('writes a new skill and reads it back', () => {
    const f = createFakePenpotFile()
    const r = save(f)
    expect(r.success).toBe(true)
    expect(f.get('skill.f-a')).toBe('v1')
    expect(f.state.writes).toBe(1)
  })

  it('refuses when the stored value is not the one the panel read (FR-5.2)', () => {
    const f = createFakePenpotFile()
    f.put('skill.f-a', 'collaborator')
    const r = save(f, { expected: '' })
    expect(r).toMatchObject({ success: false, payload: { conflict: true } })
    expect(f.get('skill.f-a')).toBe('collaborator')
    expect(f.state.writes).toBe(0)
  })

  it('reports a write that does not read back, as when the user cannot edit (FR-5.6)', () => {
    const f = createFakePenpotFile()
    f.state.canEdit = false
    const r = save(f)
    expect(r).toMatchObject({ success: false, payload: { readBack: true } })
    expect(r.payload.error).toMatch(/permission/)
  })

  it('passes a thrown error back', () => {
    const f = createFakePenpotFile()
    f.file.setSharedPluginData = () => { throw new Error('Plugin doesn\'t have \'content:write\' permission') }
    expect(save(f).payload.error).toMatch(/content:write/)
  })

  it('refuses another open file, bad keys and non-text values', () => {
    const f = createFakePenpotFile()
    expect(save(f, { fileId: 'other' }).payload.fileChanged).toBe(true)
    expect(save(f, { key: 'zIndex' }).success).toBe(false)
    expect(save(f, { key: 'skill.f-a/../x' }).success).toBe(false)
    expect(save(f, { value: 42 }).success).toBe(false)
    expect(f.state.writes).toBe(0)
  })

  it('deletes by writing "" only when the value is the one read, so it no longer lists', () => {
    const f = createFakePenpotFile()
    f.put('skill.f-a', 'v1')
    expect(handleDeleteFileSkill({ fileId: 'file-1', key: 'skill.f-a', expected: 'v0' }, f.penpot).payload.conflict).toBe(true)
    expect(handleDeleteFileSkill({ fileId: 'file-1', key: 'skill.f-a', expected: 'v1' }, f.penpot).success).toBe(true)
    expect(f.get('skill.f-a')).toBe('')
    expect(f.file.getSharedPluginDataKeys(SKILLS_NAMESPACE)).toEqual(['skill.f-a'])
    expect(handleGetFileSkills({}, f.penpot).payload.entries).toEqual([])
  })
})

describe('SAVE_DS_HOME (SRS-25 FR-1.5)', () => {
  const value = '{"v":1,"home":"default"}'
  const send = async (extra = {}, options) => {
    const f = createFakePenpot10(options)
    globalThis.penpot = f.penpot
    const payload = { fileId: f.penpot.currentFile.id, value, expected: '', fromPanel: true, ...extra }
    return { f, r: await dispatchClientQuery(ClientQueryType.SAVE_DS_HOME, payload) }
  }
  const stored = (f) => f.penpot.currentFile.getSharedPluginData(SKILLS_NAMESPACE, 'ds.home') ?? ''

  it('AC-4: the choice is written and read back, as one undo step', async () => {
    const { f, r } = await send()
    expect(r.success).toBe(true)
    expect(stored(f)).toBe(value)
    expect(f.history).toMatchObject({ begun: 1, finished: 1 })
  })

  it('AC-4: a file that does not keep the write answers so', async () => {
    const { f, r } = await send({}, { readOnly: true })
    expect(r).toMatchObject({ success: false, payload: { readBack: true } })
    expect(stored(f)).toBe('')
  })

  it('AC-4: a changed value since the read is a conflict', async () => {
    const { f, r } = await send({ expected: '{"v":1,"home":{}}' })
    expect(r).toMatchObject({ success: false, payload: { conflict: true } })
    expect(stored(f)).toBe('')
  })

  it('AC-4: another file, a long value and a value of another shape are refused', async () => {
    for (const extra of [{ fileId: 'other' }, { value: `{"v":1,${'x'.repeat(300)}` }, { value: '{}' }, { value: 3 }]) {
      const { f, r } = await send(extra)
      expect(r.success).toBe(false)
      expect(f.calls).toEqual([])
    }
  })

  it('AC-4: the list of file skills does not show the key', async () => {
    await send()
    expect((await dispatchClientQuery(ClientQueryType.GET_FILE_SKILLS, {})).payload.entries).toEqual([])
  })

  it('AC-4 (SRS-8 FR-8.7): a script cannot write ds.home', () => {
    const f = createFakePenpot10()
    const guarded = createGuardedPenpot(f.penpot, { guard: createGuard({ limits: {} }), ledger: createLedger() })
    expect(() => guarded.currentFile.setSharedPluginData(SKILLS_NAMESPACE, 'ds.home', value))
      .toThrow(expect.objectContaining({ name: 'PermissionError' }))
    expect(f.calls).toEqual([])
  })

  it('AC-11 (SRS-25 FR-5.16): a script cannot write ds.move', () => {
    const f = createFakePenpot10()
    const guarded = createGuardedPenpot(f.penpot, { guard: createGuard({ limits: {} }), ledger: createLedger() })
    expect(() => guarded.currentFile.setSharedPluginData(SKILLS_NAMESPACE, 'ds.move', ''))
      .toThrow(expect.objectContaining({ name: 'PermissionError' }))
    expect(f.calls).toEqual([])
  })
})
