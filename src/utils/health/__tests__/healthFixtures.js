// The reads of an audit, made by hand: what READ_DS, READ_PROJECT_ASSETS and GET_TOKENS_SETS give.
import { toDs } from '../sources.js'

export const PAGES = [
  { id: 'p1', name: 'Design system', boards: [{ id: 'home', name: 'COMPONENTS' }, { id: 'screen', name: 'Checkout' }] },
  { id: 'p2', name: 'Screens', boards: [{ id: 'other', name: 'COMPONENTS' }] },
]
export const TOPS = [
  { id: 'home', name: 'COMPONENTS', type: 'board', pageId: 'p1', units: 5, other: 0 },
  { id: 'screen', name: 'Checkout', type: 'board', pageId: 'p1', units: 0, other: 3 },
  { id: 'other', name: 'COMPONENTS', type: 'board', pageId: 'p2', units: 1, other: 0 },
  { id: 'p2', name: 'Screens', type: 'page', pageId: 'p2', units: 0, other: 1 },
]

/** A component: `comp('c1', 'Button / Primary', { top: 'screen', set: 's1', variantError: 'x', noMain: true })`. */
export function comp(id, label, extra = {}) {
  const parts = label.split('/').map((p) => p.trim())
  return { id, name: parts.pop(), path: parts.join(' / '), set: null, top: 'home', ...extra }
}
export const plainFive = () => ['One', 'Two', 'Three', 'Four', 'Five'].map((n, i) => comp(`c${i}`, `Card / ${n}`))
export const colour = (id, label, color = '#2563eb', extra = {}) => ({ ...comp(id, label), color, opacity: 1, gradient: null, image: false, ...extra })
export const style = (id, label, extra = {}) => ({ ...comp(id, label), fontFamily: 'Inter', fontSize: '24', fontWeight: '600', fontStyle: 'normal', lineHeight: '1.2', letterSpacing: '0', textTransform: null, ...extra })
export const token = (name, value, type = 'color') => ({ id: `t-${name}`, name, type, value })
export const set = (setId, tokens, active = true) => ({ setId, name: setId, active, tokens })
export const theme = (name, setIds, active = false, group = 'mode') => ({ id: `th-${name}`, group, name, active, setIds })

export function ds({ components = plainFive(), colours = [], typographies = [], sets = [], themes = [], errors = [], tops = TOPS, pages = PAGES, stored = '', variantErrors, partialPlaces, uses, mixedTexts } = {}) {
  const items = components.map((c) => (c.noMain
    ? { id: c.id, name: c.name, path: c.path, noMain: true }
    : { id: c.id, name: c.name, path: c.path, main: c.main ?? `m-${c.id}`, unit: c.set ?? `m-${c.id}`, top: c.top }))
  return toDs({
    home: { file: { id: 'file' }, pages, stored },
    items,
    tops,
    names: {
      components: components.map(({ id, name, path, set: s, props, note }) => ({ id, name, path, set: s, props, note })),
      colors: colours,
      typographies: typographies.map(({ id, name, path, fontFamily, fontSize }) => ({ id, name, path, fontFamily, fontSize })),
    },
    tokens: { sets, themes },
    extras: {
      variantErrors: variantErrors ?? components.filter((c) => c.variantError).map((c) => ({ id: c.id, error: c.variantError })),
      typographies,
      connected: [],
    },
    errors,
    partialPlaces,
    uses,
    mixedTexts,
  })
}
