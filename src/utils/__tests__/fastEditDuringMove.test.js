// Part 6.16, both switches on: a fast edit while a move runs or a script writes, through the real plugin code.
// @covers SRS-34 FR-11.6 FR-11.7
import { describe, it, expect, afterEach } from 'vitest'
import { dispatchClientQuery } from '../../plugin/dispatch'
import { moveRunning, resetMove } from '../../plugin/moveHandlers'
import { configurePlanWrite } from '../../plugin/planWrite'
import { resetTurnState } from '../../plugin/api10/turnState'
import { abandonAll, beginSession, configureUndoSession, endSession, hasSession, openSessionCount } from '../../plugin/script/undoSession'
import { moveFile } from '../../plugin/__tests__/moveFixtures'
import { ClientQueryType as T } from '../../types/types'
import { decide } from '../decisionClient'
import { tryFastEdit } from '../fastEditRun'

const KEY = 'sk-test-0123456789'
const DARK = '#333333'

afterEach(() => { resetMove(); resetTurnState(); abandonAll(); delete globalThis.penpot })

function world() {
  const s = moveFile()
  const screenId = s.screen()
  const unit = s.main(screenId, 'Button / A')
  const text = (name, y, fillColor) => s.inside(screenId, 'text', { name, x: 20, y, width: 200, height: 30, fontSize: '16', fontWeight: '400', fills: [{ fillColor, fillOpacity: 1 }] })
  const title = text('Title', 200, '#111111')
  // the colour the answer picks must be one of the board
  text('Note', 260, DARK)
  configureUndoSession({ refs: { setTimeout: () => 0, clearTimeout: () => {} }, getPenpot: () => s.f.penpot })
  // as plugin.js wires it
  configurePlanWrite({ begin: beginSession, end: endSession, busy: () => openSessionCount() || moveRunning(), open: hasSession })
  return { s, unit, title }
}

const choice = (name, value) => ({ name, type: 'choice', choice: value, confidence: 1 })
const no = (name) => ({ name, type: 'predicate', probability: 0 })
const fetchImpl = async (url, init) => {
  const shapes = JSON.parse(init.body).questions.find((q) => q.name === 'shape').choices
  const title = shapes.find((c) => c.description?.startsWith('Title (')).value
  const answers = [
    choice('operation', 'colour'), choice('shape', title), no('alike'), choice('goal', 'none'), choice('amount', 'clearly'),
    choice('colour', DARK.toUpperCase()), choice('edge', 'none'), no('several'), no('words'), no('deletes'),
  ]
  return { ok: true, status: 200, text: async () => JSON.stringify({ answers }) }
}

const run = async ({ title }) => {
  const sent = []
  const result = await tryFastEdit({ text: 'make the title grey', selection: { total: 1, shapes: [{ id: title }] }, conversationId: 'c' }, {
    send: async (type, payload) => {
      const reply = await dispatchClientQuery(type, payload)
      sent.push({ type, status: reply.payload?.status })
      return reply
    },
    settings: () => ({ enabled: true, judge: 'luna', primaryProvider: 'openai', keys: { openai: KEY }, valid: { openai: true } }),
    record: () => {},
    decide: (a) => decide({ ...a, apiKey: KEY, fetchImpl }),
  })
  return { result, writes: sent.filter((m) => m.type === T.PLAN_WRITE) }
}

describe('SRS-34 FR-11.6, FR-11.7: a fast edit while something else writes', () => {
  it('SRS-34 FR-11.6: with nothing else writing, code does the edit', async () => {
    const w = world()
    expect((await run(w)).result.taken).toBe(true)
    expect(w.s.shape(w.title).fills[0].fillColor.toLowerCase()).toBe(DARK)
  })

  it.each([
    ['a move runs', async ({ s, unit }) => {
      await dispatchClientQuery(T.MOVE_BEGIN, { label: 'before', units: [{ id: unit, homeId: s.home }] })
      expect(moveRunning()).toBe(true)
    }],
    ['a script is open', async () => { beginSession({ runId: 'script' }) }],
  ])('SRS-34 FR-11.6, FR-11.7: while %s the write is refused, nothing changes and the agent gets the message', async (_name, start) => {
    const w = world()
    await start(w)
    const { result, writes } = await run(w)
    expect(result.taken).toBe(false)
    expect(writes).toEqual([{ type: T.PLAN_WRITE, status: 'busy' }])
    expect(w.s.shape(w.title).fills[0].fillColor.toLowerCase()).toBe('#111111')
  })
})
