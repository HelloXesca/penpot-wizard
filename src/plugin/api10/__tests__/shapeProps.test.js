import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../testing/fakePenpot10'
import { setParamsToShape, applyModifyParamsToShape, resolveLibraryColors } from '../../drawHandlers/helpers'
import { curateShapeOutput } from '../../utils'
import {
  createRectangleSchema, createTextSchema, createBoardSchema, createPathSchema, modifyRectangleSchema,
  modifyBoardSchema, groupShapesSchema, createBooleanSchema, cloneShapeSchema, modifyTextRangeSchema,
  INPUT_ONLY_SHAPE_KEYS,
} from '@/types/shapeTypes'
import { removableProperties } from '@/types/shapeTypesSupport'

let fake
let brand
beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  brand = fake.penpot.library.local.createColor()
  brand.name = 'Brand'
  brand.color = '#3366FF'
})
afterEach(() => {
  delete globalThis.penpot
})

describe('library colours on fills, strokes and shadows (FR-3.4)', () => {
  it('writes fills with asFill() so the shape stays linked, keeping the given opacity', () => {
    const r = fake.penpot.createRectangle()
    setParamsToShape(r, { fills: [{ libraryColorId: brand.id, fillOpacity: 0.5 }] })
    expect(fake.record(r.id).fills).toEqual([{ fillColor: '#3366FF', fillOpacity: 0.5, fillColorRefId: brand.id, fillColorRefFile: 'file-1' }])
  })

  it('links strokes with asStroke() and keeps the stroke width', () => {
    const r = fake.penpot.createRectangle()
    setParamsToShape(r, { strokes: [{ libraryColorId: brand.id, strokeWidth: 3 }] })
    expect(fake.record(r.id).strokes[0]).toMatchObject({ strokeColor: '#3366FF', strokeColorRefId: brand.id, strokeWidth: 3 })
  })

  it('links a shadow colour by id and file', () => {
    const { params } = resolveLibraryColors({ shadows: [{ style: 'drop-shadow', blur: 4, color: { libraryColorId: brand.id, opacity: 0.2 } }] })
    expect(params.shadows[0].color).toMatchObject({ id: brand.id, fileId: 'file-1', color: '#3366FF', opacity: 0.2 })
    expect(params.shadows[0].color.libraryColorId).toBeUndefined()
  })

  it('refuses an unknown colour and a library that is not connected', () => {
    const r = fake.penpot.createRectangle()
    expect(() => setParamsToShape(r, { fills: [{ libraryColorId: 'nope' }] })).toThrow(/Library colour nope not found/)
    expect(() => setParamsToShape(r, { fills: [{ libraryColorId: brand.id, libraryId: 'lib-x' }] })).toThrow(/Library lib-x is not connected/)
  })

  it('reports a link Penpot did not keep (FR-1.8)', () => {
    const r = fake.penpot.createRectangle()
    const dropsLinks = new Proxy(r, {
      get: (t, k) => (k === 'fills' ? t.fills.map(({ fillColorRefId: _x, ...f }) => f) : t[k]),
      set: (t, k, v) => { t[k] = v; return true },
    })
    expect(() => setParamsToShape(dropsLinks, { fills: [{ libraryColorId: brand.id }] })).toThrow(/Penpot did not apply the link to library colour/)
  })
})

describe('typographies and font variants on texts (FR-3.6, FR-6.3)', () => {
  it('applies a library typography first, then the given properties', () => {
    const typo = fake.penpot.library.local.createTypography()
    typo.fontFamily = 'Inter'
    typo.fontSize = '24'
    const t = fake.penpot.createText('Hello')
    setParamsToShape(t, { typographyId: typo.id, fontSize: 30 })
    expect(fake.record(t.id)).toMatchObject({ typographyRefId: typo.id, fontFamily: 'Inter', fontSize: 30 })
    expect(fake.record(t.id).typographyId).toBeUndefined()
  })

  it('links a style of a connected library under that library (FR-3.6)', () => {
    fake = createFakePenpot10({ connected: [{ id: 'lib-type', name: 'Type', typographies: [{ id: 'body', fontFamily: 'Inter', fontSize: '16' }] }] })
    globalThis.penpot = fake.penpot
    const t = fake.penpot.createText('Hello')
    setParamsToShape(t, { typographyId: 'body', libraryId: 'lib-type' })
    expect(fake.record(t.id)).toMatchObject({ typographyRefId: 'body', typographyRefFile: 'lib-type' })
  })

  it('refuses typographyId on a shape that is not a text', () => {
    const typo = fake.penpot.library.local.createTypography()
    expect(() => setParamsToShape(fake.penpot.createRectangle(), { typographyId: typo.id })).toThrow(/only applies to text/)
  })

  it('picks the font variant matching fontWeight and fontStyle', () => {
    const t = fake.penpot.createText('Hi')
    setParamsToShape(t, { fontFamily: 'Inter', fontWeight: 700, fontStyle: 'italic' })
    expect(fake.record(t.id).fontVariantId).toBe('700italic')
  })

  it('refuses a weight the font does not have, listing the variants', () => {
    const t = fake.penpot.createText('Hi')
    expect(() => setParamsToShape(t, { fontFamily: 'Roboto', fontWeight: 300 })).toThrow(/Font "Roboto" has no 300 normal variant. Available: 400 normal/)
  })

  it('keeps a given fontVariantId as it is', () => {
    const t = fake.penpot.createText('Hi')
    setParamsToShape(t, { fontFamily: 'Inter', fontWeight: 700, fontVariantId: 'custom' })
    expect(fake.record(t.id).fontVariantId).toBe('custom')
  })
})

