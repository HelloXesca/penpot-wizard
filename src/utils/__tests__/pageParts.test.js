// SRS-37 AC-15, FR-13.1 to 13.3: a page read in parts.
import { describe, it, expect, vi } from 'vitest'
import { z } from 'zod'
import { cutPage, pageTool, PAGE_READ_LIMIT } from '../pageParts'
import { Fill, Stroke } from '@/types/shapeTypesSupport'
import { toolsComponents } from '@/assets/tools/toolsComponents'
import { initializeTools, getToolById } from '@/stores/toolsStore'
import { scriptableTools } from '@/assets/tools/scriptableTools'
import { sendMessageToPlugin } from '@/utils/pluginUtils'
import { handleGetPage } from '@/plugin/api10/pages'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'

// the import cycle agentsStore, agentsTools, streaming, tools store does not resolve in a test
vi.mock('@/utils/streamingMessageUtils', () => ({}))
vi.mock('@/utils/agentUtils', () => ({ queryAgent: vi.fn() }))
vi.mock('@/utils/pluginUtils', async (original) => ({ ...(await original()), sendMessageToPlugin: vi.fn() }))

const layer = (i, extra = {}) => ({ id: `s${i}`, type: 'rectangle', name: `layer ${i}`, x: i, y: 0, width: 10, height: 10, ...extra })
const board = (i, extra = {}) => layer(i, { id: `b${i}`, type: 'board', name: `screen ${i}`, ...extra })
const many = (n, make = layer) => Array.from({ length: n }, (_, i) => make(i))
const result = ({ shapes = [], components = [], colors, ...rest }) => ({
  success: true,
  message: 'Current page successfully retrieved',
  payload: { name: 'Page 1', id: 'p1', shapes, components, ...(colors ? { colors } : {}), flows: [], ...rest },
})

/** Every part, from the first to the last; each is checked against the limit. */
function readAll(input, args = {}, limit = PAGE_READ_LIMIT) {
  const parts = []
  let from = 1
  for (let n = 0; n < 10000; n += 1) {
    const part = cutPage(input, { ...args, from }, limit)
    expect(JSON.stringify(part).length).toBeLessThanOrEqual(limit)
    parts.push(part.payload)
    if (!part.payload.next) return parts
    expect(part.payload.next).toBeGreaterThan(from)
    from = part.payload.next
  }
  throw new Error('no end')
}
/** The layers of a list with those under them. */
const flat = (list = []) => list.flatMap((s) => [s, ...flat(s.children)])
const ids = (parts) => parts.flatMap((p) => [
  ...flat(p.shapes).map((s) => s.id),
  ...p.components.filter((c) => !c.continued).map((c) => c.id),
  ...p.components.flatMap((c) => flat(c.shapes).map((s) => s.id)),
  ...(p.colors ?? []).map((c) => c.id),
])
const once = (list, wanted) => {
  expect(list).toHaveLength(wanted.length)
  expect([...list].sort()).toEqual([...wanted].sort())
}

