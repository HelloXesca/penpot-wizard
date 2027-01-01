// SRS-40 FR-1, AC-1: `modify-text` leaves a growing box growing.
import { describe, it, expect, afterEach } from 'vitest'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'
import { dispatchClientQuery } from '../dispatch'
import { applyModifyParamsToShape } from '../drawHandlers/helpers'
import { ClientQueryType as T } from '@/types/types'

afterEach(() => { delete globalThis.penpot })

async function modify(growType, propertiesToModify) {
  const fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  const text = fake.penpot.createText('Own style text')
  text.resize(119, 24)
  text.growType = growType
  const reply = await dispatchClientQuery(T.MODIFY_SHAPE, { shapeId: text.id, propertiesToModify })
  expect(reply.success, reply.message).toBe(true)
  return { box: [text.growType, text.width, text.height], reply }
}

const LETTERS = [{ fontSize: '28' }, { fontFamily: 'Inter' }, { characters: 'Much longer words than before' }]

describe('SRS-40 AC-1 modify-text and the box of a text', () => {
  it.each(['auto-width', 'auto-height', 'fixed'])('%s: size, font and words alone leave the box', async (growType) => {
    for (const change of LETTERS) expect((await modify(growType, change)).box).toEqual([growType, 119, 24])
  })

  it.each(['auto-width', 'auto-height'])('%s with a width keeps that width and grows in height', async (growType) => {
    for (const width of [200, 119]) {
      const { box, reply } = await modify(growType, { fontSize: '28', width })
      expect(box).toEqual(['auto-height', width, 24])
      expect(reply.payload.heightNotUsed).toBeUndefined()
    }
  })

  it('auto-width asked for together with a width: the result says what it became', async () => {
    const { box, reply } = await modify('auto-height', { growType: 'auto-width', width: 200 })
    expect(box).toEqual(['auto-height', 200, 24])
    expect(reply.payload.notAutoWidth).toBe(true)
    expect(reply.message).toContain('not auto-width')
  })

  it('a width together with a "fill" layout field: the resize comes first, so the fill stays', async () => {
    const fake = createFakePenpot10()
    globalThis.penpot = fake.penpot
    const board = fake.penpot.createBoard()
    board.addFlexLayout()
    const text = fake.penpot.createText('Own style text')
    board.appendChild(text)
    text.growType = 'auto-height'
    const order = []
    const layout = { set horizontalSizing(v) { order.push(`fill:${v}`) } }
    const seen = new Proxy(fake.penpot.currentPage.getShapeById(text.id), {
      get: (o, k) => (k === 'resize' ? (...a) => { order.push('resize'); o.resize(...a) } : k === 'layoutChild' ? layout : o[k]),
    })
    applyModifyParamsToShape(seen, { width: 200, layoutChild: { horizontalSizing: 'fill' } })
    expect(order).toEqual(['resize', 'fill:fill'])
  })

  it.each(['auto-width', 'auto-height'])('%s with a height does not use it, and says so', async (growType) => {
    const { box, reply } = await modify(growType, { fontSize: '28', height: 34 })
    expect(box).toEqual([growType, 119, 24])
    expect(reply.payload.heightNotUsed).toBe(true)
    expect(reply.message).toContain('The height was not used')
  })

  it.each(['auto-width', 'auto-height'])('%s with both keeps the width', async (growType) => {
    const { box, reply } = await modify(growType, { width: 200, height: 34 })
    expect(box).toEqual(['auto-height', 200, 24])
    expect(reply.payload.heightNotUsed).toBe(true)
  })

  it.each(['auto-width', 'auto-height'])('%s with growType "fixed" is made the size asked for', async (growType) => {
    const { box, reply } = await modify(growType, { growType: 'fixed', width: 200, height: 34 })
    expect(box).toEqual(['fixed', 200, 34])
    expect(reply.payload.heightNotUsed).toBeUndefined()
  })

  it('a fixed box takes the size it is given, and one made growing is not fixed by a height', async () => {
    expect((await modify('fixed', { width: 200 })).box).toEqual(['fixed', 200, 24])
    expect((await modify('fixed', { height: 34 })).box).toEqual(['fixed', 119, 34])
    expect((await modify('fixed', { growType: 'auto-height', height: 34 })).box).toEqual(['auto-height', 119, 24])
  })
})
