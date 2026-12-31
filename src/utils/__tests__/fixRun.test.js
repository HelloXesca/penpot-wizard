// SRS-34 FR-9.5 to FR-9.8, FR-10.5: one run of read, plan, write, check and settle, with a made-up plugin.
import { describe, it, expect } from 'vitest'
import { findNode, page, board, rect, solid, text } from '../../plugin/__tests__/beautyFixtures'
import { searchResults } from '../../plugin/__tests__/srs17Fixtures'
import { ClientQueryType as T } from '../../types/types'
import { runLint } from '../beautyLintClient'
import { runAdjust, runFix, pluginWrites } from '../fixRun'
import { goalResultText } from '../goalEdits'
import { flex, goalScreen, scr } from './fixFixtures'

const KEYS = { x: 'x', y: 'y', width: 'width', height: 'height', borderRadius: 'borderRadius', rowGap: 'rowGap', columnGap: 'columnGap', topPadding: 'paddingTop', rightPadding: 'paddingRight', bottomPadding: 'paddingBottom', leftPadding: 'paddingLeft' }

/**
 * A made-up plugin over one tree. `statuses`: what PLAN_WRITE answers in turn ('written' once they are used up).
 * `break`: changes the tree after a write, as Penpot's layout could. `settle`: what PLAN_SETTLE answers.
 */
function world(start, { statuses = [], brk, settle, locked = [], onWrite, failSecondRead, truncated } = {}) {
  const w = { tree: structuredClone(start), sent: [], reads: 0 }
  let before = null
  w.send = async (type, payload) => {
    w.sent.push({ type, payload })
    if (type === T.LINT_DESIGN) {
      w.reads += 1
      if (failSecondRead && w.reads === 2) return { success: false, message: 'no' }
      return { success: true, payload: { tree: structuredClone(w.tree), pageBackground: '#ffffff', libraryColours: [], layout: 'ok', scopeLabel: 'On this page', scope: { pageId: 'p1' }, truncated: !!truncated } }
    }
    if (type === T.PLAN_WRITE) {
      const status = statuses.shift() ?? 'written'
      if (status !== 'written') return { success: true, payload: { status, locked, changed: [] } }
      before = structuredClone(w.tree)
      for (const { id, fill, fontSize, fontWeight, growType, ...values } of payload.writes) {
        const node = findNode(w.tree, id)
        for (const [k, v] of Object.entries(values)) node[KEYS[k]] = v
        if (fill) node.fills[0].color = fill
        if (fontSize) node.fontSize = Number(fontSize)
        if (fontWeight) node.fontWeight = Number(fontWeight)
        if (growType) node.growType = growType
      }
      brk?.(w.tree)
      onWrite?.()
      return { success: true, payload: { status: 'written' } }
    }
    const status = settle ?? (payload.keep ? 'kept' : 'back')
    if (status === 'back') w.tree = before
    return { success: true, payload: { status } }
  }
  w.types = () => w.sent.map((s) => s.type)
  return w
}

const messy = () => scr([text('t', 20, 20, 100, 20, { fills: [solid('#777777')] }), rect('a', 24, 100, 100, 40), rect('b', 25, 200, 100, 40)])
const run = (w, extra = {}, deps = {}) => runFix({ ...extra }, { send: w.send, ...deps })
const settles = (w) => w.sent.filter((s) => s.type === T.PLAN_SETTLE).map((s) => s.payload.keep)

