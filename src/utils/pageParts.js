// SRS-37 FR-13: one result of get-current-page or get-page that goes to a model is cut to a size.
// The cut is made here, in the panel, so that scripts still read the whole page.
// A layer goes to the model without what can be told in one note (OMITTED) and with its layers under it,
// so that a screen of about 100 layers fits one result.
// Formal model: specs/quint/srs37_page_read.qnt.
import { z } from 'zod'

export const PAGE_READ_LIMIT = 24000

const ROOT_ID = '00000000-0000-0000-0000-000000000000'
const HINT = 'Call again with from: <next>, or with boardId to read one board. A short entry is read in full with get-shape, or api.getShape in a script (return a long text in slices).'
export const OMITTED = 'box: [x, y, width, height]. fill "#hex": fills [{fillColor}]. stroke "#hex width [inner|outer] [round]": strokes [{strokeColor, strokeWidth, strokeAlignment, strokeCapStart and strokeCapEnd}]. An id after a colour is its library colour: tools write {libraryColorId: id} to keep the link. font: "fontFamily fontWeight fontSize". Tools take the long names. "children" are back to front and stand for parentId and parentIndex; elsewhere parentIndex 0 is the back. No type: text if it has characters, group if it has children. No name: svg-path (path), svg-circle (ellipse), svg-rect (rectangle), svg-g (group). svgBackground: id of an SVG group\'s hidden "base-background", at the back, index 0. 2 decimals (opacity, gradients 3). parentX, parentY: x, y minus the parent\'s. Not listed means default or none: opacity 1, normal blend, rotation 0, visible, unlocked, unflipped, constraints left top, radius 0, growType fixed, text left top, lineHeight 1.2, letterSpacing 0, no italic, decoration or transform, fontVariantId = fontWeight, stroke solid centred, no fill, stroke, shadow, token. Path data: get-shape. Never write a value only because it is not listed.'
const size = (x) => JSON.stringify(x).length
const isBoard = (s) => (s?.type === 'board' || s?.type === 'frame') && s.id !== ROOT_ID
const isLayer = (entry) => entry.list === 'shapes' || entry.list === 'layersOf'
const name80 = (name) => (typeof name === 'string' ? name.slice(0, 80) : name)
// what a value is when it is not listed
const DEFAULTS = {
  opacity: 1, blendMode: 'normal', rotation: 0, visible: true, hidden: false, blocked: false, proportionLock: false,
  fixedWhenScrolling: false, flipX: false, flipY: false, constraintsHorizontal: 'left', constraintsVertical: 'top',
  borderRadius: 0, growType: 'fixed', align: 'left', verticalAlign: 'top', direction: 'ltr', lineHeight: '1.2',
  letterSpacing: '0', textTransform: 'none', textDecoration: 'none', fontStyle: 'normal',
  fillOpacity: 1, strokeOpacity: 1, strokeWidthType: 'simple', strokeStyle: 'solid', strokeAlignment: 'center',
}
// the names an SVG import gives
const SVG_NAMES = { path: 'svg-path', ellipse: 'svg-circle', rectangle: 'svg-rect', group: 'svg-g' }
const CORNERS = ['borderRadiusTopLeft', 'borderRadiusTopRight', 'borderRadiusBottomRight', 'borderRadiusBottomLeft']
const SIDES = ['strokeWidthTop', 'strokeWidthRight', 'strokeWidthBottom', 'strokeWidthLeft']

