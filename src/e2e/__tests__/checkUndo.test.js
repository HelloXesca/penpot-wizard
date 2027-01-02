import { describe, expect, it } from 'vitest'
import { board, page, rect, text } from '@/plugin/__tests__/beautyFixtures'
import { ClientQueryType } from '@/types/types'
import { applyWrites, indexTree } from '@/utils/fixCopy.js'
import { checkUndo } from '../checkUndo.js'
import { checkUndoTrial } from '../checkUndoTrial.js'

const F = (color) => ({ fills: [{ kind: 'solid', color, opacity: 1 }] })
const T = (id, x, y, s, fs) => text(id, x, y, s.length * fs * 0.5, fs * 1.25, { characters: s, charCount: s.length, fontSize: fs, growType: 'auto-width', textBounds: { x, y, width: s.length * fs * 0.5, height: fs * 1.25 }, ...F('#111111') })
const screen = () => page([board('S', 0, 0, 390, 844, [
  rect('c1', 24, 100, 342, 80, F('#eeeeee')), T('a', 40, 130, 'First row', 14), T('n', 190, 130, '12', 8),
  rect('c2', 24, 200, 342, 80, F('#eeeeee')), T('b', 40, 230, 'Second row', 14),
], F('#ffffff'))])
const edit = (tree, writes) => applyWrites(tree, writes)

describe('checkUndo (trial)', () => {
  it('keeps a good repair', () => {
    const t = screen()
    expect(checkUndo(t, edit(t, [{ id: 'n', fs: 11 }])).writes).toEqual([])
  })
  it('sets back only the block that harms', () => {
    const t = screen()
    const r = checkUndo(t, edit(t, [{ id: 'n', fs: 11 }, { id: 'b', x: 25 }]))
    expect(r.writes).toEqual([{ id: 'b', x: 40 }])
    expect(r.all).toBe(false)
    expect(Object.keys(r.harm).length).toBeGreaterThan(0)
  })
  it('sets everything back when nothing is better', () => {
    const t = screen()
    const r = checkUndo(t, edit(t, [{ id: 'c1', fill: '#eeeeef' }]))
    expect(r.all).toBe(true)
    expect(r.writes).toEqual([{ id: 'c1', fill: '#eeeeee' }])
  })
  it('moves what is in a board it puts back', () => {
    const t = page([board('S', 0, 0, 390, 844, [board('row', 24, 100, 342, 80, [T('a', 40, 130, 'Row', 14)], F('#eeeeee'))], F('#ffffff'))])
    expect(checkUndo(t, edit(t, [{ id: 'row', x: 2 }])).writes.map((w) => [w.id, w.x])).toEqual([['row', 24], ['a', 40]])
  })
  it('counts removed and added shapes', () => {
    const t = screen()
    const after = screen()
    after.children[0].children = after.children[0].children.filter((c) => c.id !== 'b').concat(T('new', 40, 400, 'More', 14))
    expect(checkUndo(t, after).counts).toMatchObject({ removed: 1, added: 1 })
  })
})

describe('the trial step around a turn', () => {
  // stands in for the plugin: answers reads with the tree, and makes the Penpot writes on it
  const plugin = (start) => {
    const state = { tree: start, writes: [] }
    const send = async (type, message) => {
      if (type === ClientQueryType.LINT_DESIGN) return { success: true, payload: { tree: state.tree, pageBackground: '#ffffff', libraryColours: [] } }
      if (type === ClientQueryType.PLAN_SETTLE) return { payload: { status: 'kept' } }
      state.writes.push(...message.writes)
      const idx = indexTree(state.tree)
      const writes = message.writes.map((w) => {
        const { parent } = idx.get(w.id)
        const out = { id: w.id }
        if (w.parentX !== undefined) out.x = parent.x + w.parentX
        if (w.fontSize !== undefined) out.fs = Number(w.fontSize)
        if (w.width !== undefined) Object.assign(out, { w: w.width, h: w.height })
        return out
      })
      // Penpot sizes a growing text after its font: the font first, then the size written
      state.tree = edit(edit(state.tree, writes.map(({ w, h, ...rest }) => rest)), writes.map(({ id, w, h }) => (w === undefined ? { id } : { id, w, h })))
      return { payload: { status: 'written' } }
    }
    return { state, send }
  }

  it('keeps, checks, writes the set-back and gives a sized text its growing back', async () => {
    const t = screen()
    const { state, send } = plugin(t)
    const first = await checkUndoTrial({ step: 'keep', shapeId: 'S', send })
    expect(first.findings.length).toBeGreaterThan(0)
    // the agent's turn: a text moved to the card's edge and another made larger, which changes its box
    state.tree = edit(t, [{ id: 'b', x: 25, fs: 15 }])
    state.tree.children[0].children.find((c) => c.id === 'b').width = 75
    const out = await checkUndoTrial({ step: 'check', shapeId: 'S', send })
    expect(out.written.status).toBe('written')
    expect(state.writes.find((w) => w.id === 'b').growType).toBe('auto-width')
    expect(out.harmLeft).toEqual({})
    expect(await checkUndoTrial({ step: 'diff', shapeId: 'S', send })).toEqual({ changed: 0, removed: 0, added: 0 })
  })
})
