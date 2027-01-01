// SRS-34 part 6.3: the test trees taken from Penpot hold no id, name or text of the design, and read the same.
import { describe, it, expect } from 'vitest'
import { lintDesign, DEFAULT_RULE_IDS } from '../../plugin/beautyLint'
import { searchResults } from '../../plugin/__tests__/srs17Fixtures'
import { ACTION_CASES, mapTree } from '../../utils/__tests__/fixFixtures'
import { indexTree } from '../../utils/fixCopy'
import { anonPayload } from '../anonTree.js'

const read = (tree) => lintDesign(tree, { rules: DEFAULT_RULE_IDS, pageBackground: '#ffffff', libraryColours: [], layoutStale: false }).findings
const brief = (findings, idOf) => findings
  .map((f) => JSON.stringify([f.rule, f.level, f.fix?.action, idOf(f.fix?.shapeId), (f.fix?.moves ?? []).map((m) => [idOf(m.shapeId), m.dx, m.dy, m.width, m.height]), f.fix?.value]))
  .sort()
const numbers = (findings) => findings.map((f) => JSON.stringify(f.measured, (k, v) => (typeof v === 'string' ? undefined : v))).sort()

// every id, name and text of the design gets a mark that no rule word holds
const marked = (tree) => mapTree(tree, (n) => ({
  ...n,
  id: `zq${n.id}`,
  name: `Zq ${n.name}`,
  ...(n.characters !== undefined ? { characters: `Qz ${n.characters}`, charCount: n.charCount + 3 } : {}),
}))

describe('SRS-34 AC-27 anonymous trees', () => {
  const cases = [['search results', searchResults()], ...ACTION_CASES.map(([name, , , tree]) => [name, tree])]
  it.each(cases)('SRS-34 AC-27: %s has the same findings, and no id, name or text', (_, source) => {
    const tree = marked(source)
    const out = anonPayload({ tree, pageBackground: '#ffffff', libraryColours: [{ id: 'zqc', name: 'Zq brand', color: '#112233', opacity: 1 }], scope: { kind: 'page', pageId: 'zqp', pageName: 'Zq page', shapeIds: [] } })
    expect(JSON.stringify(out)).not.toMatch(/zq|qz/i)
    const ids = [...indexTree(tree).keys()]
    const now = [...indexTree(out.tree).keys()]
    const idOf = (id) => (id === undefined ? null : now[ids.indexOf(id)])
    const before = read(tree)
    const after = read(out.tree)
    expect(brief(after, (id) => id ?? null)).toEqual(brief(before, idOf))
    expect(numbers(after)).toEqual(numbers(before))
  })
})