/** Without nulls and empty lists and objects, numbers with two decimals (opacity and gradients three), defaults of fills and strokes left out. */
function tidy(value, places = 100) {
  if (typeof value === 'number') return Math.round(value * places) / places
  if (Array.isArray(value)) return value.map((v) => tidy(v, places))
  if (!value || typeof value !== 'object') return value
  const out = {}
  for (const [key, raw] of Object.entries(value)) {
    // opacity and the points of a gradient run from 0 to 1: one place more
    const v = tidy(raw, /opacity|gradient/i.test(key) ? 1000 : places)
    if (v === null || v === undefined) continue
    if (typeof v === 'object' && !Object.keys(v).length) continue
    if (key in DEFAULTS && v === DEFAULTS[key]) continue
    out[key] = v
  }
  for (const [all, parts] of [['borderRadius', CORNERS], ['strokeWidth', SIDES]]) {
    const same = value[all] === undefined || value[all] === null ? 0 : tidy(value[all])
    // only all four together: one of them left out would read as 0
    if (parts.every((k) => out[k] === undefined || out[k] === same)) for (const k of parts) delete out[k]
  }
  // a shadow as the tools take it: offset-x, not also offsetX
  for (const [tool, penpot] of [['offset-x', 'offsetX'], ['offset-y', 'offsetY']]) if (tool in out) delete out[penpot]
  return out
}

const only = (x, keys) => Object.keys(x).every((k) => keys.includes(k))

// A paint in short, or undefined when the text cannot say all of it. The id of a library colour is whole, and
// its file is not needed: the tools find a colour by its id (libraryColorId).
function shortFill(fill) {
  if (!fill.fillColor || !only(fill, ['fillColor', 'fillColorRefId', 'fillColorRefFile'])) return undefined
  return [fill.fillColor, fill.fillColorRefId].filter(Boolean).join(' ')
}

function shortStroke(line) {
  const { strokeColor, strokeWidth, strokeAlignment, strokeCapStart, strokeCapEnd, strokeColorRefId, strokeColorRefFile, ...rest } = line
  const round = strokeCapStart === 'round' && strokeCapEnd === 'round'
  const plainCaps = round || (!strokeCapStart && !strokeCapEnd)
  if (!strokeColor || Object.keys(rest).length || !plainCaps || (strokeAlignment && !['inner', 'outer'].includes(strokeAlignment))) return undefined
  return [strokeColor, strokeWidth, strokeAlignment, round && 'round', strokeColorRefId].filter((v) => v || v === 0).join(' ')
}

// the four that most layers have, in short
function brief({ x, y, width, height, fills, strokes, fontFamily, fontWeight, fontSize, ...rest }) {
  const out = rest
  if (x !== undefined && width !== undefined) out.box = [x, y, width, height]
  else Object.assign(out, tidy({ x, y, width, height }))
  const fill = fills?.length === 1 ? shortFill(fills[0]) : undefined
  if (fill) out.fill = fill
  else if (fills) out.fills = fills
  const stroke = strokes?.length === 1 ? shortStroke(strokes[0]) : undefined
  if (stroke) out.stroke = stroke
  else if (strokes) out.strokes = strokes
  if ([fontFamily, fontWeight, fontSize].every((v) => v && v !== 'mixed')) out.font = `${fontFamily} ${fontWeight} ${fontSize}`
  else Object.assign(out, tidy({ fontFamily, fontWeight, fontSize }))
  return out
}

function compactLayer(layer) {
  const out = tidy(layer)
  delete out.parentX
  delete out.parentY
  delete out.content
  if (out.fontVariantId === out.fontWeight || out.fontVariantId === 'regular') delete out.fontVariantId
  if (out.name !== undefined && out.name === SVG_NAMES[out.type]) delete out.name
  return brief(out)
}

/** The layers of one list, each under its parent when that is in the list too. */
function nest(layers) {
  const byId = new Map(layers.map(({ item }) => [item.id, { ...item }]))
  const out = []
  const order = new Map(layers.map(({ item, at }) => [item.id, at]))
  for (const { item } of layers) {
    const node = byId.get(item.id)
    // the page itself holds no "children": every layer at its top would go one level down
    const parent = item.parentId === ROOT_ID ? undefined : byId.get(item.parentId)
    if (!parent || parent === node) {
      if (node.parentId === ROOT_ID) delete node.parentId
      out.push(node)
      continue
    }
    // the place among its siblings is said by the order under "children"
    delete node.parentIndex
    delete node.parentId
    ;(parent.children ??= []).push(node)
  }
  for (const node of byId.values()) {
    node.children?.sort((a, b) => order.get(a.id) - order.get(b.id))
    fold(node, order)
  }
  return out
}

