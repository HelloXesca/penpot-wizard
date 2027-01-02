// SRS-34 FR-9.5 to FR-9.8, FR-10.5: one run of read, plan, write, check and settle, with a made-up plugin.
import { describe, it, expect } from 'vitest'
import { findNode, page, board, rect, solid, text } from '../../plugin/__tests__/beautyFixtures'
import { searchResults } from '../../plugin/__tests__/srs17Fixtures'
import { ClientQueryType as T } from '../../types/types'
import { runLint } from '../beautyLintClient'
import { createFakePenpot10 } from '../../plugin/api10/testing/fakePenpot10'
import { dispatchClientQuery } from '../../plugin/dispatch'
import { configurePlanWrite } from '../../plugin/planWrite'
import { abandonAll, beginSession, configureUndoSession, endSession, hasSession, openSessionCount } from '../../plugin/script/undoSession'
import { indexTree } from '../fixCopy'
import { runAdjust, runFix, pluginWrites } from '../fixRun'
import { goalResultText } from '../goalEdits'
import { EVERY_KIND, flex, goalScreen, scr } from './fixFixtures'

const KEYS = { width: 'width', height: 'height', borderRadius: 'borderRadius', rowGap: 'rowGap', columnGap: 'columnGap', topPadding: 'paddingTop', rightPadding: 'paddingRight', bottomPadding: 'paddingBottom', leftPadding: 'paddingLeft' }

/**
 * A made-up plugin over one tree. `statuses`: what PLAN_WRITE answers in turn ('written' once they are used up).
 * `break`: changes the tree after a write, as Penpot's layout could. `settle`: what PLAN_SETTLE answers.
 */
