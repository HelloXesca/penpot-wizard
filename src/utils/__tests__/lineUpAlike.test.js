// SRS-34 FR-10.1, FR-10.3, FR-11.4: a shape may be brought back to the line that those alike it stand on
// (fixScreens/legend.json: an invented legend with one name 5 px off).
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { ClientQueryType as T } from '../../types/types'
import { vetoOf } from '../fastEdit'
import { indexTree } from '../fixCopy'
import { damageOf, harmful } from '../fixGuard'
import { runAdjust } from '../fixRun'
import { pickEdit } from '../goalEdits'

const FILE = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixScreens/legend.json')
const load = () => JSON.parse(fs.readFileSync(FILE, 'utf8'))
const nodeOf = (tree, id) => indexTree(tree).get(id).node
const REQUEST = { shapeIds: ['name-three'], goal: 'line-up', line: 'left' }
const pick = (tree) => pickEdit(tree, REQUEST, { lintOptions: {}, budgetMs: Infinity })
const veto = vetoOf({ ids: ['name-three'], alike: false, edge: 'left' })

/** A made-up plugin over the tree; a write is seen from the parent. */
function world(tree) {
  const w = { tree, writes: [] }
  w.send = async (type, payload) => {
    if (type === T.LINT_DESIGN) return { success: true, payload: { tree: structuredClone(w.tree), pageBackground: '#e8e9ea', libraryColours: [], scope: { pageId: 'p1' } } }
    if (type === T.PLAN_WRITE) {
      w.before = structuredClone(w.tree)
      for (const { id, parentX } of payload.writes) {
        const { node, parent } = indexTree(w.tree).get(id)
        node.textBounds.x += parent.x + parentX - node.x
        node.x = parent.x + parentX
        w.writes.push(id)
      }
      return { success: true, payload: { status: 'written' } }
    }
    if (!payload.keep) w.tree = w.before
    return { success: true, payload: { status: payload.keep ? 'kept' : 'back' } }
  }
  return w
}

describe('SRS-34 AC-23 a line-up with what stands alike', () => {
  it('SRS-34 AC-23: the name 5 px off goes back to the line of the others, in one write that the check keeps', async () => {
    const w = world(load().tree)
    const result = await runAdjust({ ...REQUEST, veto }, { send: w.send })
    expect(result).toMatchObject({ status: 'applied' })
    expect(w.writes).toEqual(['name-three'])
    expect(nodeOf(w.tree, 'name-three').x).toBe(322)
  })

  it('SRS-34 AC-23: a line of one shape is refused', () => {
    const { tree } = load()
    const card = nodeOf(tree, 'card')
    card.children = card.children.filter((c) => !['name-one', 'name-two'].includes(c.id))
    expect(pick(tree).status).toBe('nothing')
  })

  it('SRS-34 AC-23: a line of shapes that are not alike is refused', () => {
    const { tree } = load()
    for (const [id, width] of [['name-one', 80], ['name-two', 90], ['name-four', 110]]) nodeOf(tree, id).width = width
    expect(pick(tree).status).toBe('nothing')
  })

  it('SRS-34 FR-10.3: a line-up that would push the name against its dot is refused', () => {
    const { tree } = load()
    nodeOf(tree, 'dot-three').width = 18 // 5 px from the name; 0 after the move, the other rows have 9
    expect(pick(tree).status).toBe('nothing')
  })

  it('SRS-34 FR-10.3: only the anchor and the lines of the shape asked for, on the asked axis, are let go', () => {
    const damage = [
      { kind: 'anchor', id: 'a', side: 'left' }, { kind: 'anchor', id: 'a', side: 'top' }, { kind: 'anchor', id: 'b', side: 'left' },
      { kind: 'apart', id: 'b', side: 'gap a', space: 9 }, { kind: 'apart', id: 'a', side: 'gap c', space: 0 }, { kind: 'apart', id: 'a', side: 'x b' }, { kind: 'apart', id: 'a', side: 'y b' }, { kind: 'apart', id: 'b', side: 'x c' },
      { kind: 'overlap', id: 'a', side: 'b' }, { kind: 'edge', id: 'a', side: 'left' },
    ]
    expect(harmful(damage)).toEqual(damage)
    expect(harmful(damage, { meant: { ids: ['a'], axis: 'x', room: 9 } })).toEqual([1, 2, 4, 6, 7, 8, 9].map((i) => damage[i]))
  })

  it('SRS-34 AC-25: a second line with as many alike shapes: not taken', () => {
    const { tree } = load()
    const card = nodeOf(tree, 'card')
    const names = card.children.filter((c) => c.id.startsWith('name-'))
    card.children.push(...names.filter((n) => n.id !== 'name-three').map((n) => ({ ...structuredClone(n), id: `${n.id}b`, x: 340, y: n.y + 160 })))
    const picked = { writes: [{ id: 'name-three', x: 322 }], edit: {} }
    expect(veto(tree, picked, new Set())).toBe('edge')
  })

  it('SRS-34 FR-9.4: a shape anchored right that is not one of a list keeps its anchor', () => {
    const { tree } = load()
    const card = nodeOf(tree, 'card')
    const sum = card.children.find((c) => c.id === 'sum-one')
    // 20 px from the right edge, a margin of the 4 px grid
    Object.assign(sum, { x: 432, textBounds: { ...sum.textBounds, x: 432 } })
    card.children = [sum, { ...structuredClone(sum), id: 'note', x: 420, y: 660, width: 70, textBounds: { x: 420, y: 660, width: 66, height: 15.6 } }]
    const moved = structuredClone(tree)
    nodeOf(moved, 'sum-one').x = 420
    nodeOf(moved, 'sum-one').textBounds.x = 420
    expect(damageOf(tree, moved).map((d) => d.kind)).toContain('anchor')
    expect(pickEdit(tree, { ...REQUEST, shapeIds: ['sum-one'] }, { lintOptions: {}, budgetMs: Infinity }).status).toBe('nothing')
  })
})
