// SRS-34 FR-9.5, FR-9.9, AC-21; SRS-15 NFR-1: Fix now through the real plugin code: one undo step, and a check that
// only reads never writes.
// @covers SRS-34 FR-9.5 FR-9.9 AC-21
import '../../stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { dispatchClientQuery } from '../../plugin/dispatch'
import { configurePlanWrite } from '../../plugin/planWrite'
import { resetTurnState } from '../../plugin/api10/turnState'
import { createFakePenpot10 } from '../../plugin/api10/testing/fakePenpot10'
import { abandonAll, beginSession, configureUndoSession, endSession, hasSession, openSessionCount } from '../../plugin/script/undoSession'
import { ClientQueryType as T } from '../../types/types'
import { DEFAULT_RULE_IDS } from '../../plugin/beautyLint'
import { runFix } from '../fixRun'

afterEach(() => { resetTurnState(); abandonAll(); delete globalThis.penpot; vi.restoreAllMocks() })

// a button whose label is 8 px right of its centre
function world() {
  const fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  configureUndoSession({ refs: { setTimeout: () => 0, clearTimeout: () => {} }, getPenpot: () => fake.penpot })
  configurePlanWrite({ begin: beginSession, end: endSession, busy: openSessionCount, open: hasSession })
  fake.penpot.waitForLayoutUpdate = async () => {}
  const board = fake.penpot.createBoard()
  Object.assign(fake.record(board.id), { name: 'Button', x: 0, y: 0, width: 200, height: 48, fills: [{ fillColor: '#1d4ed8', fillOpacity: 1 }] })
  const label = fake.penpot.createText('Buy now')
  Object.assign(fake.record(label.id), { name: 'label', x: 68, y: 14, width: 80, height: 20, fontSize: '14', fontWeight: '400', align: 'center', fills: [{ fillColor: '#ffffff', fillOpacity: 1 }] })
  board.appendChild(label)
  const sent = []
  const send = async (type, payload) => { sent.push(type); return dispatchClientQuery(type, payload) }
  return { fake, label, send, sent }
}

describe('SRS-34 AC-21: Fix now on the real plugin code', () => {
  it('SRS-34 FR-9.5: fixes the label with one write in one undo block', async () => {
    const w = world()
    const out = await runFix({ rules: DEFAULT_RULE_IDS, fromPanel: true }, { send: w.send })
    expect(out.status).toBe('applied')
    expect(w.label.x).toBe(60)
    expect(w.sent.filter((t) => t === T.PLAN_WRITE)).toHaveLength(1)
    expect(w.fake.history).toMatchObject({ begun: 1, finished: 1 })
  })

  it('SRS-34 FR-9.9, SRS-15 NFR-1: a check reads and never writes', async () => {
    const w = world()
    const reply = await w.send(T.LINT_DESIGN, { requestId: 'r', scope: 'page', rules: DEFAULT_RULE_IDS, need: [] })
    expect(reply.success).toBe(true)
    expect(w.label.x).toBe(68)
    expect(w.fake.history.begun).toBe(0)
  })
})