// A hidden background of an imported SVG is its id only; a type that the rest of the layer says is left out.
function fold(node, order) {
  if (node.type === 'group' && node.children) {
    // only at the back: the note says where it is
    const [back] = node.children
    if (order.get(back.id) === 0 && back.name === 'base-background' && back.visible === false && !back.children) node.svgBackground = node.children.shift().id
    if (!node.children.length) delete node.children
    else delete node.type
  }
  if (node.type === 'text' && node.characters !== undefined) delete node.type
}

/** Screens first, then what is under each of them, then the loose layers; a parent stands before its children. */
function inOrder(layers, byId) {
  const top = layers.filter((s) => isBoard(s) && !above(byId, s).some(isBoard))
  const under = new Map()
  for (const s of layers) {
    if (!under.has(s.parentId)) under.set(s.parentId, [])
    under.get(s.parentId).push(s)
  }
  const back = (list) => [...list].sort((a, b) => (a.parentIndex ?? 0) - (b.parentIndex ?? 0))
  const seen = new Set(top)
  const out = [...top]
  const walk = (parent) => {
    for (const s of back(under.get(parent.id) ?? [])) {
      if (seen.has(s)) continue
      seen.add(s)
      out.push(s)
      walk(s)
    }
  }
  top.forEach(walk)
  const here = new Set(layers)
  for (const s of layers) {
    // loose layers, each from its highest parent that is not listed yet
    const chain = [s, ...above(byId, s)].filter((x) => !seen.has(x) && here.has(x))
    const root = chain.at(-1)
    if (!root) continue
    seen.add(root)
    out.push(root)
    walk(root)
  }
  return out
}

const short = (x) => {
  const out = { short: true }
  for (const k of ['id', 'parentId', 'parentIndex', 'name', 'type', 'box', 'x', 'y', 'width', 'height', 'color']) if (x[k] !== undefined) out[k] = x[k]
  if (out.name !== undefined) out.name = name80(out.name)
  return out
}

/** The ids above a layer, nearest first. */
function above(byId, shape) {
  const out = []
  for (let p = byId.get(shape.parentId); p && out.length <= byId.size; p = byId.get(p.parentId)) out.push(p)
  return out
}

