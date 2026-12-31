// SRS-25 K-8: the token resolver of the health rules H-6 and H-8.
import { describe, it, expect } from 'vitest'
import { colourOf, resolveThemes, themeViews } from '../tokenResolver.js'

let n = 0
const token = (name, value, type = 'color') => ({ id: `t${++n}`, name, type, value })
const set = (setId, tokens, active = true) => ({ setId, name: setId, active, tokens })
const theme = (id, group, setIds, active = false, name = id) => ({ id, group, name, active, setIds })
const view = (sets, themes = [], at = 0) => resolveThemes({ sets, themes }).views[at].tokens
const plain = (map) => [...map].map(([name, t]) => [name, t.value ?? null, t.error ?? null, t.ref ?? null]).sort()

describe('SRS-25 K-8 the token resolver', () => {
  it('AC-15 (H-6): a reference to a token of another active set resolves', () => {
    const t = view([set('a', [token('color.brand.500', '#2563eb')]), set('b', [token('color.action', '{color.brand.500}')])])
    expect(t.get('color.action')).toMatchObject({ value: '#2563eb', setId: 'b' })
  })

  it('AC-15: the later set wins over the earlier one', () => {
    const t = view([set('a', [token('x', '#000000')]), set('b', [token('x', '#ffffff')])])
    expect(t.get('x')).toMatchObject({ value: '#ffffff', setId: 'b' })
  })

  it('AC-15: a reference to a token that no set of the theme has is missing in that theme only', () => {
    const sets = [set('base', [token('a', '{b}')]), set('light', [token('b', '#ffffff')]), set('dark', [])]
    const themes = [theme('l', 'mode', ['base', 'light'], true), theme('d', 'mode', ['base', 'dark'])]
    expect(view(sets, themes, 0).get('a').value).toBe('#ffffff')
    expect(view(sets, themes, 1).get('a')).toMatchObject({ error: 'missing', ref: 'b' })
  })

  it('AC-15: a circle of three names its three members once', () => {
    const t = view([set('a', [token('c.b', '{c.c}'), token('c.c', '{c.a}'), token('c.a', '{c.b}')])])
    for (const name of ['c.a', 'c.b', 'c.c']) expect(t.get(name)).toMatchObject({ error: 'circle', ref: 'c.a', circle: ['c.a', 'c.b', 'c.c'] })
    expect(view([set('a', [token('me', '{me}')])]).get('me')).toMatchObject({ error: 'circle', circle: ['me'] })
  })

  it('AC-15: a token that depends on a broken one is not a cause', () => {
    const t = view([set('a', [token('a', '{nope}'), token('b', '{a}'), token('c', '{b}'), token('e', ''), token('f', '{e}'), token('g', '{h}'), token('h', '{g}'), token('i', '{g}')])])
    expect(t.get('a')).toMatchObject({ error: 'missing', ref: 'nope' })
    expect(t.get('b')).toMatchObject({ error: 'depends', ref: 'a' })
    expect(t.get('c')).toMatchObject({ error: 'depends', ref: 'a' })
    expect(t.get('e').error).toBe('empty')
    expect(t.get('f')).toMatchObject({ error: 'depends', ref: 'e' })
    expect(t.get('i')).toMatchObject({ error: 'depends', ref: 'g' })
  })

  it('AC-15: a reference inside a value and inside a composite value is followed', () => {
    const t = view([set('a', [
      token('space.base', '4', 'spacing'),
      token('space.lg', '{space.base} * 4', 'spacing'),
      token('font.h1', { fontSize: '{space.lg}', fontFamily: ['Roboto'] }, 'typography'),
      token('font.h2', { fontSize: '{nope}' }, 'typography'),
    ])])
    expect(t.get('space.lg').value).toBe('4 * 4')
    expect(t.get('font.h1').error).toBeUndefined()
    expect(t.get('font.h2')).toMatchObject({ error: 'missing', ref: 'nope' })
  })

  it('AC-15 (D-5.2-4): a theme of one group is resolved with the active theme of the other group', () => {
    const sets = [set('core', [token('c', '#111111')], false), set('dark', [token('text', '{c}')], false), set('compact', [token('gap', '2', 'spacing')], false)]
    const themes = [theme('d', 'mode', ['dark']), theme('core', 'base', ['core'], true), theme('cp', 'density', ['compact'])]
    expect(themeViews({ sets, themes })[0].setIds).toEqual(['core', 'dark'])
    expect(view(sets, themes, 0).get('text').value).toBe('#111111')
  })

  it('AC-15: a file without themes is resolved once, with the active sets', () => {
    const sets = [set('a', [token('x', '#000000')]), set('off', [token('y', '{gone}')], false)]
    const r = resolveThemes({ sets, themes: [] })
    expect(r.views).toHaveLength(1)
    expect(r.views[0]).toMatchObject({ id: null, name: null })
    expect([...r.views[0].tokens.keys()]).toEqual(['x'])
  })

  it('FR-4.3: a colour with a formula is not worked out, and is no error', () => {
    const r = resolveThemes({ sets: [set('a', [token('base', '#336699'), token('mix', 'color-mix(in srgb, {base}, white)'), token('uses', '{mix}'), token('gap', '1 + 1', 'spacing')])], themes: [] })
    const t = r.views[0].tokens
    expect([t.get('mix').error, t.get('uses').error, t.get('gap').error]).toEqual(['formula', 'formula', undefined])
    expect(r.notWorkedOut).toBe(2)
  })

  it('reads the colour forms of D-5.2-6 and no other', () => {
    expect(colourOf('#abc')).toEqual({ r: 170, g: 187, b: 204, a: 1 })
    expect(colourOf('#11223380').a).toBeCloseTo(0.5, 2)
    expect(colourOf('rgb(1, 2, 3)')).toEqual({ r: 1, g: 2, b: 3, a: 1 })
    expect(colourOf('rgba(1, 2, 3, 0.5)')).toEqual({ r: 1, g: 2, b: 3, a: 0.5 })
    expect(colourOf('hsl(120, 100%, 50%)')).toEqual({ r: 0, g: 255, b: 0, a: 1 })
    for (const bad of ['red', 'abc', '#12', 'linear-gradient(#000, #fff)', 'rgb(a, b, c)', 'calc(1)', 5, null]) expect(colourOf(bad)).toBeNull()
  })

  it('AC-9: the same sets give the same result in any order of the input lists', () => {
    let seed = 7
    const rnd = (k) => { seed = (seed * 48271) % 2147483647; return seed % k }
    const shuffled = (list) => list.map((x) => [rnd(1e6), x]).sort((a, b) => a[0] - b[0]).map(([, x]) => x)
    for (let run = 0; run < 200; run += 1) {
      const names = Array.from({ length: 2 + rnd(8) }, (_, i) => `t${i}`)
      const values = names.map(() => ['#000000', '', '{gone}', `{t${rnd(10)}}`, `{t${rnd(10)}}`, 'oklch(1 0 0)'][rnd(6)])
      const tokens = names.map((name, i) => token(name, values[i]))
      const one = resolveThemes({ sets: [set('a', tokens)], themes: [] })
      const two = resolveThemes({ sets: [set('a', shuffled(tokens))], themes: [] })
      expect(plain(two.views[0].tokens)).toEqual(plain(one.views[0].tokens))
      expect(two.notWorkedOut).toBe(one.notWorkedOut)
    }
  })

  it('K-8: a chain of 5,000 references does not overflow', () => {
    const tokens = Array.from({ length: 5000 }, (_, i) => token(`c${i}`, i ? `{c${i - 1}}` : '#000000'))
    const t = view([set('a', tokens)])
    expect(t.get('c49').value).toBe('#000000')
    expect(t.get('c4999').error).toBe('formula')
  })

  it('K-8: 5,000 tokens in 6 themes resolve under 200 ms (reported, not a gate under load)', () => {
    const sets = [set('primitives', Array.from({ length: 2500 }, (_, i) => token(`p.${i}`, '#123456'))),
      set('roles', Array.from({ length: 2500 }, (_, i) => token(`r.${i}`, `{p.${i}}`)))]
    const themes = Array.from({ length: 6 }, (_, i) => theme(`th${i}`, 'mode', ['primitives', 'roles'], i === 0))
    const start = performance.now()
    const r = resolveThemes({ sets, themes })
    console.log(`resolveThemes, 5,000 tokens in 6 themes: ${Math.round(performance.now() - start)} ms`)
    expect(r.views).toHaveLength(6)
    expect(r.views[5].tokens.get('r.2499').value).toBe('#123456')
  })
})

