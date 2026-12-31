// Penpot reads offsetX and offsetY of a shadow and fills 4 and 4 for what it does not find. The tools
// call them offset-x and offset-y, so the plugin translates them on the way in and on the way out.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../testing/fakePenpot10'
import { setParamsToShape, setParamsToBoard, applyModifyParamsToShape } from '../../drawHandlers/helpers'
import { curateShapeOutput } from '../../utils'
import { modifyRectangleSchema } from '@/types/shapeTypes'

let fake
beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
})
afterEach(() => {
  delete globalThis.penpot
})

const asked = () => [{ style: 'drop-shadow', 'offset-x': 0, 'offset-y': 12, blur: 8 }]
const taken = [{ style: 'drop-shadow', offsetX: 0, offsetY: 12, blur: 8 }]

describe('shadow offsets', () => {
  it('a created shape, board and modified shape carry offsetX and offsetY', () => {
    const r = fake.penpot.createRectangle()
    setParamsToShape(r, { shadows: asked() })
    expect(r.shadows).toEqual(taken)

    const board = fake.penpot.createBoard()
    setParamsToBoard(board, { shadows: asked() })
    expect(board.shadows).toEqual(taken)

    const other = fake.penpot.createRectangle()
    applyModifyParamsToShape(other, { shadows: asked() })
    expect(other.shadows).toEqual(taken)
  })

  it('what a tool returns can be written back with the offsets it had', () => {
    const r = { id: 'r', type: 'rectangle', shadows: [{ style: 'drop-shadow', offsetX: 2, offsetY: 6, blur: 8 }] }
    const read = curateShapeOutput(r)
    expect(read.shadows).toEqual([{ style: 'drop-shadow', offsetX: 2, offsetY: 6, 'offset-x': 2, 'offset-y': 6, blur: 8 }])
    // as it was read, without the schema: both spellings reach Penpot as one
    const direct = fake.penpot.createRectangle()
    setParamsToShape(direct, { shadows: read.shadows })
    expect(direct.shadows).toEqual([{ style: 'drop-shadow', offsetX: 2, offsetY: 6, blur: 8 }])
    const other = fake.penpot.createRectangle()
    const input = modifyRectangleSchema.parse({ shapeId: '11111111-1111-4111-8111-111111111111', propertiesToModify: { shadows: read.shadows } })
    applyModifyParamsToShape(other, { shadows: input.propertiesToModify.shadows })
    expect(other.shadows).toEqual([{ style: 'drop-shadow', offsetX: 2, offsetY: 6, blur: 8 }])
  })
})