describe('SRS-34 AC-21 one run', () => {
  it('SRS-34 AC-21: a fix is written, checked and kept', async () => {
    const w = world(messy())
    const result = await run(w)
    expect(w.types()).toEqual([T.LINT_DESIGN, T.PLAN_WRITE, T.LINT_DESIGN, T.PLAN_SETTLE])
    expect(result.status).toBe('applied')
    expect(result.real[1]).toBeLessThan(result.before[1])
    expect(settles(w)).toEqual([true])
    const write = w.sent[1].payload
    expect(write.shapeIds).toEqual(write.writes.map((x) => x.id))
    expect(write.pageId).toBe('p1')
    expect(write.expects.slice(0, write.writes.length).map((e) => e.id)).toEqual(write.shapeIds)
    expect(w.sent[0].payload).toMatchObject({ scope: 'page', fromPanel: true })
    expect(w.sent[0].payload.need).toEqual(expect.arrayContaining(['tokens', 'radius', 'textBounds', 'library']))
  })

  it('SRS-34 AC-21: a changed shape: nothing written, one new plan, then written', async () => {
    const w = world(messy(), { statuses: ['refused'], locked: ['t'] })
    const result = await run(w)
    expect(result.status).toBe('applied')
    expect(w.types().filter((t) => t === T.PLAN_WRITE)).toHaveLength(2)
    expect(w.sent.filter((s) => s.type === T.PLAN_WRITE)[1].payload.shapeIds).not.toContain('t')
    expect(result.left.find((l) => l.rule === 'B-4').why).toBe('protected')
  })

  it('SRS-34 AC-21: changed twice: nothing written, the result says so', async () => {
    const w = world(messy(), { statuses: ['refused', 'refused'] })
    const result = await run(w)
    expect(result).toMatchObject({ status: 'unchanged', why: 'changed' })
    expect(settles(w)).toEqual([])
    expect(w.tree).toEqual(messy())
  })

  it('SRS-34 AC-21: a real page that is not better: the old values are put back', async () => {
    const w = world(messy(), { brk: (tree) => { tree.children[0].children.push(rect('lid', 0, 0, 400, 60)) } })
    const result = await run(w)
    expect(result).toMatchObject({ status: 'unchanged', why: 'not-better', steps: [] })
    expect(settles(w)).toEqual([false])
    expect(w.tree).toEqual(messy())
    expect(result.edit.findingsFixed).toBe(0)
    expect(result.left.length).toBeGreaterThan(0)
  })

  it('SRS-34 AC-21: not better, but the user changed it: kept, and the result says so', async () => {
    const w = world(messy(), { brk: (tree) => { findNode(tree, 'b').x = 30 }, settle: 'user' })
    expect(await run(w, {}, { })).toMatchObject({ status: 'kept', why: 'user-changed' })
  })

  it('SRS-34 AC-21: a check that cannot be read keeps the write and says it was not checked', async () => {
    const w = world(messy(), { failSecondRead: true })
    expect(await run(w)).toMatchObject({ status: 'applied', unchecked: true })
    expect(settles(w)).toEqual([true])
  })

  it('SRS-34 AC-21: a design that was not read in full is not written', async () => {
    const w = world(messy(), { truncated: true })
    expect(await run(w)).toMatchObject({ status: 'unchanged', why: 'too-large' })
    expect(w.types()).toEqual([T.LINT_DESIGN])
  })

  it('SRS-34 AC-21: busy, another page and a failed write', async () => {
    expect((await run(world(messy(), { statuses: ['busy'] }))).status).toBe('busy')
    expect((await run(world(messy(), { statuses: ['failed'] }))).status).toBe('failed')
    const w = world(messy())
    const guarded = async (type, payload) => (type === T.PLAN_WRITE ? { success: false, payload: { pageGuard: true } } : w.send(type, payload))
    expect(await runFix({}, { send: guarded })).toMatchObject({ status: 'unchanged', why: 'page' })
    const thrown = async (type, payload) => {
      if (type === T.PLAN_WRITE) throw new Error('timeout')
      return w.send(type, payload)
    }
    expect((await runFix({}, { send: thrown })).status).toBe('failed')
    expect(settles(w)).toEqual([true])
  })

  it('SRS-34 AC-21: Stop before the read, before the plan and before the write: nothing is sent', async () => {
    const at = async (stopAt) => {
      const controller = new AbortController()
      const w = world(messy())
      const send = async (type, payload) => {
        const reply = await w.send(type, payload)
        if (stopAt === 'read') controller.abort()
        return reply
      }
      let calls = 0
      // the clock of the plan: aborting from inside it is "while planning"
      const now = () => {
        calls += 1
        if (stopAt === 'plan' && calls > 2) controller.abort()
        return calls
      }
      if (stopAt === 'start') controller.abort()
      const result = await runFix({ signal: controller.signal }, { send, now })
      return { result, types: w.types() }
    }
    for (const stopAt of ['start', 'read', 'plan']) {
      const { result, types } = await at(stopAt)
      expect(result.status, stopAt).toBe('stopped')
      expect(types, stopAt).toEqual(stopAt === 'start' ? [] : [T.LINT_DESIGN])
    }
  })

  it('SRS-34 AC-21: Stop after the write began: the check and the settle still run', async () => {
    const controller = new AbortController()
    const w = world(messy(), { onWrite: () => controller.abort() })
    expect((await run(w, { signal: controller.signal })).status).toBe('applied')
    expect(w.types()).toEqual([T.LINT_DESIGN, T.PLAN_WRITE, T.LINT_DESIGN, T.PLAN_SETTLE])
  })
})

