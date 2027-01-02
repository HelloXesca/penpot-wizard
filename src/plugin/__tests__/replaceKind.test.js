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

  /** A layer that is the original of a component, two layers down in `part`. */
  const holdMain = (part) => {
    const inner = board(null, { name: 'Logo' })
    const c = fake.penpot.library.local.createComponent([inner])
    const wrap = board(part, { name: 'Wrap' })
    wrap.appendChild(c.mainInstance())
    return c.mainInstance()
  }

  it('AC-12 (FR-5.3): a part that holds a main component at any depth is not replaced, and the preview says why', async () => {
    const c = component()
    const part = card(root())
    const main = holdMain(part)
    const { seen } = await look(payload([part], c))
    expect(seen[0].blocked).toBe('holdsMain')
    const out = await replace([part], c)
    expect(out).toMatchObject({ fixed: [], skipped: [part.id] })
    expect(shape(main.id)).not.toBeNull()
    expect(instancesOf(c)).toEqual([])
  })

  it('AC-12 (FR-3.6): a main moved into the part during the wait leaves the part', async () => {
    const c = component()
    const part = card(root())
    const inner = board(root(), { name: 'Logo', x: 500 })
    const made = fake.penpot.library.local.createComponent([inner])
    fake.penpot.waitForLayoutUpdate = async () => { shape(part.id)?.appendChild(made.mainInstance()) }
    const out = await replace([part], c)
    expect(out.fixed).toEqual([])
    expect(shape(part.id)).not.toBeNull()
    expect(shape(made.mainInstance().id)).not.toBeNull()
    expect(instancesOf(c)).toEqual([])
  })

  it('AC-12 (FR-3.6): a layer of the part made a component during the wait leaves the part', async () => {
    const c = component()
    const part = card(root())
    const photo = child(part, 'Photo')
    fake.penpot.waitForLayoutUpdate = async () => { if (!photo.isComponentInstance()) fake.penpot.library.local.createComponent([photo]) }
    const out = await replace([part], c)
    expect(out.fixed).toEqual([])
    expect(shape(part.id)).not.toBeNull()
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

// review round 1
const child = (s, name) => Array.from(s.children).find((c) => c.name === name)
const names = (holder) => Array.from(holder.children).map((s) => (instanceOf(s) ? `${s.name}*` : s.name))
const instanceOf = (s) => !!s.isComponentCopyInstance?.()
const during = (change) => { fake.penpot.waitForLayoutUpdate = async () => { const f = change; change = () => {}; f() } }
const rect = (holder, name) => {
  const r = fake.penpot.createRectangle()
  r.name = name
  holder.appendChild(r)
  return r
}

describe('SRS-26 AC-3 several parts keep the layer order', () => {
  for (const [kind, flex, countsSelf, backwards] of [['plain', false, false, false], ['flex', true, false, false], ['flex, reverse targets', true, false, true], ['Penpot index rule', false, true, false], ['Penpot index rule, reverse', true, true, true]]) {
    it(`AC-3 (FR-5.3): bulk replace keeps every place (${kind}), with a sibling added during the wait`, async () => {
      fake = createFakePenpot10({ connected: [connected], indexCountsSelf: countsSelf })
      globalThis.penpot = fake.penpot
      const c = component()
      const holder = board(root(), { name: 'Holder', width: 900, height: 900 })
      if (flex) fake.record(holder.id).flex = { dir: 'row' }
      const parts = []
      for (const n of ['x3', 'C', 'x2', 'B', 'x1', 'A', 'z']) {
        if (n.length > 1 || n === 'z') rect(holder, n)
        else parts.push(card(holder, { name: n }))
      }
      const before = Array.from(holder.children).map((s) => s.name)
      during(() => { rect(holder, 'late') })
      expect((await replace(backwards ? parts : parts.reverse(), c)).fixed).toHaveLength(3)
      expect(names(holder).filter((n) => n !== 'late')).toEqual(before.map((n) => (n.length === 1 && n !== 'z' ? `${n}*` : n)))
    })
  }
})

describe('SRS-26 NFR-2 one click', () => {
  it('NFR-2: reads all layers of the page once, after the wait', async () => {
    const c = component()
    const parts = [card(root()), card(root())]
    const p = payload(parts, c)
    const { seen } = await look(p)
    const holder = page()
    const real = holder.findShapes
    let scans = 0
    let waited = 0
    fake.penpot.waitForLayoutUpdate = async () => { waited ||= scans + 1 }
    Object.defineProperty(fake.penpot, 'currentPage', { configurable: true, get: () => new Proxy(holder, { get: (t, k) => (k === 'findShapes' ? (...a) => { scans += 1; return real.apply(t, a) } : t[k]) }) })
    const reply = await dispatchClientQuery(T.APPLY_FIX, { ...p, expects: seen.map((s) => s.expects), asset: { ...p.asset, value: seen[0].mainHash } })
    expect(reply.payload.fixed).toHaveLength(2)
    expect([scans, waited]).toEqual([1, 1])
  })
})

describe('SRS-26 AC-3 what was not read before the removal', () => {
  const edits = {
    shadow: (s) => { s.shadows = [{ style: 'drop-shadow', blur: 4 }] },
    blur: (s) => { s.blur = { value: 4 } },
    exports: (s) => { s.exports = [{ type: 'png' }] },
    'font family': (s) => { Array.from(s.children)[0].fontFamily = 'Other' },
    'text style': (s) => { Array.from(s.children)[0].textDecoration = 'underline' },
    'image id': (s) => { Array.from(s.children)[1].fills = [{ fillImage: { id: 'new' } }] },
    'stroke style': (s) => { s.strokes = [{ strokeColor: '#000000', strokeWidth: 1, strokeStyle: 'dotted' }] },
    'interaction data': (s) => { s.removeInteraction(s.interactions[0]); s.addInteraction('click', { type: 'open-url', url: 'https://b.example' }) },
  }
  for (const [what, edit] of Object.entries(edits)) {
    it(`AC-3 (FR-3.6): a change of ${what} after the preview leaves the part`, async () => {
      const c = component()
      const part = card(root())
      part.addInteraction('click', { type: 'open-url', url: 'https://a.example' })
      expect((await replace([part], c, { before: () => edit(shape(part.id)) })).fixed).toEqual([])
      expect(shape(part.id)).not.toBeNull()
      expect(instancesOf(c)).toEqual([])
    })
  }

  const spoil = {
    'is moved': (copy) => { copy.x += 40 },
    'has another text': (copy) => { child(copy, 'Label').characters = 'Other' },
    'has another picture': (copy) => { child(copy, 'Photo').fills = [] },
    'is renamed': (copy) => { copy.name = 'Other' },
    'loses an interaction': (copy) => { copy.removeInteraction(copy.interactions[0]) },
  }
  for (const [what, change] of Object.entries(spoil)) {
    it(`AC-3 (FR-3.9): when the instance ${what} during the wait the part stays`, async () => {
      const c = component()
      const part = card(root())
      part.addInteraction('click', { type: 'previous-screen' })
      during(() => { change(instancesOf(c)[0]) })
      expect((await replace([part], c)).failed).toEqual([part.id])
      expect(shape(part.id)).not.toBeNull()
      expect(instancesOf(c)).toEqual([])
    })
  }

  it('AC-3 (FR-5.3): flex margins and size limits are kept, and checked', async () => {
    const c = component()
    const holder = board(root(), { width: 600, height: 600 })
    fake.record(holder.id).flex = { dir: 'row' }
    const part = card(holder)
    const kept = { topMargin: 8, leftMargin: 4, marginType: 'multiple', minWidth: 10, maxHeight: 90 }
    Object.assign(part.layoutChild, kept)
    expect((await replace([part], c)).fixed).toHaveLength(1)
    expect(instancesOf(c)[0].layoutChild).toMatchObject(kept)
  })

  it('AC-12 (R-5): a picture is carried by its unique name after a change of structure', async () => {
    const c = component()
    const part = card(root(), { label: 'Mine' })
    rect(part, 'extra')
    await replace([part], c)
    expect(Array.from(instancesOf(c)[0].children).find((s) => s.name === 'Photo').fills[0].fillImage.name).toBe('Mine')
  })

  it('AC-12 (FR-3.4): the preview is told what has no match, what is hidden and which settings differ', async () => {
    const c = component()
    const part = card(root())
    rect(part, 'Extra')
    const hidden = rect(part, 'Secret')
    hidden.hidden = true
    const label = child(part, 'Label')
    label.opacity = 0.5
    label.fontFamily = 'Other'
    part.blendMode = 'multiply'
    part.constraintsHorizontal = 'right'
    child(part, 'Photo').name = 'Picture'
    const { seen } = await look(payload([part], c))
    expect(seen[0].unmatched).toMatchObject({ texts: [], pictures: ['Picture'] })
    expect(seen[0].unmatched.layers).toEqual(['Extra'])
    expect(seen[0].hidden).toEqual(['Secret'])
    expect(seen[0].settings).toEqual(expect.arrayContaining(['blend mode of "Card"', 'constraints of "Card"', 'opacity of "Label"', 'text style of "Label"']))
  })

  it('AC-12 (FR-5.3): a link to the part made after the preview leaves it', async () => {
    const c = component()
    const part = card(root())
    const link = rect(board(root()), 'link')
    const out = await replace([part], c, { before: () => link.addInteraction('click', { type: 'navigate-to', destination: shape(part.id) }) })
    expect(out.skipped).toEqual([part.id])
    expect(shape(part.id)).not.toBeNull()
  })

  it('NFR-1: READ_POINTED reads a long page in steps', async () => {
    const part = card(root())
    for (let i = 0; i < 700; i++) rect(root(), `r${i}`)
    const link = rect(root(), 'link')
    link.addInteraction('click', { type: 'navigate-to', destination: part })
    let from = 0
    const ids = []
    let steps = 0
    while (from !== null && steps < 20) {
      const { payload: p } = await dispatchClientQuery(T.READ_POINTED, { ids: [part.id], from })
      ids.push(...p.ids)
      from = p.next ?? null
      steps += 1
    }
    expect([...new Set(ids)]).toEqual([part.id])
    expect(steps).toBeGreaterThan(1)
  })

  it('NFR-1: two checks at once each read the whole page, also the layers inside boards', async () => {
    const part = card(root())
    const holder = board(root(), { name: 'Holder' })
    rect(holder, 'link').addInteraction('click', { type: 'navigate-to', destination: part })
    for (let i = 0; i < 400; i++) rect(root(), `r${i}`)
    const reader = () => ({ from: 0, ids: [] })
    const both = [reader(), reader()]
    while (both.some((r) => r.from !== null)) {
      for (const r of both.filter((x) => x.from !== null)) {
        const { payload: p } = await dispatchClientQuery(T.READ_POINTED, { ids: [part.id], from: r.from })
        r.ids.push(...p.ids)
        r.from = p.next
      }
    }
    expect(both.map((r) => r.ids)).toEqual([[part.id], [part.id]])
  })
})

// review round 2
describe('SRS-26 AC-3 the read-back is not stricter than what the part holds', () => {
  const flexCard = () => {
    const holder = board(root(), { width: 600, height: 600 })
    fake.record(holder.id).flex = { dir: 'row' }
    return card(holder)
  }
  const after = async (part, c, change) => {
    during(() => { change(instancesOf(c)[0]) })
    return replace([part], c)
  }

  it('AC-3: a picture read back with its default opacity and other keys is the same picture', async () => {
    const c = component()
    const part = card(root())
    child(part, 'Photo').fills = [{ fillImage: { id: 'img', name: 'p' } }]
    const out = await after(part, c, (copy) => { child(copy, 'Photo').fills = [{ fillOpacity: 1, fillImage: { id: 'img', name: 'p', width: 10 } }] })
    expect(out.fixed).toEqual([part.id])
  })

  it('AC-3: a flex part with several children, which Penpot lists in another order without its flag, is replaced', async () => {
    fake = createFakePenpot10({ connected: [connected], reverseChildrenWhenNotNatural: true })
    globalThis.penpot = fake.penpot
    const c = component()
    const part = flexCard()
    expect(part.children.length).toBeGreaterThan(1)
    expect((await replace([part], c)).fixed).toEqual([part.id])
  })

  it('FR-3.6: the selection of the user comes back, without the part that was replaced', async () => {
    const c = component()
    const part = card(root())
    const other = rect(root(), 'Other')
    fake.penpot.selection = [other, part]
    during(() => { fake.penpot.selection = instancesOf(c) })
    expect((await replace([part], c)).fixed).toEqual([part.id])
    expect(fake.penpot.selection.map((s) => s.id)).toEqual([other.id])
  })

  it('AC-3: a flex setting that is unset and one that is the default are the same', async () => {
    const c = component()
    const part = flexCard()
    const out = await after(part, c, (copy) => { Object.assign(copy.layoutChild, { horizontalSizing: 'fix', alignSelf: 'auto', zIndex: 0, leftMargin: 0, maxWidth: null }) })
    expect(out.fixed).toEqual([part.id])
  })

  it('AC-3: a size limit of the component that Penpot does not take off does not stop it, and the preview names it', async () => {
    const c = component()
    const part = flexCard()
    const main = c.mainInstance()
    fake.record(main.id).layoutChild = { maxWidth: 300 }
    const { seen } = await look(payload([part], c))
    expect(seen[0].limits).toEqual(['max width'])
    const out = await after(part, c, (copy) => { copy.layoutChild.maxWidth = 300 })
    expect(out.fixed).toEqual([part.id])
  })

  for (const [what, own, wrong] of [['a margin the part sets', { leftMargin: 8 }, { leftMargin: 0 }], ['absolute', {}, { absolute: true }], ['a sizing the part sets', { horizontalSizing: 'fill' }, { horizontalSizing: 'auto' }], ['a sizing the part leaves at its default', {}, { horizontalSizing: 'fill' }]]) {
    it(`AC-3 (FR-3.9): ${what} that does not hold leaves the part, and the result says which`, async () => {
      const c = component()
      const part = flexCard()
      Object.assign(part.layoutChild, own)
      const out = await after(part, c, (copy) => { Object.assign(copy.layoutChild, wrong) })
      expect(out.failed).toEqual([part.id])
      expect(out.why[part.id]).toBe(`flex ${Object.keys(wrong)[0]}`)
    })
  }

  it('AC-3: an interaction that starts to point at the part during the wait leaves it', async () => {
    const c = component()
    const part = card(root())
    const link = rect(board(root()), 'link')
    during(() => { link.addInteraction('click', { type: 'navigate-to', destination: shape(part.id) }) })
    expect((await replace([part], c)).skipped).toEqual([part.id])
  })

  it('AC-12 (FR-5.3): an own interaction aimed at the part itself is not copied, and the preview says so', async () => {
    const c = component()
    const part = card(root())
    part.addInteraction('click', { type: 'navigate-to', destination: part })
    const { seen } = await look(payload([part], c))
    expect(seen[0].self).toBe(1)
    expect((await replace([part], c)).fixed).toHaveLength(1)
    expect(instancesOf(c)[0].interactions).toHaveLength(0)
  })

  it('AC-12 (FR-3.4): the usual constraints of a parent are not named as a loss, as Penpot gives them to the instance too', async () => {
    const c = component()
    const main = fake.record(c.mainInstance().id)
    const part = card(root())
    const lines = async () => (await look(payload([part], c))).seen[0].settings.filter((t) => t.startsWith('constraints'))
    Object.assign(main, { constraintsHorizontal: null, constraintsVertical: null })
    Object.assign(fake.record(part.id), { constraintsHorizontal: 'left', constraintsVertical: 'top' })
    expect(await lines()).toEqual([])
    Object.assign(main, { constraintsHorizontal: 'left', constraintsVertical: 'top' })
    Object.assign(fake.record(part.id), { constraintsHorizontal: null, constraintsVertical: null })
    expect(await lines()).toEqual([])
    fake.record(part.id).constraintsHorizontal = 'right'
    expect(await lines()).toEqual(['constraints of "Card"'])
    main.constraintsHorizontal = 'right' // the instance does not take them over
    expect(await lines()).toEqual(['constraints of "Card"'])
  })

  it('AC-12 (FR-3.4): a hidden layer the component has too is not a loss; applied tokens that go are named', async () => {
    const main = card(null, { label: 'Name', name: 'Product', x: 900 })
    child(main, 'Photo').hidden = true
    const c = fake.penpot.library.local.createComponent([main])
    const part = card(root())
    child(part, 'Photo').hidden = true
    fake.record(child(part, 'Label').id).tokens = { fill: 'color.text' }
    const { seen } = await look(payload([part], c))
    expect(seen[0].hidden).toEqual([])
    expect(seen[0].settings).toContain('token on fill of "Label"')
  })
})