describe('cutPage', () => {
  it('a page that fits comes whole, and nothing says that it was cut', () => {
    const out = cutPage(result({ shapes: many(3) }))
    expect(out.message).toBe('Current page successfully retrieved')
    expect(flat(out.payload.shapes)).toHaveLength(3)
    for (const key of ['truncated', 'next', 'totalLayers', 'end']) expect(out.payload).not.toHaveProperty(key)
  })

  it('2,000 layers: parts within the limit, each layer once, the total and the next part said', () => {
    const shapes = [...many(2000), board(1), board(2, { parentId: 'b1' })]
    const parts = readAll(result({ shapes }))
    once(ids(parts), shapes.map((s) => s.id))
    expect(parts[0]).toMatchObject({ truncated: true, totalLayers: 2002 })
    expect(parts[0].hint).toContain('boardId')
    expect(parts[0].shapes[0].id).toBe('b1') // the screens first
    expect(parts.at(-1).truncated).toBeUndefined()
  })

  it('a component of 2,000 layers, and one whose main is on the page', () => {
    const big = many(2000, (i) => layer(i, { id: `c${i}` }))
    const shapes = [board(1), layer(1, { parentId: 'b1' })]
    const components = [
      { id: 'big', name: 'Big', path: '', shapes: big },
      { id: 'here', name: 'Here', path: '', shapes },
    ]
    const parts = readAll(result({ shapes, components }))
    once(ids(parts), ['b1', 's1', 'big', 'here', ...big.map((s) => s.id)])
    expect(parts.flatMap((p) => p.components).find((c) => c.id === 'here')).toMatchObject({ onPage: true, mainId: 'b1' })
    expect(parts[0].totalLayers).toBe(2002)
  })

  it('500 colours', () => {
    const colors = many(500, (i) => ({ id: `col${i}`, name: `Colour ${i}`, path: 'Brand', color: '#000000', opacity: 1 }))
    once(ids(readAll(result({ colors }))), colors.map((c) => c.id))
  })

  it('a text of 30,000 characters is given short, and says how to read it', () => {
    const shapes = [layer(1), layer(2, { type: 'text', characters: 'x'.repeat(30000), name: 'n'.repeat(500) }), layer(3)]
    const parts = readAll(result({ shapes }))
    once(ids(parts), ['s1', 's2', 's3'])
    const short = parts.flatMap((p) => flat(p.shapes)).find((s) => s.id === 's2')
    expect(short).toMatchObject({ short: true, type: 'text', box: [2, 0, 10, 10] })
    expect(short.name).toHaveLength(80)
    expect(parts[0].hint ?? parts.at(-1).hint).toContain('get-shape')
  })

  it('boardId gives that board and what is under it, and refuses one that is not there', () => {
    const shapes = [board(1), layer(1, { parentId: 'b1' }), layer(2, { parentId: 's1' }), board(2), layer(3, { parentId: 'b2' })]
    const input = result({ shapes, components: [{ id: 'c', name: 'C', shapes: [] }], colors: [{ id: 'k' }] })
    once(ids(readAll(input, { boardId: 'b1' })), ['b1', 's1', 's2'])
    expect(cutPage(input, { boardId: 'nope' })).toMatchObject({ success: false })
  })

  it('too many flows to list are counted', () => {
    const flows = many(600, (i) => ({ name: `flow ${i}`, startingBoardId: `board-number-${i}` }))
    const parts = readAll(result({ shapes: many(1000), flows }))
    expect(parts[0]).toMatchObject({ flows: [], flowsLeftOut: 600 })
    expect(parts[0].leftOutNote).toContain('in a script')
  })

  it('from past the end says so, and is not an empty page', () => {
    const out = cutPage(result({ shapes: many(3) }), { from: 9 })
    expect(out.message).toContain('there are 3 entries')
    expect(out.payload).toMatchObject({ totalEntries: 3 })
    expect(out.payload.shapes).toBeUndefined()
  })

  it('200 random pages: never twice, nothing lost, never over', () => {
    let seed = 7
    const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n
    for (let page = 0; page < 200; page += 1) {
      const limit = 3000 + rnd(2000) // the notes of a part alone take about 1,500
      const text = () => 'x'.repeat(rnd(10) ? rnd(200) : rnd(2 * limit))
      const shapes = many(rnd(40), (i) => (rnd(5) ? layer(i, { characters: text() }) : board(i)))
      const components = many(rnd(4), (c) => ({ id: `c${c}`, name: text().slice(0, 100), annotation: text(), shapes: many(rnd(15), (i) => layer(i, { id: `c${c}-${i}`, characters: text() })) }))
      const colors = many(rnd(20), (i) => ({ id: `k${i}`, name: 'k', path: text(), color: '#fff' }))
      const parts = readAll(result({ shapes, components, colors }), {}, limit)
      once(ids(parts), [...shapes, ...components, ...components.flatMap((c) => c.shapes), ...colors].map((x) => x.id))
    }
  })
})