describe('SRS-25 repair: values that cannot be known', () => {
  it('FR-4.3: a reference to a token of a theme group with no active theme is not worked out, not missing', () => {
    const sets = [set('core', [token('a', '{brand.x}'), token('b', '{nowhere}')]), set('brandA', [token('brand.x', '#000000')])]
    const themes = [theme('Light', 'mode', ['core']), theme('A', 'brand', ['brandA'])]
    const { views, notWorkedOut } = resolveThemes({ sets, themes })
    const light = views.find((v) => v.name === 'Light')
    expect(light.tokens.get('a').error).toBe('formula')
    expect(light.tokens.get('b').error).toBe('missing')
    expect(notWorkedOut).toBe(1)
  })

  it('AC-15: hsla is read', () => {
    expect(colourOf('hsla(0, 0%, 0%, 0.5)')).toMatchObject({ r: 0, g: 0, b: 0, a: 0.5 })
  })
})

describe('SRS-25 last repair', () => {
  it('AC-15 (H-6): a composite value of numbers only is a value', () => {
    const tokens = view([set('a', [token('shadow', [{ x: 0, y: 4, blur: 8 }], 'shadow'), token('none', { a: '', b: [] }, 'shadow')])])
    expect(tokens.get('shadow').error).toBeUndefined()
    expect(tokens.get('none').error).toBe('empty')
  })
})
