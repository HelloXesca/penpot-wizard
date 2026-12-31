// SRS-26 FR-5.3, FR-3.6, FR-3.9: a drawn part replaced with an instance of its component.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'
import { dispatchClientQuery } from '../dispatch'
import { resetTurnState } from '../api10/turnState'
import { handleTurnChanges, resetTouched } from '../api10/touched'
import { ClientQueryType as T } from '../../types/types'

let fake
let connected
beforeEach(() => {
  connected = { id: 'lib-acme', name: 'Acme DS', components: [] }
  fake = createFakePenpot10({ connected: [connected] })
  globalThis.penpot = fake.penpot
  resetTurnState()
  resetTouched()
})
afterEach(() => { delete globalThis.penpot })

const page = () => fake.penpot.currentPage
const root = () => page().root
const shape = (id) => page().getShapeById(id)
const board = (parent, props = {}) => {
  const b = fake.penpot.createBoard()
  parent?.appendChild(b)
  const { width, height, ...rest } = props
  if (width) b.resize(width, height)
  Object.assign(b, rest)
  return b
}
/** A card with a label and a picture. */
const card = (parent, { label = 'Buy', name = 'Card', x = 0, y = 0 } = {}) => {
  const b = board(parent, { x, y, name, width: 120, height: 40 })
  const t = fake.penpot.createText(label)
  t.name = 'Label'
  b.appendChild(t)
  const r = fake.penpot.createRectangle()
  r.name = 'Photo'
  b.appendChild(r)
  r.fills = [{ fillImage: { name: label } }]
  return b
}
const component = () => {
  const main = card(null, { label: 'Name', name: 'Product', x: 900 })
  return fake.penpot.library.local.createComponent([main])
}
const asset = (c, libraryId = fake.penpot.library.local.id) => ({ type: 'component', id: c.id, libraryId })
const payload = (parts, c, over = {}) => ({
  kind: 'replace-with-component', pageId: page().id, targets: parts.map((p) => ({ type: 'layer', id: p.id })), expects: parts.map(() => []),
  asset: asset(c), args: {}, fromPanel: true, ...over,
})
const look = async (p) => (await dispatchClientQuery(T.CHECK_FIX, p)).payload
/** The preview, then the click with what it read. */
const replace = async (parts, c, { over = {}, before } = {}) => {
  const p = payload(parts, c, over)
  const { seen } = await look(p)
  before?.()
  const reply = await dispatchClientQuery(T.APPLY_FIX, { ...p, expects: seen.map((s) => s?.expects), asset: { ...p.asset, value: seen[0]?.mainHash } })
  return reply.payload
}
const snapshot = (skip = []) => JSON.stringify(Array.from(page().findShapes()).filter((s) => !skip.includes(s.id))
  .map((s) => [s.id, s.parent?.id, s.name, s.characters, s.x, s.y]))
const instancesOf = (c) => Array.from(page().findShapes()).filter((s) => s.parent?.id !== undefined && s.component?.()?.id === c.id && !s.isComponentMainInstance())