// the fields of a layer as the plugin gives them, from a read in Penpot
const NOTHING = { fillColorGradient: null, fillColorRefFile: null, fillColorRefId: null, fillImage: null }
const read = (i, type, extra = {}) => ({
  id: `a2bfa657-513f-80b8-8009-2fcb${String(i).padStart(8, '0')}`, type, parentId: '00000000-0000-0000-0000-000000000000', name: `Recipient label ${i}`, parentIndex: i,
  x: 1015.6666666666, y: 179, width: 56, height: 18, borderRadius: null, borderRadiusTopLeft: null, borderRadiusTopRight: null, borderRadiusBottomRight: null, borderRadiusBottomLeft: null,
  opacity: null, blendMode: 'normal', shadows: [], blur: null, parentX: 115, parentY: 179, flipX: false, flipY: false, rotation: 0,
  fills: [{ fillColor: '#a8b2cc', fillOpacity: 1, ...NOTHING }], strokes: [], layoutChild: null, layoutCell: null, tokens: {}, visible: true, blocked: false,
  proportionLock: false, constraintsHorizontal: 'left', constraintsVertical: 'top', fixedWhenScrolling: false, backgroundBlur: null, exports: [],
  ...(type === 'text' ? { characters: 'Sam Rivera', growType: 'fixed', fontFamily: 'Inter', fontSize: '11', fontWeight: '500', fontStyle: 'normal', lineHeight: '1.2', letterSpacing: '0', textTransform: 'none', textDecoration: 'none', direction: 'ltr', align: 'left', verticalAlign: 'top', fontVariantId: '500' } : {}),
  ...(type === 'path' ? { content: `M${'280.6666564941406,798.25C281.5833435058594,794.5833129882812,'.repeat(3)}Z`, fills: [] } : {}),
  ...extra,
})
const screenOf = (n) => {
  const top = read(0, 'board', { name: 'Home', x: 0, y: 0, width: 390, height: 844, showInViewMode: true, clipContent: true, flex: null })
  const cards = many(8, (i) => read(i + 1, 'board', { parentId: top.id }))
  const rest = many(n - 9, (i) => read(i + 9, ['text', 'text', 'rectangle', 'path'][i % 4], { parentId: cards[i % 8].id }))
  return [top, ...cards, ...rest]
}