describe('new properties (FR-6.1, FR-6.2, FR-6.8)', () => {
  it('sets visibility, lock, constraints, background blur, exports, guides and showInViewMode', () => {
    const b = fake.penpot.createBoard()
    const guides = [{ type: 'column', display: true, params: { color: { color: '#FF0000', opacity: 0.1 }, size: 12, gutter: 16, margin: 24, type: 'stretch' } }]
    applyModifyParamsToShape(b, {
      visible: false, blocked: true, proportionLock: true, constraintsHorizontal: 'leftright', constraintsVertical: 'scale',
      fixedWhenScrolling: true, backgroundBlur: { value: 8 }, exports: [{ type: 'png', scale: 2 }], guides, showInViewMode: false,
    })
    expect(fake.record(b.id)).toMatchObject({
      visible: false, blocked: true, proportionLock: true, constraintsHorizontal: 'leftright', constraintsVertical: 'scale',
      fixedWhenScrolling: true, backgroundBlur: { value: 8 }, exports: [{ type: 'png', scale: 2 }], guides, showInViewMode: false,
    })
  })

  it('propertiesToRemove clears backgroundBlur, exports and guides', () => {
    const b = fake.penpot.createBoard()
    applyModifyParamsToShape(b, { exports: [{ type: 'svg' }], guides: [{ type: 'square', display: true, params: { color: { color: '#000000', opacity: 1 }, size: 8 } }] })
    applyModifyParamsToShape(b, {}, ['exports', 'guides', 'backgroundBlur'])
    expect(fake.record(b.id)).toMatchObject({ exports: [], guides: [] })
    expect(removableProperties).toEqual(expect.arrayContaining(['backgroundBlur', 'exports', 'guides']))
  })

  it('never writes pageId, typographyId or libraryId to a shape', () => {
    const r = fake.penpot.createRectangle()
    expect(() => setParamsToShape(r, { pageId: 'p', libraryId: 'l', name: 'X' })).not.toThrow()
    expect(fake.record(r.id).name).toBe('X')
  })

  it('get-shape output has the new properties, ruler guides of boards and no input-only keys', () => {
    const view = {
      id: 'b1', type: 'board', name: 'B', visible: false, blocked: true, exports: [{ type: 'pdf' }], showInViewMode: true,
      guides: [], fixedWhenScrolling: false, constraintsHorizontal: 'left', backgroundBlur: { value: 2 }, interactions: [],
      rulerGuides: [{ orientation: 'vertical', position: 40, board: {} }], pageId: 'x', libraryId: 'y',
    }
    const out = curateShapeOutput(view)
    expect(out).toMatchObject({ visible: false, blocked: true, exports: [{ type: 'pdf' }], showInViewMode: true, fixedWhenScrolling: false, constraintsHorizontal: 'left', backgroundBlur: { value: 2 } })
    expect(out.rulerGuides).toEqual([{ orientation: 'vertical', position: 40 }])
    expect(out.pageId).toBeUndefined()
    expect(out.libraryId).toBeUndefined()
    expect(out.interactions).toBeUndefined()
  })
})

describe('schemas (FR-2.6, FR-6)', () => {
  it('tools that create shapes or take parentId accept an optional pageId', () => {
    const schemas = [createRectangleSchema, createTextSchema, createBoardSchema, createPathSchema, groupShapesSchema, cloneShapeSchema, createBooleanSchema, modifyRectangleSchema]
    for (const schema of schemas) {
      expect(schema.shape.pageId).toBeDefined()
      expect(schema.shape.pageId.safeParse(undefined).success).toBe(true)
    }
    expect(INPUT_ONLY_SHAPE_KEYS).toEqual(['pageId', 'typographyId', 'libraryId'])
  })

  it('validates fills with libraryColorId, guides, exports and backgroundBlur', () => {
    expect(createRectangleSchema.safeParse({ fills: [{ libraryColorId: 'c1', libraryId: 'l1' }] }).success).toBe(true)
    expect(createRectangleSchema.safeParse({ exports: [{ type: 'gif' }] }).success).toBe(false)
    expect(createRectangleSchema.safeParse({ exports: [{ type: 'png', scale: 8 }] }).success).toBe(false)
    expect(modifyBoardSchema.safeParse({ shapeId: '0b8c2a7e-55c1-4b3c-9d1e-2f3a4b5c6d7e', propertiesToModify: { guides: [{ type: 'row', params: { color: { color: '#000', opacity: 1 } } }] } }).success).toBe(true)
    expect(modifyBoardSchema.safeParse({ shapeId: '0b8c2a7e-55c1-4b3c-9d1e-2f3a4b5c6d7e', propertiesToRemove: ['guides', 'exports', 'backgroundBlur'] }).success).toBe(true)
  })

  it('text ranges do not take typographyId (apply-typography does that)', () => {
    const r = modifyTextRangeSchema.parse({ shapeId: '0b8c2a7e-55c1-4b3c-9d1e-2f3a4b5c6d7e', start: 0, end: 1, props: { typographyId: 'x', fontVariantId: '700' } })
    expect(r.props.fontVariantId).toBe('700')
    expect(r.props.typographyId).toBeUndefined()
  })
})
