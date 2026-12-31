import { describe, it, expect, afterEach } from 'vitest'
import { getCurrentPage } from '../mainHandlers'

const page = (local) => {
  globalThis.penpot = { currentPage: { id: 'p', name: 'P', findShapes: () => [], flows: [] }, library: { local } }
  return getCurrentPage().payload
}
const component = (extra) => ({ id: 'c', libraryId: 'l', name: 'Button', path: '', mainInstance: () => null, ...extra })
const colour = (i) => ({ id: `c${i}`, name: `n${i}`, path: 'Brand', color: '#000000', opacity: 1, gradient: undefined })

afterEach(() => { delete globalThis.penpot })

describe('get-current-page', () => {
  it('get-current-page: a component carries its note', () => {
    expect(page({ components: [component({ annotation: 'x'.repeat(400) })] }).components[0].annotation).toBe('x'.repeat(300))
    expect(page({ components: [component()] }).components[0].annotation).toBeNull()
  })

  it('get-current-page: the library colours are listed, 200 at most', () => {
    const few = page({ components: [], colors: [colour(1)] })
    expect(few.colors).toEqual([{ id: 'c1', name: 'n1', path: 'Brand', color: '#000000', opacity: 1 }])
    expect(few).not.toHaveProperty('colorsTotal')
    const many = page({ components: [], colors: Array.from({ length: 201 }, (_, i) => colour(i)) })
    expect(many.colors).toHaveLength(200)
    expect(many.colorsTotal).toBe(201)
  })
})