describe('a layer as it goes to a model', () => {
  it('a screen of 130 layers fits one result', () => {
    const shapes = screenOf(130)
    const out = cutPage(result({ shapes }))
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(PAGE_READ_LIMIT)
    expect(out.payload).not.toHaveProperty('next')
    once(flat(out.payload.shapes).map((s) => s.id), shapes.map((s) => s.id))
  })

  it('says what it leaves out, and nests each layer under its parent, back to front', () => {
    const shapes = [read(1, 'board'), read(3, 'text', { parentId: read(1).id }), read(2, 'rectangle', { parentId: read(1).id })]
    const { payload } = cutPage(result({ shapes }))
    expect(payload.omitted).toContain('Never write a value only because it is not listed')
    const [top] = payload.shapes
    expect(top.children.map((s) => s.type)).toEqual(['rectangle', undefined]) // characters say it is a text
    expect(top.children[1]).toEqual({ id: read(3).id, name: 'Recipient label 3', box: [1015.67, 179, 56, 18], fill: '#a8b2cc', characters: 'Sam Rivera', font: 'Inter 500 11' })
  })

  it('says the order of layers that are not under "children": at the top and where a group is cut', () => {
    const loose = cutPage(result({ shapes: [read(4, 'rectangle'), read(1, 'rectangle')] })).payload.shapes
    expect(loose.map((s) => s.parentIndex)).toEqual([4, 1])
    const group = read(0, 'group')
    const shapes = [group, ...many(200, (i) => read(i + 1, 'text', { parentId: group.id, parentIndex: i }))]
    const first = cutPage(result({ shapes }))
    expect(first.payload.shapes[0].children[0]).not.toHaveProperty('parentIndex')
    const next = cutPage(result({ shapes }), { from: first.payload.next }).payload.shapes
    expect(next[0]).toMatchObject({ parentId: group.id, parentIndex: first.payload.next - 2 })
  })

  it('leaves corners and sides out only all four together', () => {
    const corners = { borderRadius: 8, borderRadiusTopLeft: 8, borderRadiusTopRight: 8, borderRadiusBottomRight: 0, borderRadiusBottomLeft: 0 }
    const side = { strokeColor: '#333333', strokeWidth: 1, strokeWidthType: 'individual', strokeWidthTop: 1, strokeWidthRight: 0, strokeWidthBottom: 0, strokeWidthLeft: 0 }
    const [mixed, even] = cutPage(result({ shapes: [read(1, 'rectangle', { ...corners, strokes: [side] }), read(2, 'rectangle', { borderRadius: 8, borderRadiusTopLeft: 8, borderRadiusTopRight: 8, borderRadiusBottomRight: 8, borderRadiusBottomLeft: 8 })] })).payload.shapes
    expect(mixed).toMatchObject(corners)
    expect(mixed.strokes[0]).toEqual(side)
    expect(even).toMatchObject({ borderRadius: 8 })
    expect(Object.keys(even).filter((k) => k.startsWith('borderRadius'))).toEqual(['borderRadius'])
  })

  it('rounds to 2 decimals, opacity and gradients to 3', () => {
    const fillColorGradient = { type: 'linear', startX: 0.12345, startY: 0, endX: 1, endY: 1, width: 1, stops: [{ color: '#000000', offset: 0.33333, opacity: 0.12345 }] }
    const [one] = cutPage(result({ shapes: [read(1, 'rectangle', { opacity: 0.125, x: 1.23456, fills: [{ fillColorGradient }] })] })).payload.shapes
    expect(one).toMatchObject({ opacity: 0.125, box: [1.23, 179, 56, 18] })
    expect(one.fills[0].fillColorGradient).toMatchObject({ startX: 0.123, stops: [{ offset: 0.333, opacity: 0.123 }] })
  })

  it('a text of several families keeps the long fields', () => {
    const [one] = cutPage(result({ shapes: [read(1, 'text', { fontFamily: 'mixed' })] })).payload.shapes
    expect(one).toMatchObject({ fontFamily: 'mixed', fontWeight: '500', fontSize: '11' })
    expect(one).not.toHaveProperty('font')
  })

  it('keeps every value that is not the default', () => {
    const extra = {
      visible: false, blocked: true, opacity: 0.5, rotation: 38, flipX: true, constraintsHorizontal: 'center', borderRadius: 0, borderRadiusTopLeft: 8,
      fontStyle: 'italic', align: 'center', lineHeight: '1.5', letterSpacing: '0', growType: 'auto-height', fontVariantId: '500italic',
      tokens: { fill: 'color.primary' }, layoutChild: { absolute: true, leftMargin: 0 },
      fills: [{ fillColor: '#111111', fillOpacity: 0.4, ...NOTHING }, { fillColor: '#222222', fillColorRefId: 'lib-1', fillColorRefFile: 'file-1' }],
      strokes: [{ strokeColor: '#333333', strokeWidth: 2, strokeAlignment: 'inner', strokeWidthTop: 4, strokeWidthLeft: 2 }],
      shadows: [{ style: 'drop-shadow', offsetX: 0, offsetY: 4, 'offset-x': 0, 'offset-y': 4, blur: 12, color: { color: '#000000', opacity: 0.1 } }],
    }
    const [layer1] = cutPage(result({ shapes: [read(1, 'text', extra)] })).payload.shapes
    expect(layer1).toMatchObject({
      visible: false, blocked: true, opacity: 0.5, rotation: 38, flipX: true, constraintsHorizontal: 'center', borderRadiusTopLeft: 8,
      fontStyle: 'italic', align: 'center', lineHeight: '1.5', growType: 'auto-height', fontVariantId: '500italic',
      tokens: { fill: 'color.primary' }, layoutChild: { absolute: true, leftMargin: 0 },
      fills: [{ fillColor: '#111111', fillOpacity: 0.4 }, { fillColor: '#222222', fillColorRefId: 'lib-1', fillColorRefFile: 'file-1' }],
      strokes: [{ strokeColor: '#333333', strokeWidth: 2, strokeAlignment: 'inner', strokeWidthTop: 4, strokeWidthLeft: 2 }],
      shadows: [{ style: 'drop-shadow', 'offset-x': 0, 'offset-y': 4, blur: 12, color: { color: '#000000', opacity: 0.1 } }],
    })
    expect(layer1).not.toHaveProperty('fill')
    expect(cutPage(result({ shapes: [read(1, 'rectangle', { strokes: [{ strokeColor: '#333333', strokeWidth: 1.8, strokeOpacity: 1 }] })] })).payload.shapes[0].stroke).toBe('#333333 1.8')
  })

  const LIB = '4cfae433-9be0-808d-8009-3004f3ede49b'
  const FILE = '48990264-9594-81a5-8009-3003b0de3e35'
  const shapesOf = (...shapes) => cutPage(result({ shapes })).payload.shapes

  it('a library colour is its colour and its whole id, which the writing tools take as libraryColorId', () => {
    const [one] = shapesOf(read(1, 'rectangle', {
      fills: [{ fillColor: '#64748b', fillOpacity: 1, fillColorRefId: LIB, fillColorRefFile: FILE }],
      strokes: [{ strokeColor: '#1d4ed8', strokeOpacity: 1, strokeColorRefId: LIB, strokeColorRefFile: FILE, strokeStyle: 'solid', strokeWidth: 1, strokeAlignment: 'inner' }],
    }))
    expect(one).toMatchObject({ fill: `#64748b ${LIB}`, stroke: `#1d4ed8 1 inner ${LIB}` })
    expect(Fill.safeParse({ libraryColorId: one.fill.split(' ')[1] }).success).toBe(true)
    expect(Stroke.safeParse({ libraryColorId: LIB, strokeWidth: 1 }).success).toBe(true)
  })

  it('a stroke is short only when the text says all of it', () => {
    const line = { strokeColor: '#333333', strokeWidth: 2 }
    const of = (extra) => shapesOf(read(1, 'path', { strokes: [{ ...line, ...extra }] }))[0]
    expect(of({ strokeCapStart: 'round', strokeCapEnd: 'round', strokeAlignment: 'center', strokeStyle: 'solid' }).stroke).toBe('#333333 2 round')
    for (const extra of [{ strokeCapStart: 'round' }, { strokeCapEnd: 'line-arrow' }, { strokeStyle: 'dashed' }, { strokeOpacity: 0.5 }]) {
      expect(of(extra)).not.toHaveProperty('stroke')
      expect(of(extra).strokes).toEqual([{ ...line, ...extra }])
    }
  })

  it('the parts of an imported SVG: its names and its hidden background are said shorter, every id stays', () => {
    const group = read(1, 'group', { name: 'Icon / wifi' })
    const hidden = read(2, 'rectangle', { parentId: group.id, parentIndex: 0, name: 'base-background', visible: false })
    const path = read(3, 'path', { parentId: group.id, name: 'svg-path' })
    const other = read(4, 'rectangle', { parentId: group.id, name: 'svg-circle', visible: false })
    const [icon] = shapesOf(group, hidden, path, other)
    expect(icon).toMatchObject({ id: group.id, svgBackground: hidden.id })
    expect(icon).not.toHaveProperty('type') // it has children
    expect(icon.children.map((s) => [s.id, s.type, s.name])).toEqual([[path.id, 'path', undefined], [other.id, 'rectangle', 'svg-circle']])
    // not at the back: the note could not say where it is
    const [moved] = shapesOf(group, { ...path, parentIndex: 0 }, { ...hidden, parentIndex: 1 })
    expect(moved).not.toHaveProperty('svgBackground')
    expect(moved.children.map((s) => s.id)).toEqual([path.id, hidden.id])
    // alone, or shown, the background is a layer like any other
    expect(shapesOf(hidden)[0]).toMatchObject({ id: hidden.id, name: 'base-background' })
    expect(shapesOf(group, { ...hidden, visible: true })[0].children[0]).toMatchObject({ id: hidden.id, name: 'base-background' })
    // a group with nothing but its background keeps its type
    expect(shapesOf(group, hidden)[0]).toMatchObject({ type: 'group', svgBackground: hidden.id })
    expect(shapesOf(group, hidden)[0]).not.toHaveProperty('children')
  })

  it('a cut result says how many layers are missing and gives the call', () => {
    const out = cutPage(result({ shapes: many(2000) }))
    const { next } = out.payload
    const missing = `${2001 - next} of 2000 layers are still to come`
    expect(out.message).toContain(missing)
    expect(out.message).toContain(`Call this now: get-current-page {"from":${next}}`)
    expect(out.payload.end).toContain(missing)
    // a later part counts what comes after it, not what it does not hold
    const second = cutPage(result({ shapes: many(2000) }), { from: next })
    expect(second.message).toContain(`${2001 - second.payload.next} of 2000 layers are still to come`)
  })

  it('components and colours are not counted as layers', () => {
    const input = result({ shapes: many(2000), components: [{ id: 'c', name: 'C', shapes: [layer(1, { id: 'm1' })] }], colors: [{ id: 'k' }] })
    const out = cutPage(input)
    expect(out.message).toContain(`${2002 - out.payload.next} of 2001 layers and 2 components or colours are still to come`)
    const colours = result({ shapes: many(3), colors: many(2000, (i) => ({ id: `k${i}`, name: 'k', color: '#000000' })) })
    const cut = cutPage(colours)
    expect(cut.message).toContain(`CUT: ${2004 - cut.payload.next} components or colours are still to come`)
  })

  it('a colour text passed on to a writing tool as it stands is refused, and the message names libraryColorId', () => {
    for (const [schema, key] of [[Fill, 'fillColor'], [Stroke, 'strokeColor']]) {
      for (const bad of [`#64748b ${LIB}`, '#64748b 1 inner', 'red', '64748b', '#FFFF', '#64748', '#64748bf', '#64748bff']) {
        const out = schema.safeParse({ [key]: bad })
        expect(out.success).toBe(false)
        expect(out.error.issues[0].message).toContain('libraryColorId')
        expect(out.error.issues[0].message).toContain(`see-through goes into ${key.replace('Color', 'Opacity')}`)
      }
      for (const good of ['#64748b', '#FFF']) expect(schema.safeParse({ [key]: good }).success).toBe(true)
      // beside libraryColorId the raw colour is not used, so it is not judged
      expect(schema.safeParse({ [key]: `#64748b ${LIB}`, libraryColorId: LIB }).success).toBe(true)
    }
    const { inputSchema } = toolsComponents.find((t) => t.id === 'place-component')
    const place = inputSchema.safeParse({ componentId: 'c', overrides: [{ layer: 'a', fills: [{ fillColor: `#64748b ${LIB}` }] }] })
    expect(JSON.stringify(place.error.issues)).toContain('libraryColorId')
  })

  it('a cut result says so at its start and at its end, with the call for the next part', () => {
    const shapes = screenOf(400)
    const out = cutPage(result({ shapes }))
    const call = `get-current-page {"from":${out.payload.next}}`
    expect(out.message).toMatch(/^CUT: .*Boards with layers still to come: "Home"/)
    expect(out.message).toContain(call)
    expect(Object.keys(out.payload).at(-1)).toBe('end')
    expect(out.payload.end).toContain(call)
    const other = cutPage(result({ shapes }), { pageId: 'p9', boardId: shapes[0].id })
    expect(other.payload.end).toContain(`get-page {"pageId":"p9","boardId":"${shapes[0].id}","from":${other.payload.next}}`)
  })
})

