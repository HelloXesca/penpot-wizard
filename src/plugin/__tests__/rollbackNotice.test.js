// SRS-10 FR-12.3: after a rollback, the panel's own requests and a tool's inner requests leave the notice to the
// next tool result that the agent reads.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: vi.fn(), drawShape: vi.fn() }))

import { sendMessageToPlugin } from '@/utils/pluginUtils'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'
import { noteRollback, resetTurnState, takeRollbackNotice } from '../api10/turnState'
import { dispatchClientQuery } from '../dispatch'
import { ClientQueryType as T } from '@/types/types'
import { API10_QUERY_TYPES as Q } from '../api10/queryTypes'
import { readFileSkills } from '@/stores/fileSkillsStore'
import { renderPreview } from '@/assets/tools/previewTools'
import { cutPage } from '@/utils/pageParts'

const NOTICE = /Penpot undid recent changes/
let sent

beforeEach(() => {
  globalThis.penpot = createFakePenpot10().penpot
  resetTurnState()
  sent = []
  sendMessageToPlugin.mockImplementation(async (type, payload) => {
    const reply = await dispatchClientQuery(type, payload ?? {})
    sent.push({ type, notice: reply?.payload?.notice })
    return reply
  })
})
afterEach(() => {
  delete globalThis.penpot
  resetTurnState()
})

describe('SRS-10 FR-12.3: who takes the rollback notice', () => {
  it('not the panel and not a picture; the agent\'s next tool call does, also after the turn has ended', async () => {
    await dispatchClientQuery(Q.TURN_BEGIN, { turnId: 't1', fromPanel: true })
    noteRollback()
    await readFileSkills() // what the panel does on the rollback event
    await renderPreview({ shapeId: 'none' })
    await dispatchClientQuery(Q.TURN_END, { turnId: 't1', fromPanel: true })
    await dispatchClientQuery(Q.TURN_BEGIN, { turnId: 't2', fromPanel: true })
    expect(sent.map((s) => s.type)).toEqual([T.GET_FILE_SKILLS, T.RENDER_PREVIEW])
    expect(sent.map((s) => s.notice)).toEqual([undefined, undefined])
    const call = await dispatchClientQuery(T.GET_CURRENT_PAGE, {})
    expect(call.payload.notice).toMatch(NOTICE)
    expect(call.message).toMatch(NOTICE)
    expect((await dispatchClientQuery(T.GET_CURRENT_PAGE, {})).payload.notice).toBeUndefined()
  })

  it.each([{ boardId: 'gone' }, { from: 999 }])('an answer that cutPage words itself keeps it: %o', async (args) => {
    noteRollback()
    const part = cutPage(await dispatchClientQuery(T.GET_CURRENT_PAGE, {}), args)
    expect(part.message).toMatch(/not on this page|Nothing to read/)
    expect(part.message).toMatch(NOTICE)
    expect(part.payload.notice).toMatch(NOTICE)
  })

  it('is dropped when another file is open', () => {
    noteRollback()
    const { penpot } = globalThis
    const own = Object.getOwnPropertyDescriptor(penpot, 'currentFile')
    Object.defineProperty(penpot, 'currentFile', { value: { id: 'other-file' }, configurable: true })
    expect(takeRollbackNotice()).toBeNull()
    Object.defineProperty(penpot, 'currentFile', own)
    expect(takeRollbackNotice()).toBeNull()
  })
})