describe('SRS-26 AC-12 replace with a component', () => {
  for (const [kind, set] of [['plain board', () => {}], ['flex column', (p) => { fake.record(p.id).flex = { dir: 'column' } }]]) {
    it(`AC-12 (FR-5.3): text, image fill, place, order, name and the part's own interactions are kept in a ${kind}`, async () => {
      const c = component()
      const holder = board(root(), { name: 'Holder', width: 600, height: 600 })
      set(holder)
      const first = fake.penpot.createRectangle()
      holder.appendChild(first)
      const part = card(holder, { label: 'Order now', name: 'Card 3', x: 20, y: 30 })
      const last = fake.penpot.createEllipse()
      holder.appendChild(last)
      part.addInteraction('click', { type: 'previous-screen' })
      if (holder.flex) part.layoutChild.horizontalSizing = 'fill'
      const order = Array.from(holder.children).map((s) => s.name)
      const id = part.id
      const out = await replace([part], c)
      expect(out).toMatchObject({ fixed: [id], skipped: [], failed: [] })
      expect(shape(id)).toBeNull()
      const [copy] = instancesOf(c)
      expect(Array.from(holder.children).map((s) => s.name)).toEqual(order)
      expect(copy.name).toBe('Card 3')
      expect(copy.interactions).toHaveLength(1)
      const [label, photo] = ['Label', 'Photo'].map((n) => Array.from(copy.children).find((s) => s.name === n))
      expect(label.characters).toBe('Order now')
      expect(photo.fills[0].fillImage.name).toBe('Order now')
      if (holder.flex) expect(copy.layoutChild.horizontalSizing).toBe('fill')
      else expect([copy.x, copy.y]).toEqual([20, 30])
    })
  }

  it('AC-12: a component of a connected library is placed', async () => {
    const c = component()
    connected.components.push(c)
    const part = card(root())
    expect((await replace([part], c, { over: { asset: asset(c, 'lib-acme') } })).fixed).toHaveLength(1)
  })

  it('AC-12 (FR-5.3): a part in a grid, a locked, a rotated and a flipped part are skipped and nothing is placed', async () => {
    const c = component()
    const grid = board(root(), { name: 'Grid' })
    fake.record(grid.id).grid = {}
    const parts = [card(grid), card(root(), {}), card(root(), {}), card(root(), {})]
    parts[1].blocked = true
    parts[2].rotation = 10
    parts[3].flipX = true
    const out = await replace(parts, c)
    expect(out.skipped).toHaveLength(4)
    expect(instancesOf(c)).toEqual([])
  })

  it('AC-12: a part that is itself a main component is skipped and keeps its component', async () => {
    const c = component()
    const main = card(root())
    fake.penpot.library.local.createComponent([main])
    expect((await replace([main], c)).skipped).toEqual([main.id])
    expect(shape(main.id)).not.toBeNull()
    expect(instancesOf(c)).toEqual([])
  })

  it('AC-12 (R-5): after a change of structure, texts are matched by unique layer name', async () => {
    const c = component()
    const part = card(root(), { label: 'Kept' })
    part.appendChild(fake.penpot.createRectangle())
    await replace([part], c)
    const [copy] = instancesOf(c)
    expect(Array.from(copy.children).find((s) => s.name === 'Label').characters).toBe('Kept')
  })
})

