import { describe, it, expect } from 'vitest'
import { toCamelCase, buildFunctionNames } from '../naming'
import { scriptableTools } from '@/assets/tools/scriptableTools'

describe('naming', () => {
  it('camel-cases tool ids', () => {
    expect(toCamelCase('create-rectangle')).toBe('createRectangle')
    expect(toCamelCase('get-selected-shapes')).toBe('getSelectedShapes')
    expect(toCamelCase('ungroup')).toBe('ungroup')
  })

  it('avoids reserved words and leading digits', () => {
    expect(toCamelCase('delete')).toBe('deleteTool')
    expect(toCamelCase('3d-box')).toBe('tool3dBox')
    expect(toCamelCase('---')).toBe('tool')
  })

  it('keeps unique names plain and hashes every member of a collision', () => {
    const m = buildFunctionNames(['a-b', 'a_b', 'c'])
    expect(m.get('c')).toBe('c')
    expect(m.get('a-b')).toMatch(/^aB_[0-9a-f]{4}$/)
    expect(m.get('a_b')).toMatch(/^aB_[0-9a-f]{4}$/)
    expect(m.get('a-b')).not.toBe(m.get('a_b'))
  })

  it('is stable regardless of order', () => {
    const a = buildFunctionNames(['a-b', 'a_b', 'x'])
    const b = buildFunctionNames(['x', 'a_b', 'a-b'])
    for (const id of ['a-b', 'a_b', 'x']) expect(a.get(id)).toBe(b.get(id))
  })

  it('maps the whole scriptable registry to unique valid identifiers', () => {
    const m = buildFunctionNames(scriptableTools.map((t) => t.id))
    const names = [...m.values()]
    expect(new Set(names).size).toBe(names.length)
    for (const n of names) expect(n).toMatch(/^[A-Za-z_$][A-Za-z0-9_$]*$/)
    expect(m.get('create-rectangle')).toBe('createRectangle')
  })
})
