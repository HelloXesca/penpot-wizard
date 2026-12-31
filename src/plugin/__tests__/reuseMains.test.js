// SRS-26 FR-1.10, NFR-1, U-1: the mains are read in short steps.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'
import { dispatchClientQuery } from '../dispatch'
import { handleReadMains } from '../reuseMains'
import { ClientQueryType as T } from '../../types/types'

let fake
let connected
beforeEach(() => {
  connected = { id: 'lib-acme', name: 'Acme DS', components: [] }
  fake = createFakePenpot10({ connected: [connected] })
  globalThis.penpot = fake.penpot
})
afterEach(() => { delete globalThis.penpot; vi.restoreAllMocks() })

const component = (name, kids = 1) => {
  const board = fake.penpot.createBoard()
  board.name = name
  for (let i = 0; i < kids; i += 1) board.appendChild(fake.penpot.createRectangle())
  return fake.penpot.library.local.createComponent([board])
}
const steps = (libraryId, workMs) => {
  const items = []
  let from = 0
  let n = 0
  do {
    const r = handleReadMains({ libraryId, from, workMs }).payload
    items.push(...r.items)
    from = r.next
    n += 1
  } while (from !== null)
  return { items, n }
}

describe('SRS-26 reading mains', () => {
  it('FR-1.10: every component of a library is read once over the steps, variants one by one', () => {
    component('A')
    const b = component('B')
    b.transformInVariant()
    b.addVariant()
    const { items } = steps(null, 0)
    expect(items.map((i) => i.id)).toEqual(expect.arrayContaining([b.id]))
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length)
    expect(items).toHaveLength(3)
    expect(items.filter((i) => i.set)).toHaveLength(2)
    expect(items[0].tree.children).toHaveLength(1)
  })

  it('NFR-1: a step stops when its time is used and reads at least one main', () => {
    component('A')
    component('B')
    component('C')
    let clock = 0
    vi.spyOn(Date, 'now').mockImplementation(() => (clock += 10))
    expect(steps(null, 0).n).toBe(3)
    expect(steps(null, 12).n).toBeGreaterThan(1)
    vi.spyOn(Date, 'now').mockImplementation(() => 0)
    expect(steps(null, 12).n).toBe(1)
  })

  it('U-1: a component without a main is told so and stops nothing', () => {
    connected.components.push({ id: 'x', name: 'New', path: '', mainInstance: () => null }, { id: 'y', name: 'Broken', path: '', mainInstance: () => { throw new Error('no') } })
    const { items } = steps('lib-acme')
    expect(items.map((i) => i.noMain)).toEqual([true, true])
  })

  it('FR-1.5: a main of more than 60 layers is not read further', () => {
    component('Small', 59)
    component('Big', 60)
    const { items } = steps(null)
    expect(items[0].tree.children).toHaveLength(59)
    expect(items[1]).toMatchObject({ big: true })
    expect(items[1].tree).toBeUndefined()
  })

  it('U-1: the open file is not among the connected libraries, and an unknown library says so', async () => {
    component('A')
    const r = await dispatchClientQuery(T.READ_MAINS, { libraryId: 'gone' })
    expect(r.payload.reason).toBe('library-gone')
    expect((await dispatchClientQuery(T.READ_MAINS, { libraryId: fake.penpot.library.local.id })).payload.items).toHaveLength(1)
  })

  it('FR-1.10: nothing is written', () => {
    component('A')
    const before = fake.calls.length
    steps(null, 0)
    expect(fake.calls.slice(before)).toEqual([])
  })
})
