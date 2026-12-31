// SRS-26 FR-1.9: the detach record.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createFakePenpot10 } from '../testing/fakePenpot10'
import { dispatchClientQuery } from '../../dispatch'
import { resetTurnState } from '../turnState'
import { noteScriptWrite, resetTouched } from '../touched'
import { __resetDetached, detachedOn, noteDetach } from '../detached'
import { API10_QUERY_TYPES as Q } from '../queryTypes'
import { ClientQueryType as T } from '../../../types/types'

let fake
beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
  resetTouched()
  __resetDetached()
})
afterEach(() => { delete globalThis.penpot })

const instance = () => {
  const r = fake.penpot.createBoard()
  const c = fake.penpot.library.local.createComponent([r])
  c.name = 'Button'
  return c.instance()
}
const noted = () => detachedOn(fake.penpot.currentPage.id)

describe('SRS-26 AC-9 the detach record', () => {
  it('AC-9: a detach by the tool is noted once, with component and library', async () => {
    const i = instance()
    const out = await dispatchClientQuery(Q.MANAGE_INSTANCE, { shapeId: i.id, action: 'detach' })
    expect(out.success).toBe(true)
    expect(noted()).toEqual([expect.objectContaining({ id: i.id, componentId: expect.any(String), libraryId: fake.penpot.library.local.id, libraryName: null, name: 'Button' })])
  })

  it('AC-9: a detach by a script is noted before it runs, in or out of a turn', () => {
    const i = instance()
    noteScriptWrite({ owner: i, key: 'detach', args: [] })
    expect(noted().map((n) => n.id)).toEqual([i.id])
    expect(i.isComponentInstance()).toBe(true)
  })

  it('AC-9: a detach that Penpot did not apply leaves no note', async () => {
    const i = instance()
    fake.record(i.id).keepInstance = true // Penpot ignores the detach
    const out = await dispatchClientQuery(Q.MANAGE_INSTANCE, { shapeId: i.id, action: 'detach' })
    expect(out.success).toBe(false)
    expect(noted()).toEqual([])
  })

  it('AC-9: a layer whose component cannot be read leaves no note, and the notes are in memory only', () => {
    noteDetach({ id: 'x', component: () => { throw new Error('no') } })
    expect(noted()).toEqual([])
  })

  it('AC-9: a check that sees an instance again (undo) drops the note', async () => {
    const i = instance()
    const { componentId } = fake.record(i.id)
    await dispatchClientQuery(Q.MANAGE_INSTANCE, { shapeId: i.id, action: 'detach' })
    fake.record(i.id).componentId = componentId
    await dispatchClientQuery(T.LINT_DESIGN, { fromPanel: true, need: ['reuse'] })
    expect(noted()).toEqual([])
  })

  it('AC-9: the user\'s own detach is never seen by the plugin: only the two agent paths note one', () => {
    const root = join(__dirname, '../..')
    const files = readdirSync(root, { recursive: true }).filter((f) => f.endsWith('.js') && !f.includes('__tests__') && !f.endsWith('detached.js'))
    const callers = files.filter((f) => /\bnoteDetach\b/.test(readFileSync(join(root, f), 'utf8')))
    expect(callers.sort()).toEqual(['api10/components.js', 'api10/touched.js'])
  })
})
