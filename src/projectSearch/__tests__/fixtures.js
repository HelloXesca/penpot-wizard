// Snapshots as the project source gives them, for the project search tests.
export const assets = (extra = {}) => ({ components: [], colors: [], typographies: [], tokens: [], ...extra })

export const source = (kind, name, extra = {}, more = {}) => ({
  key: kind === 'file' ? 'project' : `library:${more.id ?? name}`,
  kind,
  id: more.id ?? `id-${name}`,
  name,
  assets: assets(extra),
  unread: [],
  truncated: [],
  ...more,
})

export const component = (id, name, path = '', note = null) => ({ id, name, path, note, set: null, props: null })
export const member = (id, set, name, props, note = null) => ({ id, name, path: '', note, set, props })
export const colour = (id, name, path = '', color = '#ff0000') => ({ id, name, path, color, opacity: 1, gradient: null, image: false })
export const typography = (id, name, path = '') => ({ id, name, path, fontFamily: 'Inter', fontSize: '32' })
export const token = (id, name, set = 'light') => ({ id, name, set, type: 'color', value: '#112233' })

export const snapshot = (sources, notRead = []) => ({ sources, notRead })

/** One item of each type, with a word of its own. */
export const sample = (tag) =>
  assets({
    components: [component(`${tag}-comp`, 'Date picker', 'Form'), member(`${tag}-m1`, `${tag}-set`, 'Button', { size: 'S' }), member(`${tag}-m2`, `${tag}-set`, 'Button', { size: 'M' })],
    colors: [colour(`${tag}-col`, 'Primary 500', 'Brand')],
    typographies: [typography(`${tag}-typo`, 'H1', 'Heading')],
    tokens: [token(`${tag}-tok`, 'color.action.primary')],
  })
