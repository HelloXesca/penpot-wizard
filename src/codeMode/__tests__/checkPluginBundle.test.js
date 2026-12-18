// @covers AC-14 (build fails on forbidden plugin.js tokens: every rule against fixtures)
import { describe, it, expect } from 'vitest'
import { findForbiddenTokens } from '../../../scripts/checkPluginBundle.js'

const rules = (t) => findForbiddenTokens(t).map((f) => f.rule)

describe('findForbiddenTokens', () => {
  it('passes a clean fixture', () => {
    expect(findForbiddenTokens('const a = 1;\nfunction f(x) { return x > 2 && a-- > 0 }\n')).toEqual([])
  })

  it('flags direct eval, including in strings', () => {
    const t = 'var s = "' + 'ev' + 'al(1)";'
    expect(rules(t)).toEqual(['direct-eval'])
    expect(rules('ev' + 'al (x)')).toEqual(['direct-eval'])
  })

  it('flags import expressions', () => {
    expect(rules('const m = imp' + 'ort("x")')).toEqual(['import-expression'])
    expect(rules('import x from "y"')).toEqual([])
  })

  it('flags html comment tokens', () => {
    expect(rules('x = "<' + '!' + '--"')).toEqual(['html-comment-open'])
    expect(rules('// end -' + '->')).toEqual(['html-comment-close'])
  })

  it('reports a-->b as a (intended) false positive', () => {
    expect(rules('a-' + '-' + '>b')).toEqual(['html-comment-close'])
  })

  it('reports line, column and excerpt', () => {
    const [f] = findForbiddenTokens('line1\n  ev' + 'al(x)')
    expect(f.line).toBe(2)
    expect(f.column).toBe(3)
    expect(f.excerpt).toContain('ev' + 'al(x)')
    expect(f.index).toBe(8)
  })

  it('does not flag identifiers merely containing the word', () => {
    expect(rules('retrieval(1); medieval (2)')).toEqual([])
  })
})
