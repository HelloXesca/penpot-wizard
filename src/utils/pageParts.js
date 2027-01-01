// SRS-37 FR-13: one result of get-current-page or get-page that goes to a model is cut to a size.
// The cut is made here, in the panel, so that scripts still read the whole page.
// Formal model: specs/quint/srs37_page_read.qnt.
import { z } from 'zod'

export const PAGE_READ_LIMIT = 24000

const ROOT_ID = '00000000-0000-0000-0000-000000000000'
const HINT = 'Call again with from: <next>, or with boardId to read one board. A short entry is read in full with get-shape, or api.getShape in a script (return a long text in slices).'
const size = (x) => JSON.stringify(x).length
const isBoard = (s) => (s?.type === 'board' || s?.type === 'frame') && s.id !== ROOT_ID
const name80 = (name) => (typeof name === 'string' ? name.slice(0, 80) : name)
const short = (x) => {
  const out = { short: true }
  for (const k of ['id', 'parentId', 'name', 'type', 'x', 'y', 'width', 'height', 'color']) if (x[k] !== undefined) out[k] = x[k]
  if (out.name !== undefined) out.name = name80(out.name)
  return out
}

/** The ids above a layer, nearest first. */
function above(byId, shape) {
  const out = []
  for (let p = byId.get(shape.parentId); p && out.length <= byId.size; p = byId.get(p.parentId)) out.push(p)
  return out
}

/** The tool result for the model: unchanged when it fits, else the part that starts at entry `from`. */
export function cutPage(result, { from = 1, boardId } = {}, limit = PAGE_READ_LIMIT) {
  const page = result?.payload
  if (!result?.success || !Array.isArray(page?.shapes)) return result
  const first = Math.max(1, Math.floor(from) || 1)
  if (first === 1 && !boardId && size(result) <= limit) return result

  const byId = new Map(page.shapes.map((s) => [s.id, s]))
  let layers = page.shapes
  if (boardId) {
    layers = layers.filter((s) => s.id === boardId || above(byId, s).some((p) => p.id === boardId))
    if (!layers.length) return { success: false, message: `Board ${boardId} is not on this page.`, payload: {} }
  }
  // the screens first (FR-13.3)
  const top = new Set(layers.filter((s) => isBoard(s) && !above(byId, s).some(isBoard)))
  const entries = [...top, ...layers.filter((s) => !top.has(s))].map((item) => ({ list: 'shapes', item }))
  let totalLayers = boardId ? layers.length : page.total ?? layers.length
  for (const { shapes, ...c } of boardId ? [] : page.components ?? []) {
    const mainId = shapes?.[0]?.id
    const onPage = byId.has(mainId)
    const ref = { id: c.id, name: name80(c.name) }
    entries.push({ list: 'components', ref, item: { ...c, ...(mainId ? { mainId } : {}), ...(onPage ? { onPage } : {}) } })
    if (onPage) continue
    for (const item of shapes ?? []) entries.push({ list: 'layersOf', ref, item })
    totalLayers += shapes?.length ?? 0
  }
  for (const item of boardId ? [] : page.colors ?? []) entries.push({ list: 'colors', item })
  if (first > 1 && first > entries.length) {
    const message = `Nothing to read from ${first}: there are ${entries.length} entries.`
    return { success: true, message, payload: { name: page.name, id: page.id, totalEntries: entries.length } }
  }

  const head = { ...page, shapes: [], components: [], ...(page.colors ? { colors: [] } : {}) }
  const message = result.message
  const whole = () => size({ success: true, message, payload: { ...head, truncated: true, totalLayers, next: entries.length, hint: HINT } })
  if (whole() > limit / 2) {
    for (const k of ['flows', 'rulerGuides']) {
      if (head[k]?.length) Object.assign(head, { [k]: [], [`${k}LeftOut`]: head[k].length, leftOutNote: 'Too many to list: read them in a script.' })
    }
  }

  let used = whole()
  let taken = 0
  let open = null // the component entry of this part that takes layers
  for (const { list, ref, item } of entries.slice(first - 1)) {
    const wrap = list === 'layersOf' && open?.id !== ref.id ? { ...ref, continued: true, shapes: [] } : null
    const extra = (wrap ? size(wrap) + 1 : 0) + (list === 'components' ? size({ shapes: [] }) : 0)
    let value = item
    let cost = size(value) + 1 + extra
    if (used + cost > limit) {
      if (taken) break
      value = short(item)
      cost = size(value) + 1 + extra
    }
    used += cost
    taken += 1
    if (list === 'components') {
      head.components.push((open = { ...value }))
    } else if (list === 'layersOf') {
      if (wrap) head.components.push((open = wrap))
      ;(open.shapes ??= []).push(value)
    } else head[list].push(value)
  }

  const next = first + taken
  const more = next <= entries.length
  return { success: true, message, payload: { ...head, ...(more ? { truncated: true, totalLayers, next, hint: HINT } : {}) } }
}

const NOTE = 'A long result comes in parts: call again with `from` set to `next`, or give `boardId` to read one board.'
const DESCRIPTIONS = {
  'get-current-page': `Reads the open page: name, id, layers with their ids, local components, colours and flows. ${NOTE}`,
  'get-page': `Reads any page by id, like get-current-page: layers, local components, flows and ruler guides. Writing there needs open-page first. ${NOTE}`,
}

/** The tool an agent calls; the definition that scripts use stays as it is. */
export function pageTool(def) {
  if (!DESCRIPTIONS[def.id]) return def
  // get-page: the plugin gives all layers (its default is 200), the parts are the only cut
  const byNumber = def.id === 'get-page'
  const schema = byNumber ? def.inputSchema.omit({ limit: true }) : def.inputSchema
  return {
    ...def,
    description: DESCRIPTIONS[def.id],
    inputSchema: schema.extend({ from: z.number().optional(), boardId: z.string().optional() }),
    function: async (input, options) => cutPage(await def.function(byNumber ? { ...input, limit: 1e6 } : input, options), input),
  }
}
