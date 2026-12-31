// The browser checks of the screens (SRS-23 AC-3, AC-15) against a fake Penpot: that they open pages
// through the probe, never in a script (FR-4.13), and wait for a late save before they compare revn.
import { describe, it, expect } from 'vitest'
import { screenChecks } from '../srs23Screens.js'
import { SRS23_PROBE } from '@/plugin/e2eSrs23Probe.js'

/** `saves`: how many more reads of the signals give a new revn, as a late save does. */
function fake({ saves = 0 } = {}) {
  const log = { opened: [], scripts: [], signals: 0 }
  let revn = 1
  const ctx = {
    indexQuietMs: 5,
    now: () => Date.now(),
    sleep: () => Promise.resolve(),
    say() {},
    ClientQueryType: { READ_PROJECT_ASSETS: 'READ' },
    async run(script) {
      log.scripts.push(script)
      return { success: true, result: true }
    },
    async send(type, payload) {
      const ok = (body) => ({ success: true, payload: body })
      if (type === SRS23_PROBE.SIGNALS) {
        if (payload.op === 'keys') return ok({ file: [], library: [] })
        log.signals += 1
        if (saves > 0) {
          saves -= 1
          revn += 1
        }
        return ok({ revn, pageId: 'p1' })
      }
      if (type === SRS23_PROBE.SCALE) {
        if (payload.op === 'screens-pages') return ok({ current: 'p1', pages: [{ id: 'p1' }, { id: 'p2' }] })
        log.opened.push(payload.pageId)
        return ok({})
      }
      const file = { id: 'f1', revn }
      if (payload.part === 'pages') return ok({ file, pages: [{ id: 'p1', name: 'One', top: 1 }, { id: 'p2', name: 'Two', top: 1 }] })
      if (payload.part === 'screens') {
        const id = `${payload.pageId}-rect`
        return ok({ file, items: [{ id, name: id, board: false, nodes: [{ name: id, type: 'rectangle', depth: 0 }] }], next: null, top: 1, chars: 10 })
      }
      return ok({ file, parts: {} })
    },
  }
  return { ctx, log }
}

describe('SRS-23 AC-15: the screen checks in the harness', () => {
  it('SRS-23 AC-15 pages not opened: the probe opens every page and the first one again', async () => {
    const { ctx, log } = fake()
    expect(await screenChecks.fresh(ctx)).toMatchObject({ ok: true })
    expect(log.opened).toEqual(['p1', 'p2', 'p1'])
    expect(log.scripts).toEqual([])
  })

  it('SRS-23 AC-15 read only: a save of the check before is waited for', async () => {
    const { ctx, log } = fake({ saves: 3 })
    const out = await screenChecks.readOnly(ctx)
    expect(out.detail).toContain('unchanged true')
    expect(out.ok).toBe(true)
    expect(log.signals).toBeGreaterThan(3)
  }, 20000)
})