describe('get-page and the tool an agent calls', () => {
  const schema = z.object({ pageId: z.string(), limit: z.number().optional() })
  const pageResult = (n) => result({ shapes: many(n), components: [{ id: 'c', name: 'C', path: '' }], rulerGuides: [], isCurrent: true })

  it('a get-page result is cut the same way, and keeps what the plugin cut', () => {
    const input = pageResult(1000)
    Object.assign(input.payload, { truncated: true, total: 1500 })
    const parts = readAll(input)
    once(ids(parts), [...input.payload.shapes.map((s) => s.id), 'c'])
    expect(parts[0]).toMatchObject({ totalLayers: 1500, total: 1500 })
    expect(parts.at(-1)).toMatchObject({ truncated: true, total: 1500 })
  })

  it.each(['get-current-page', 'get-page'])('%s returns the cut result, and its definition for scripts stays', async (id) => {
    const fn = vi.fn(async () => pageResult(2000))
    const def = { id, inputSchema: id === 'get-page' ? schema : z.object({}), function: fn }
    const tool = pageTool(def)
    expect(def.function).toBe(fn)
    expect(Object.keys(tool.inputSchema.shape)).toEqual(expect.arrayContaining(['from', 'boardId']))
    const out = await tool.function({ pageId: 'p1' })
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(PAGE_READ_LIMIT)
    expect((await tool.function({ pageId: 'p1', from: out.payload.next })).payload.shapes[0].id).not.toBe(out.payload.shapes[0].id)
    await tool.function({ pageId: 'p1', boardId: 'b' })
    expect(fn).toHaveBeenLastCalledWith(id === 'get-page' ? { pageId: 'p1', boardId: 'b', limit: 1e6 } : { pageId: 'p1', boardId: 'b' }, undefined)
    expect(Object.keys(tool.inputSchema.shape)).not.toContain('limit')
  })

  it('other tools are left alone', () => {
    const def = { id: 'get-shape' }
    expect(pageTool(def)).toBe(def)
  })
})