describe('SRS-34 AC-22 the result', () => {
  it('SRS-34 AC-22: the result names what was fixed, what is left and why, and the layout errors left', async () => {
    const covered = () => {
      const tree = searchResults()
      // both in a component: left alone, so the layout error stays however far the search gets
      tree.children[0].children.push(text('hidden-under', 20, 700, 100, 20, { name: 'Under', component: true }), rect('over', 0, 690, 300, 60, { name: 'Over', component: true }))
      return tree
    }
    const result = await run(world(covered()))
    expect(result.status).toBe('applied')
    expect(result.steps.length).toBeGreaterThan(0)
    expect(result.steps[0].shapes.length).toBeGreaterThan(0)
    expect(result.left.length).toBeGreaterThan(0)
    for (const l of result.left) expect(l).toMatchObject({ key: expect.any(String), why: expect.any(String), message: expect.any(String) })
    expect(result.layout.errors.map((e) => e.shape.id)).toContain('hidden-under')
    expect(result.edit.findingsFixed).toBeGreaterThan(0)
    expect(result.edit.findingsLeft).toBe(result.left.length)
  })

  it('SRS-34 AC-22: nothing helps: nothing is written and what is left is named', async () => {
    const w = world(page([board('S', 0, 0, 400, 800, [rect('a', 16, 20, 100, 40)], { name: 'Home' })]))
    const result = await run(w)
    expect(result).toMatchObject({ status: 'unchanged', why: 'nothing-helps' })
    expect(w.types()).toEqual([T.LINT_DESIGN])
  })

  it('SRS-34 AC-22: a lint alone sends no write', async () => {
    const w = world(messy())
    await runLint({}, { send: w.send })
    expect(w.types()).toEqual([T.LINT_DESIGN])
  })

  it('SRS-34 FR-1.1: the result carries the four times and doneBy code', async () => {
    let t = 0
    const result = await run(world(messy()), {}, { now: () => (t += 1) })
    expect(result.edit).toMatchObject({ doneBy: 'code' })
    for (const k of ['readMs', 'planMs', 'writeMs', 'checkMs']) expect(result.edit[k], k).toBeGreaterThan(0)
  })
})

describe('SRS-34 FR-10.5 a goal edit on the real page', () => {
  const adjust = (w, request) => runAdjust(request, { send: w.send })

  it('SRS-34 FR-10.5: an edit is written, checked and kept', async () => {
    const w = world(goalScreen())
    const result = await adjust(w, { shapeIds: ['sub1'], goal: 'bigger' })
    expect(result).toMatchObject({ status: 'applied', goal: 'bigger', amount: 'clearly' })
    expect(findNode(w.tree, 'sub1').fontSize).toBeGreaterThan(16)
    expect(goalResultText(result)).toMatch(/^Done: the font size of "sub1", 16 to \d+\./)
    expect(w.sent[0].payload.scope).toBe('page')
  })

  it('SRS-34 FR-10.5: a goal edit that adds a warning on the real page is put back', async () => {
    const w = world(goalScreen(), { brk: (tree) => { findNode(tree, 'sub1').fills[0].color = '#eeeeee' } })
    const result = await adjust(w, { shapeIds: ['sub1'], goal: 'bigger' })
    expect(result).toMatchObject({ status: 'unchanged', why: 'not-better' })
    expect(goalResultText(result)).toMatch(/taken back/)
    expect(w.tree).toEqual(goalScreen())
  })

  it('SRS-34 FR-10.5: an edit that did not go the asked way is put back; nothing fitting writes nothing', async () => {
    const w = world(goalScreen(), { brk: (tree) => { findNode(tree, 'sub1').fontSize = 16 } })
    expect(await adjust(w, { shapeIds: ['sub1'], goal: 'bigger' })).toMatchObject({ status: 'unchanged', why: 'not-better' })
    const none = world(goalScreen())
    const result = await adjust(none, { shapeIds: ['title1', 'sub1'], goal: 'more-space' })
    expect(result).toMatchObject({ status: 'unchanged', why: 'in-layout', container: 'Card 1' })
    expect(none.types()).toEqual([T.LINT_DESIGN])
  })

  it('SRS-34 AC-23: a text that is resized stops growing, and gets its grow type back', () => {
    const tree = scr([text('t', 20, 20, 100, 20, { growType: 'auto-width' })], flex())
    const made = pluginWrites(tree, { writes: [{ id: 't', w: 120 }], expects: [{ id: 't', x: 20, y: 20, w: 100, h: 20 }], near: [] })
    expect(made.writes).toEqual([{ id: 't', width: 120, height: 20, growType: 'fixed' }])
    expect(made.expects).toEqual([{ id: 't', x: 20, y: 20, width: 100, height: 20, growType: 'auto-width' }])
  })
})