function world(start, { statuses = [], brk, settle, locked = [], onWrite, failSecondRead, truncated, readAs = () => ({}) } = {}) {
  const w = { tree: structuredClone(start), sent: [], reads: 0 }
  let before = null
  w.send = async (type, payload) => {
    w.sent.push({ type, payload })
    if (type === T.LINT_DESIGN) {
      w.reads += 1
      if (failSecondRead && w.reads === 2) return { success: false, message: 'no' }
      return { success: true, payload: { tree: structuredClone(w.tree), pageBackground: '#ffffff', libraryColours: [], layout: 'ok', scopeLabel: 'On this page', scope: { pageId: 'p1' }, truncated: !!truncated, ...readAs(w.reads) } }
    }
    if (type === T.PLAN_WRITE) {
      const status = statuses.shift() ?? 'written'
      if (status !== 'written') return { success: true, payload: { status, locked, changed: [] } }
      before = structuredClone(w.tree)
      for (const { id, fill, fontSize, fontWeight, growType, parentX, parentY, boardX, boardY, ...values } of payload.writes) {
        const node = findNode(w.tree, id)
        const parent = indexTree(w.tree).get(id).parent
        const origin = parent.isPage ? { x: 0, y: 0 } : parent
        const x = parentX ?? boardX
        const y = parentY ?? boardY
        if (x !== undefined) shiftTree(node, 'x', origin.x + x - node.x)
        if (y !== undefined) shiftTree(node, 'y', origin.y + y - node.y)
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

const shiftTree = (node, key, d) => {
  node[key] += d
  for (const c of node.children ?? []) shiftTree(c, key, d)
}

const messy = () => scr([text('t', 20, 20, 100, 20, { fills: [solid('#777777')] }), rect('a', 24, 100, 100, 40), rect('b', 25, 200, 100, 40)])
// no time limit on the plan: what a test sees must not depend on the machine's load
const planOptions = { budgetMs: Infinity, kinds: EVERY_KIND }
const run = (w, extra = {}, deps = {}) => runFix({ ...extra }, { send: w.send, planOptions, ...deps })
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

  it('SRS-34 FR-9.6: a real page with a shape harmed is put back; a change of the user still keeps it', async () => {
    const carded = () => scr([rect('card', 40, 300, 300, 120), rect('dot', 56, 344, 32, 32), rect('a', 24, 100, 100, 40), rect('b', 25, 200, 100, 40)])
    // as if Penpot's own layout had pushed the dot to the card's edge
    const brk = (tree) => { findNode(tree, 'dot').x = findNode(tree, 'card').x + 2 }
    const w = world(carded(), { brk })
    const result = await run(w)
    expect(result).toMatchObject({ status: 'unchanged', why: 'harm', steps: [] })
    expect(settles(w)).toEqual([false])
    expect(w.tree).toEqual(carded())
    expect(await run(world(carded(), { brk, settle: 'user' }))).toMatchObject({ status: 'kept', why: 'user-changed' })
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
      const result = await runFix({ signal: controller.signal }, { send, now, planOptions })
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
  const adjust = (w, request) => runAdjust(request, { send: w.send, planOptions })

  it('SRS-34 FR-9.4: a plan that runs out of time before its first repair says that, not that nothing helps', async () => {
    const w = world(goalScreen())
    const result = await runFix({}, { send: w.send, planOptions: { budgetMs: 0 } })
    expect(result).toMatchObject({ status: 'unchanged', why: 'time' })
    expect(w.sent.map((s) => s.type)).toEqual([T.LINT_DESIGN])
  })

  it('SRS-34 FR-10.5: an edit is written, checked and kept', async () => {
    const w = world(goalScreen())
    const result = await adjust(w, { shapeIds: ['sub1'], goal: 'bigger' })
    expect(result).toMatchObject({ status: 'applied', goal: 'bigger', amount: 'clearly' })
    expect(findNode(w.tree, 'sub1').fontSize).toBeGreaterThan(16)
    expect(goalResultText(result)).toMatch(/^Done: the font size of "sub1", 16 to \d+\./)
    expect(w.sent[0].payload.scope).toBe('page')
  })

  it('SRS-34 FR-10.5: a goal edit that leaves a text failing contrast on the real page is put back', async () => {
    const w = world(goalScreen(), { brk: (tree) => { findNode(tree, 'sub1').fills[0].color = '#eeeeee' } })
    const result = await adjust(w, { shapeIds: ['sub1'], goal: 'bigger' })
    expect(result).toMatchObject({ status: 'unchanged', why: 'harm' })
    expect(goalResultText(result)).toMatch(/taken back/)
    expect(w.tree).toEqual(goalScreen())
  })

  // a new shape on the real page harms nothing that was there: only the score tells
  it.each([
    ['warning', text('new', 100, 450, 60, 20, { fills: [solid('#dddddd')] })],
    ['layout error', text('new', 40, 4, 200, 34, { fontSize: 32, fills: [solid('#000000')] })],
  ])('SRS-34 FR-10.5: a goal edit is put back when the real page gets a new %s', async (name, added) => {
    const w = world(goalScreen(), { brk: (tree) => { findNode(tree, 'S').children.push(added) } })
    const result = await adjust(w, { shapeIds: ['sub1'], goal: 'bigger' })
    expect(result).toMatchObject({ status: 'unchanged', why: 'not-better' })
    expect(w.tree).toEqual(goalScreen())
  })

  // the card of the real page turns darker under a text that no top shape of the card holds
  const card = () => rect('card', 500, 100, 300, 200, { fills: [solid('#dddddd')] })
  const label = () => text('label', 520, 120, 120, 20, { fills: [solid('#888888')] })
  it.each([
    ['loose', () => [card(), label()]],
    ['in another board', () => [board('A', 450, 50, 400, 300, [card()]), board('B', 510, 110, 200, 100, [label()], { fills: [] })]],
  ])('SRS-34 AC-21: a goal edit is put back when a text, card %s, reads worse on the real page', async (name, more) => {
    const start = () => page([...goalScreen().children, ...more()])
    const w = world(start(), { brk: (tree) => { findNode(tree, 'card').fills[0].color = '#bbbbbb' } })
    const result = await adjust(w, { shapeIds: ['sub1'], goal: 'bigger' })
    expect(result).toMatchObject({ status: 'unchanged', why: 'harm' })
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

describe('SRS-34 AC-21 positions are written as seen from the parent', () => {
  const cards = () => page([board('B', 100, 100, 400, 400, [
    board('card1', 100, 100, 300, 40, [rect('a', 110, 110, 50, 20)]),
    board('card2', 100, 144, 300, 40, [rect('b', 110, 154, 50, 20)]),
  ], flex({ rowGap: 4 }))])

  // the plan moves b 3 px inside its card, and the gap of 8 moves that card 4 px down on the copy
  const plan = { writes: [{ id: 'B', gap: [8, 0] }, { id: 'b', y: 161 }], expects: [{ id: 'B', x: 100, y: 100, w: 400, h: 400, gap: [4, 0] }, { id: 'b', x: 110, y: 154, w: 50, h: 20 }], near: [] }

  it('SRS-34 AC-21: the shift of the copy’s own layout is not written twice', () => {
    const made = pluginWrites(cards(), plan)
    expect(made.writes[1]).toEqual({ id: 'b', parentY: 13 })
    expect(made.expects[1]).toEqual({ id: 'b', x: 110, y: 154, width: 50, height: 20, parentY: 10 })
  })

  it('SRS-34 AC-21: the page ends where the copy did when Penpot lays out after the write', async () => {
    const fake = createFakePenpot10()
    globalThis.penpot = fake.penpot
    configureUndoSession({ refs: { setTimeout: () => 0, clearTimeout: () => {} }, getPenpot: () => fake.penpot })
    configurePlanWrite({ begin: beginSession, end: endSession, busy: openSessionCount, open: hasSession })
    const at = (s, values) => Object.assign(fake.record(s.id), values)
    const holder = fake.penpot.createBoard()
    at(holder, { x: 100, y: 100, width: 400, height: 400, flex: { rowGap: 4, columnGap: 0 } })
    const [card, inner] = [fake.penpot.createBoard(), fake.penpot.createRectangle()]
    at(card, { x: 100, y: 144, width: 300, height: 40 })
    at(inner, { x: 110, y: 154, width: 50, height: 20 })
    holder.appendChild(card)
    card.appendChild(inner)
    // Penpot's layout: the card follows the gap, with what is in it
    fake.penpot.waitForLayoutUpdate = async () => {
      const y = 140 + fake.record(holder.id).flex.rowGap
      const d = y - card.y
      at(card, { y })
      at(inner, { y: inner.y + d })
    }
    const tree = page([board(holder.id, 100, 100, 400, 400, [
      board('first', 100, 100, 300, 40),
      board(card.id, 100, 144, 300, 40, [rect(inner.id, 110, 154, 50, 20)]),
    ], flex({ rowGap: 4 }))])
    const made = pluginWrites(tree, {
      writes: [{ id: holder.id, gap: [8, 0] }, { id: inner.id, y: 161 }],
      expects: [{ id: holder.id, x: 100, y: 100, w: 400, h: 400, gap: [4, 0] }, { id: inner.id, x: 110, y: 154, w: 50, h: 20 }],
      near: [],
    })
    const message = { runId: 'r', pageId: fake.penpot.currentPage.id, shapeIds: [holder.id, inner.id], ...made, fromPanel: true }
    expect((await dispatchClientQuery(T.PLAN_WRITE, message)).payload).toMatchObject({ status: 'written' })
    expect(inner.y).toBe(161)
    expect((await dispatchClientQuery(T.PLAN_SETTLE, { runId: 'r', keep: false, fromPanel: true })).payload.status).toBe('back')
    expect([card.y, inner.y]).toEqual([144, 154])
    abandonAll()
    delete globalThis.penpot
  })

  it('SRS-34 AC-21: a child of a group is written as seen from the board', () => {
    const tree = page([board('S', 100, 100, 400, 400, [{ ...rect('g', 120, 120, 80, 20), type: 'group', children: [rect('c', 120, 120, 40, 20), rect('d', 160, 120, 40, 20)] }])])
    const made = pluginWrites(tree, { writes: [{ id: 'd', x: 170 }], expects: [{ id: 'd', x: 160, y: 120, w: 40, h: 20 }], near: [] })
    expect(made.writes).toEqual([{ id: 'd', boardX: 70 }])
    expect(made.expects[0]).toMatchObject({ boardX: 60 })
  })
})

describe('SRS-34 AC-21 a check that cannot judge', () => {
  const worse = (tree) => { tree.children[0].children.push(rect('lid', 0, 0, 400, 60)) }

  it('SRS-34 AC-21: another page or an unfinished layout at the check keeps the write as not checked', async () => {
    for (const second of [{ scope: { pageId: 'p2' } }, { layout: 'timeout' }]) {
      const w = world(messy(), { brk: worse, readAs: (n) => (n === 2 ? second : {}) })
      expect(await run(w), JSON.stringify(second)).toMatchObject({ status: 'applied', unchecked: true })
      expect(settles(w)).toEqual([true])
    }
  })

  it('SRS-34 AC-21: nothing is planned from an unfinished layout', async () => {
    const w = world(messy(), { readAs: () => ({ layout: 'timeout' }) })
    expect(await run(w)).toMatchObject({ status: 'unchanged', why: 'layout-stale' })
    expect(w.types()).toEqual([T.LINT_DESIGN])
  })

  it('SRS-34 AC-21: a Penpot that cannot report its layout is not told to try again', async () => {
    const w = world(goalScreen(), { readAs: () => ({ layout: 'missing' }) })
    const result = await runAdjust({ shapeIds: ['sub1'], goal: 'bigger' }, { send: w.send, planOptions })
    expect(result).toMatchObject({ status: 'unchanged', why: 'layout-unavailable' })
    expect(goalResultText(result)).not.toMatch(/try again/i)
    expect(goalResultText(result)).toMatch(/layout/)
  })

  it('SRS-34 AC-21: refused, then another page is read: nothing more is written', async () => {
    const w = world(messy(), { statuses: ['refused'], readAs: (n) => (n === 2 ? { scope: { pageId: 'p2' } } : {}) })
    expect(await run(w)).toMatchObject({ status: 'unchanged', why: 'page' })
    expect(w.types().filter((t) => t === T.PLAN_WRITE)).toHaveLength(1)
  })

  it('SRS-34 AC-21: refused only for locks says so', async () => {
    const twice = world(messy(), { statuses: ['refused', 'refused'], locked: ['t'] })
    expect(await run(twice)).toMatchObject({ status: 'unchanged', why: 'protected' })
    const all = world(messy(), { statuses: ['refused'], locked: ['t', 'a', 'b'] })
    expect(await run(all)).toMatchObject({ status: 'unchanged', why: 'protected' })
  })

  it('SRS-34 AC-21: a first reading that fails gives failed', async () => {
    const result = await runFix({}, { send: async () => ({ success: false, message: 'no' }) })
    expect(result).toMatchObject({ status: 'failed' })
    expect(result.outcomeUnknown).toBeUndefined()
  })

  it('SRS-37 FR-5.3: Stop while the write waits after a cut run says stopped, not failed', async () => {
    const w = world(goalScreen())
    const send = async (type, payload) => (type === T.PLAN_WRITE ? { success: false, payload: { error: 'stopped', notSent: true } } : w.send(type, payload))
    const result = await runAdjust({ shapeIds: ['sub1'], goal: 'bigger' }, { send, planOptions })
    expect(result).toMatchObject({ status: 'stopped' })
    expect(settles(w)).toEqual([])
    expect(goalResultText(result)).toBe('Stopped. Nothing was changed.')
  })

  it('SRS-34 AC-21: a write that was not answered in time says that its outcome is not known', async () => {
    const w = world(goalScreen())
    const send = async (type, payload) => (type === T.PLAN_WRITE ? { success: false, payload: { error: 'timeout', outcomeUnknown: true } } : w.send(type, payload))
    const result = await runAdjust({ shapeIds: ['sub1'], goal: 'bigger' }, { send, planOptions })
    expect(result).toMatchObject({ status: 'failed', outcomeUnknown: true })
    expect(settles(w)).toEqual([true])
    expect(goalResultText(result)).toMatch(/not known/)
  })

  it('SRS-34 FR-10.6: the text of a result says only what is known', () => {
    const change = { kind: 'fs', label: 'the font size', name: 'T', old: 14, value: 16, others: 0 }
    const say = (extra) => goalResultText({ goal: 'bigger', amount: 'clearly', change, ...extra })
    expect(say({ status: 'applied', unchecked: true })).toMatch(/^Changed, but not checked:/)
    expect(say({ status: 'kept', why: 'gone' })).not.toMatch(/you changed/i)
    expect(say({ status: 'failed' })).toMatch(/could not/)
    expect(say({ status: 'failed' })).not.toMatch(/no value/)
    expect(say({ status: 'unchanged', why: 'page' })).toMatch(/page/)
    expect(say({ status: 'unchanged', why: 'layout-stale' })).toMatch(/layout/)
  })
})

describe('SRS-34 FR-10.1 several shapes', () => {
  it('SRS-34 AC-23: every shape asked for is changed, and each is checked on the real page', async () => {
    const w = world(goalScreen())
    const result = await runAdjust({ shapeIds: ['sub1', 'body2'], goal: 'bigger' }, { send: w.send, planOptions })
    expect(result.status).toBe('applied')
    expect(findNode(w.tree, 'sub1').fontSize).toBeGreaterThan(16)
    expect(findNode(w.tree, 'body2').fontSize).toBeGreaterThan(14)
    const half = world(goalScreen(), { brk: (tree) => { findNode(tree, 'body2').fontSize = 14 } })
    expect(await runAdjust({ shapeIds: ['sub1', 'body2'], goal: 'bigger' }, { send: half.send, planOptions })).toMatchObject({ status: 'unchanged', why: 'not-better' })
    expect(half.tree).toEqual(goalScreen())
  })
})
