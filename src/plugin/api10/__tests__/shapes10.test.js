import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../testing/fakePenpot10'
import { runGated } from '../gate'
import { resetTurnState, beginTurn } from '../turnState'
import { shapeHandlers10 } from '../shapes'
import { API10_QUERY_TYPES as Q } from '../queryTypes'

let fake
beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
})
afterEach(() => {
  delete globalThis.penpot
})

const call = (type, payload) => runGated(type, payload, shapeHandlers10[type].run, shapeHandlers10[type].gate)
const rect = (name) => {
  const r = fake.penpot.createRectangle()
  r.name = name
  return r
}

describe('masks (FR-6.4)', () => {
  it('groups the shapes and makes the group a mask, in one undo step', async () => {
    const a = rect('Photo')
    const b = rect('Circle')
    const r = await call(Q.CREATE_MASK, { shapeIds: [a.id, b.id], name: 'Avatar' })
    expect(r.success).toBe(true)
    expect(fake.record(r.payload.groupId)).toMatchObject({ type: 'group', mask: true, name: 'Avatar' })
    expect(r.payload.maskShape.id).toBe(a.id)
    expect(fake.history).toMatchObject({ begun: 1, finished: 1 })
  })

  it('needs two shapes and existing ids', async () => {
    const a = rect('A')
    expect((await call(Q.CREATE_MASK, { shapeIds: [a.id] })).message).toMatch(/at least 2 shapes/)
    expect((await call(Q.CREATE_MASK, { shapeIds: [a.id, 'nope'] })).message).toMatch(/not found on the open page: nope/)
  })

  it('reports a mask Penpot did not apply (FR-1.8)', async () => {
    const a = rect('A')
    const b = rect('B')
    const realGroup = fake.penpot.group
    fake.penpot.group = (shapes) => {
      const g = realGroup(shapes)
      return new Proxy(g, { get: (t, k) => (k === 'makeMask' ? () => {} : t[k]), set: (t, k, v) => { t[k] = v; return true } })
    }
    const r = await call(Q.CREATE_MASK, { shapeIds: [a.id, b.id] })
    expect(r.success).toBe(false)
    expect(r.message).toBe('Penpot did not apply the mask.')
  })

  it('remove-mask turns it back into a group and refuses a plain group', async () => {
    const a = rect('A')
    const b = rect('B')
    const { payload } = await call(Q.CREATE_MASK, { shapeIds: [a.id, b.id] })
    const r = await call(Q.REMOVE_MASK, { groupId: payload.groupId })
    expect(r.success).toBe(true)
    expect(fake.record(payload.groupId).mask).toBe(false)
    expect((await call(Q.REMOVE_MASK, { groupId: payload.groupId })).message).toMatch(/is not a mask/)
    expect((await call(Q.REMOVE_MASK, { groupId: a.id })).message).toMatch(/is not a group/)
  })

  it('refuses shapes on another page (gate, FR-2.7)', async () => {
    beginTurn({})
    const other = fake.shapeOn(fake.pages()[1].id, 'rect', { name: 'Far' })
    const a = rect('A')
    const r = await call(Q.CREATE_MASK, { shapeIds: [a.id, other] })
    expect(r.message).toMatch(/is on page "Page 2"/)
  })
})

describe('flatten-shapes (FR-6.5)', () => {
  it('returns the new path ids', async () => {
    const a = rect('A')
    const b = fake.penpot.createEllipse()
    const r = await call(Q.FLATTEN_SHAPES, { shapeIds: [a.id, b.id] })
    expect(r.success).toBe(true)
    expect(r.payload.pathIds).toHaveLength(2)
    expect(r.payload.pathIds.every((id) => fake.record(id).type === 'path')).toBe(true)
    expect(fake.record(a.id)).toBe(null)
  })
  it('reports a flatten Penpot did not apply', async () => {
    const a = rect('A')
    fake.penpot.flatten = () => []
    expect((await call(Q.FLATTEN_SHAPES, { shapeIds: [a.id] })).message).toBe('Penpot did not apply flattening the shapes.')
  })
})

describe('import-svg (FR-6.6)', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>'

  it('imports, names, places and scales the SVG', async () => {
    const board = fake.penpot.createBoard()
    const r = await call(Q.IMPORT_SVG, { svg, name: 'Logo', parentId: board.id, x: 5, y: 6, width: 50 })
    expect(r.success).toBe(true)
    const rec = fake.record(r.payload.shape.id)
    expect(rec).toMatchObject({ name: 'Logo', x: 5, y: 6, width: 50, height: 50, parentId: board.id })
  })

  it('refuses scripts and external references and writes nothing', async () => {
    const before = fake.calls.filter((c) => c === 'createShapeFromSvg').length
    const r = await call(Q.IMPORT_SVG, { svg: svg.replace('<rect', '<script>x</script><image href="https://x.test/a.png"/><rect'), name: 'Bad' })
    expect(r.success).toBe(false)
    expect(r.message).toMatch(/^The SVG was not imported. Remove a <script> element; links to anything but a local #id/)
    expect(r.payload.problems).toHaveLength(2)
    expect(fake.calls.filter((c) => c === 'createShapeFromSvg').length).toBe(before)
  })

  it('refuses more than 256 KB and never uses createShapeFromSvgWithImages', async () => {
    const big = svg.replace('</svg>', `<desc>${'x'.repeat(256 * 1024)}</desc></svg>`)
    expect((await call(Q.IMPORT_SVG, { svg: big, name: 'Big' })).message).toMatch(/the limit is 256 KB/)
    expect(fake.calls).not.toContain('createShapeFromSvgWithImages')
  })

  it('refuses a pageId that is not the open page (gate, FR-2.6)', async () => {
    const r = await call(Q.IMPORT_SVG, { svg, name: 'X', pageId: fake.pages()[1].id })
    expect(r.message).toMatch(/Page "Page 2" is not open/)
  })
})
