// @vitest-environment node
// SRS-15 AC-24: a script run records what it created and changed in the turn (FR-21.2).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { prepareScript } from '@/codeMode/prepareScript'
import { createFakePenpot } from '@/codeMode/testing/fakePenpotApi'
import { createScriptRunner } from '../scriptRunner'
import { beginTouched, resetTouched, handleTurnChanges } from '../../api10/touched'

let fake
let saved
beforeEach(() => {
  saved = globalThis.penpot
  fake = createFakePenpot()
  globalThis.penpot = fake.penpot
  resetTouched()
})
afterEach(() => {
  globalThis.penpot = saved
  resetTouched()
})

const payloadFor = (code) => {
  const prepared = prepareScript(code)
  return {
    runId: 'run-' + Math.random().toString(36).slice(2),
    source: prepared.source,
    lineOffset: prepared.lineOffset,
    limits: { timeoutMs: 2000, maxSyncSliceMs: 200, layoutWaitMs: 200, saveWaitMs: 200 },
    onError: 'keep',
    surface: 'penpot',
  }
}

describe('SRS-15 AC-24 script runs', () => {
  it('a script that creates two shapes, clones one and renames another records created and changed ids', async () => {
    const pre = fake.penpot.createRectangle()
    beginTouched({ turnId: 1 })
    const res = await createScriptRunner({ tools: [] }).handleScriptRun(payloadFor(`
      const a = penpot.createRectangle();
      const b = penpot.createRectangle();
      const c = a.clone();
      penpot.currentPage.getShapeById(${JSON.stringify(pre.id)}).name = 'renamed';
      return [a.id, b.id, c.id];
    `))
    expect(res.success).toBe(true)
    const ids = res.payload.result
    const ch = handleTurnChanges().payload
    expect(ch.createdIds).toEqual(expect.arrayContaining(ids))
    expect(ch.changedIds).toContain(pre.id)
    expect(ch.createdIds).not.toContain(pre.id)
  })

  it('nothing is recorded outside a turn', async () => {
    const res = await createScriptRunner({ tools: [] }).handleScriptRun(payloadFor('penpot.createRectangle(); return 1;'))
    expect(res.success).toBe(true)
    expect(handleTurnChanges().payload.createdIds).toEqual([])
  })
})