describe('SRS-26 AC-3 nothing is lost', () => {
  const during = (change) => { fake.penpot.waitForLayoutUpdate = async () => { const f = change; change = () => {}; f() } }

  it('AC-3 (FR-3.6): an edit of the part during the wait is respected and the placed instance is removed', async () => {
    const c = component()
    const part = card(root())
    const id = part.id
    during(() => { Array.from(shape(id).children)[0].characters = 'Edited' })
    expect((await replace([part], c)).skipped).toEqual([id])
    expect(instancesOf(c)).toEqual([])
    expect(shape(id)).not.toBeNull()
  })

  it('AC-3 (U-8): in a plain board a move during the wait stops it, in a flex parent the new size of the old part does not', async () => {
    const c = component()
    const plain = card(root())
    during(() => { shape(plain.id).x = 77 })
    expect((await replace([plain], c)).skipped).toEqual([plain.id])
    const holder = board(root())
    fake.record(holder.id).flex = { dir: 'row' }
    const part = card(holder)
    during(() => { shape(part.id).resize(60, 40) })
    expect((await replace([part], c)).fixed).toEqual([part.id])
  })

  it('AC-3: a part the user deleted during the wait: the instance goes too, and the part is not put back', async () => {
    const c = component()
    const part = card(root())
    const id = part.id
    during(() => { shape(id).remove() })
    expect((await replace([part], c)).skipped).toEqual([id])
    expect(shape(id)).toBeNull()
    expect(instancesOf(c)).toEqual([])
  })

  for (const step of ['component.instance', 'set:x', 'set:name', 'set:characters', 'shape.addInteraction', 'shape.remove']) {
    it(`AC-3 (FR-3.9): a failure at ${step} leaves the part and no instance`, async () => {
      const c = component()
      const part = card(root())
      part.addInteraction('click', { type: 'previous-screen' })
      const id = part.id
      const skip = () => Array.from(page().findShapes()).length
      const count = skip()
      let failed = false
      fake.control.failOn = (n) => n === step && !failed && (failed = true)
      const out = await replace([part], c)
      expect(failed).toBe(true)
      expect(out.fixed).toEqual([])
      expect(shape(id)).not.toBeNull()
      expect(skip()).toBe(count)
      expect(fake.history.open).toBe(0)
    })
  }

  it('AC-3: an interaction added to the part after the preview skips it', async () => {
    const c = component()
    const part = card(root())
    const p = payload([part], c)
    const { seen } = await look(p)
    part.addInteraction('click', { type: 'previous-screen' })
    const out = (await dispatchClientQuery(T.APPLY_FIX, { ...p, expects: seen.map((x) => x.expects) })).payload
    expect(out.skipped).toEqual([part.id])
    expect(instancesOf(c)).toEqual([])
  })

  it('AC-3: a component whose main changed since the preview changes nothing; a deleted one says it is gone', async () => {
    const c = component()
    const part = card(root())
    const main = c.mainInstance()
    expect((await replace([part], c, { before: () => { Array.from(main.children)[0].characters = 'New' } })).reason).toBe('asset-changed')
    expect(instancesOf(c)).toEqual([])
    c.remove()
    expect((await look(payload([part], c))).reason).toBe('asset-gone')
    expect(shape(part.id)).not.toBeNull()
  })

  it('AC-3 (FR-3.5): layers not named never change', async () => {
    const c = component()
    const parts = [card(root(), { x: 10 })]
    card(root(), { x: 200, name: 'Other' })
    const skip = [parts[0].id, ...Array.from(parts[0].children).map((s) => s.id)]
    const before = snapshot(skip)
    await replace(parts, c)
    const [copy] = instancesOf(c)
    expect(snapshot([...skip, copy.id, ...Array.from(copy.children).map((s) => s.id)])).toBe(before)
  })
})

describe('SRS-26 AC-4 one undo step', () => {
  it('AC-4 (FR-3.8): 1, 2 and 20 replacements are one undo block; 21 are refused', async () => {
    const c = component()
    for (const n of [1, 2, 20]) {
      const begun = fake.history.begun
      const parts = Array.from({ length: n }, (_, i) => card(root(), { y: i * 50 }))
      expect((await replace(parts, c)).fixed).toHaveLength(n)
      expect(fake.history.begun).toBe(begun + 1)
      expect(fake.history.open).toBe(0)
    }
    const many = Array.from({ length: 21 }, () => card(root()))
    expect((await look(payload(many, c))).reason).toBe('bad')
  })

  it('AC-6: the layers of a replacement are not in the turn record', async () => {
    const c = component()
    await replace([card(root())], c)
    expect(handleTurnChanges().payload.changedIds).toEqual([])
    expect(handleTurnChanges().payload.createdIds).toEqual([])
  })
})

describe('SRS-26 what the preview and the check are told', () => {
  it('AC-12 (FR-5.3, U-6): a part an interaction elsewhere points at, and a top board with comments, say so', async () => {
    const c = component()
    const part = card(root())
    const free = card(root())
    const other = board(root())
    const link = fake.penpot.createRectangle()
    other.appendChild(link)
    link.addInteraction('click', { type: 'navigate-to', destination: part })
    await page().addCommentThread('note', { x: 0, y: 0 })
    fake.penpot.currentPage.findCommentThreads = async () => [{ seqNumber: 1, board: { id: part.id } }]
    const { seen } = await look(payload([part, free], c))
    expect(seen[0]).toMatchObject({ pointedAt: true, topBoard: true, comments: 1 })
    expect(seen[1]).toMatchObject({ pointedAt: false, comments: 0 })
    const r = await dispatchClientQuery(T.READ_POINTED, { ids: [part.id, free.id, 'gone'] })
    expect(r.payload.ids).toEqual([part.id])
  })
})