/** The tool result for the model: compact, and the part that starts at entry `from` when it is too long. */
export function cutPage(result, { from = 1, boardId, pageId } = {}, limit = PAGE_READ_LIMIT) {
  const page = result?.payload
  if (!result?.success || !Array.isArray(page?.shapes)) return result
  const first = Math.max(1, Math.floor(from) || 1)
  // SRS-10 FR-12.3: an answer built here keeps the notice
  const told = (success, message, payload) =>
    page.notice ? { success, message: `${message} ${page.notice}`, payload: { ...payload, notice: page.notice } } : { success, message, payload }

  const byId = new Map(page.shapes.map((s) => [s.id, s]))
  let layers = page.shapes
  if (boardId) {
    layers = layers.filter((s) => s.id === boardId || above(byId, s).some((p) => p.id === boardId))
    if (!layers.length) return told(false, `Board ${boardId} is not on this page.`, {})
  }
  // the screens first (FR-13.3)
  const entries = inOrder(layers, byId).map((s) => ({ list: 'shapes', item: compactLayer(s), at: s.parentIndex ?? 0 }))
  let totalLayers = boardId ? layers.length : page.total ?? layers.length
  for (const { shapes, ...c } of boardId ? [] : page.components ?? []) {
    const mainId = shapes?.[0]?.id
    const onPage = byId.has(mainId)
    const ref = { id: c.id, name: name80(c.name) }
    entries.push({ list: 'components', ref, item: tidy({ ...c, ...(mainId ? { mainId } : {}), ...(onPage ? { onPage } : {}) }) })
    if (onPage) continue
    for (const s of shapes ?? []) entries.push({ list: 'layersOf', ref, item: compactLayer(s), at: s.parentIndex ?? 0 })
    totalLayers += shapes?.length ?? 0
  }
  for (const item of boardId ? [] : page.colors ?? []) entries.push({ list: 'colors', item: tidy(item) })
  if (first > 1 && first > entries.length) {
    const message = `Nothing to read from ${first}: there are ${entries.length} entries.`
    return told(true, message, { name: page.name, id: page.id, totalEntries: entries.length })
  }

  const head = { ...page, shapes: [], components: [], ...(page.colors ? { colors: [] } : {}) }
  const call = (next) => `${pageId ? 'get-page' : 'get-current-page'} ${JSON.stringify({ ...(pageId ? { pageId } : {}), ...(boardId ? { boardId } : {}), from: next })}`

  /** The result with the entries from `first` to before `next`; `shortened` stands for the first of them. */
  const render = (next, shortened) => {
    const taken = entries.slice(first - 1, next - 1)
    if (shortened) taken[0] = { ...taken[0], item: shortened }
    const more = next <= entries.length
    const out = { ...head, components: [], ...(page.colors ? { colors: [] } : {}) }
    const own = new Map() // component id -> its entry of this part, and its layers
    for (const e of taken) {
      if (e.list === 'colors') out.colors.push(e.item)
      else if (e.list === 'components') out.components.push(own.set(e.ref.id, { entry: { ...e.item }, layers: [] }).get(e.ref.id).entry)
      else if (e.list === 'layersOf') {
        if (!own.has(e.ref.id)) out.components.push(own.set(e.ref.id, { entry: { ...e.ref, continued: true }, layers: [] }).get(e.ref.id).entry)
        own.get(e.ref.id).layers.push(e)
      }
    }
    for (const { entry, layers: its } of own.values()) if (its.length) entry.shapes = nest(its)
    out.shapes = nest(taken.filter((e) => e.list === 'shapes'))
    if (!more) return { success: true, message: result.message, payload: { omitted: OMITTED, ...out } }
    // a board is not whole when a layer under it is still to come
    const rest = entries.slice(next - 1).filter((e) => e.list === 'shapes')
    const boards = new Map(rest.flatMap((e) => above(byId, byId.get(e.item.id)).filter(isBoard).slice(-1)).map((b) => [b.id, b]))
    const named = [...boards.values()].slice(0, 5).map((b) => `"${name80(b.name)}" (${b.id})`)
    const notWhole = named.length ? ` Boards with layers still to come: ${named.join(', ')}${boards.size > 5 ? ` and ${boards.size - 5} more` : ''}.` : ''
    const toCome = entries.slice(next - 1)
    const left = toCome.filter(isLayer).length
    const others = toCome.length - left
    const still = [left && `${left} of ${entries.filter(isLayer).length} layers`, others && `${others} components or colours`].filter(Boolean).join(' and ')
    const missing = `${still} are still to come`
    const cut = `CUT: ${missing} (this part holds entries ${first} to ${next - 1}).${notWhole} You have not read them. Call this now: ${call(next)}`
    return { success: true, message: cut, payload: { omitted: OMITTED, ...out, truncated: true, totalLayers, next, hint: HINT, end: `END OF THIS PART: ${missing}. Call this now: ${call(next)}` } }
  }

  if (size(render(first)) > limit / 2) {
    for (const k of ['flows', 'rulerGuides']) {
      if (head[k]?.length) Object.assign(head, { [k]: [], [`${k}LeftOut`]: head[k].length, leftOutNote: 'Too many to list: read them in a script.' })
    }
  }
  const last = entries.length + 1
  let whole = render(last)
  if (size(whole) <= limit) return whole

  // the most entries that fit (a part grows with each entry)
  let low = first
  let high = last - 1
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    if (size(render(mid)) <= limit) low = mid
    else high = mid - 1
  }
  // not even one: it is given short (FR-13.3)
  if (low === first) return render(first + 1, short(entries[first - 1].item))
  return render(low)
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