describe('the wiring (toolsStore)', () => {
  it('get-page on 1,500 layers, with the plugin handler: every layer and screen in the parts', async () => {
    const fake = createFakePenpot10()
    globalThis.penpot = fake.penpot
    for (let i = 0; i < 1500; i += 1) fake.penpot.createRectangle()
    for (let i = 0; i < 5; i += 1) fake.penpot.createBoard()
    vi.mocked(sendMessageToPlugin).mockImplementation(async (type, payload) => handleGetPage(payload))
    await initializeTools()
    const read = (from) => getToolById('get-page').instance.execute({ pageId: fake.penpot.currentPage.id, from }, { toolCallId: 't', messages: [] })
    const seen = []
    let boards
    for (let from = 1; from; ) {
      const { payload } = await read(from)
      boards ??= flat(payload.shapes).filter((s) => s.type === 'board').length
      seen.push(...flat(payload.shapes).map((s) => s.id))
      from = payload.next
    }
    delete globalThis.penpot
    expect(new Set(seen).size).toBe(1505)
    expect(seen).toHaveLength(1505)
    expect(boards).toBe(5)
  })

  it('an agent gets a part; a script still reads the whole page', async () => {
    vi.mocked(sendMessageToPlugin).mockResolvedValue(result({ shapes: many(2000) }))
    await initializeTools()
    const out = await getToolById('get-current-page').instance.execute({}, { toolCallId: 't', messages: [] })
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(PAGE_READ_LIMIT)
    expect(out.payload.next).toBeGreaterThan(1)
    const script = await scriptableTools.find((t) => t.id === 'get-current-page').function({})
    expect(script.payload.shapes).toHaveLength(2000)
    expect(script.payload.shapes[0]).toMatchObject({ x: 0, width: 10 }) // as the plugin gives it
  })
})
