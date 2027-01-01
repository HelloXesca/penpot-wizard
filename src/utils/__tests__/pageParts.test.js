// SRS-37 AC-15, FR-13.1 to 13.3: a page read in parts.
import { describe, it, expect, vi } from 'vitest'
import { z } from 'zod'
import { cutPage, pageTool, PAGE_READ_LIMIT } from '../pageParts'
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
const ids = (parts) => parts.flatMap((p) => [
  ...p.shapes.map((s) => s.id),
  ...p.components.filter((c) => !c.continued).map((c) => c.id),
  ...p.components.flatMap((c) => (c.shapes ?? []).map((s) => s.id)),
  ...(p.colors ?? []).map((c) => c.id),
])
const once = (list, wanted) => {
  expect(list).toHaveLength(wanted.length)
  expect([...list].sort()).toEqual([...wanted].sort())
}

describe('cutPage', () => {
  it('a page that fits is not touched', () => {
    const small = result({ shapes: many(3) })
    expect(cutPage(small)).toBe(small)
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
    const short = parts.flatMap((p) => p.shapes).find((s) => s.id === 's2')
    expect(short).toMatchObject({ short: true, type: 'text', x: 2, width: 10 })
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
      const limit = 1200 + rnd(2000)
      const text = () => 'x'.repeat(rnd(10) ? rnd(200) : rnd(2 * limit))
      const shapes = many(rnd(40), (i) => (rnd(5) ? layer(i, { characters: text() }) : board(i)))
      const components = many(rnd(4), (c) => ({ id: `c${c}`, name: text().slice(0, 100), annotation: text(), shapes: many(rnd(15), (i) => layer(i, { id: `c${c}-${i}`, characters: text() })) }))
      const colors = many(rnd(20), (i) => ({ id: `k${i}`, name: 'k', path: text(), color: '#fff' }))
      const parts = readAll(result({ shapes, components, colors }), {}, limit)
      once(ids(parts), [...shapes, ...components, ...components.flatMap((c) => c.shapes), ...colors].map((x) => x.id))
    }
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
      boards ??= payload.shapes.filter((s) => s.type === 'board').length
      seen.push(...payload.shapes.map((s) => s.id))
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
  })
})
