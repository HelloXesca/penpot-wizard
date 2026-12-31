// SRS-23 AC-18 and AC-15: the files under pages/.
import { describe, it, expect } from 'vitest'
import { buildProjectTree, createProjectVfs } from '../tree.js'
import { snapshot, source } from './fixtures.js'

const node = (name, type, depth, more = {}) => ({ name, type, depth, ...more })
const board = (id, name, nodes = []) => ({ id, name, nodes })
const page = (id, name, boards = [], loose = []) => ({ id, name, boards, loose })
const treeOf = (pages) => buildProjectTree(snapshot([source('file', 'Checkout', {}, { pages })]))
const screenPaths = (tree) => tree.entries.filter((e) => e.part === 'screens').map((e) => e.path)

describe('SRS-23 AC-18 (FR-1.8, FR-1.9): screens', () => {
  const tree = treeOf([
    page(
      'page-aaaaaa',
      'Flow',
      [board('board-111111', 'Payment', [node('Header', 'board', 1), node('Title', 'text', 2, { text: 'Pay\nnow' }), node('Legal', 'text', 1, { text: 'terms', cut: 20000 })])],
      [node('Sticky', 'group', 0), node('Arrow', 'path', 1)]
    ),
  ])
  const vfs = createProjectVfs(tree)

  it('SRS-23 AC-18 a board is one file, one line per layer; loose layers have their own file', () => {
    expect(screenPaths(tree)).toEqual(['/project/pages/Flow/Payment.md', '/project/pages/Flow/_loose layers.md'])
    expect(vfs.read({ path: '/project/pages/Flow/Payment.md' }).content).toContain('Pay now')
    const [payment, loose] = tree.entries.filter((e) => e.part === 'screens')
    expect(payment.text).toBe(
      '# Payment\nid: board-111111   type: screen   source: Checkout\npage: Flow\nlayers: 3\n- Header (board)\n  - Title (text): "Pay now"\n- Legal (text): "terms" … (text cut, 20000 characters)\n'
    )
    expect(loose.text).toBe('# Layers outside any board\ntype: loose layers   source: Checkout\npage: Flow\nlayers: 2\n- Sticky (group)\n  - Arrow (path)\n')
  })

  it('SRS-23 AC-15 a layer name and the text on a layer are found, and the counts include the screens', () => {
    const files = vfs.grepFiles({ path: '/project' }).files
    expect(files.filter((f) => f.text.includes('Pay now'))).toHaveLength(1)
    expect(files.filter((f) => f.text.includes('Arrow'))).toHaveLength(1)
    expect(tree.sources[0].counts.pages).toBe(2)
    expect(vfs.recordOf('/project/pages/Flow/Payment.md')).toBe('project#screens')
  })

  it('SRS-23 AC-18 same names and difficult names give different paths that all open', () => {
    const names = ['Same', 'Same', 'a/b', '100%', '.', '..', '', '_loose layers']
    const boards = names.map((n, i) => board(`b-${i}-00000${i}`, n))
    const odd = treeOf([page('pa-111111', 'P', boards, [node('x', 'path', 0)]), page('pb-222222', 'P', boards), page('pc-333333', '../x', boards)])
    const paths = screenPaths(odd)
    expect(new Set(paths).size).toBe(paths.length)
    expect(paths).toContain('/project/pages/P ~111111/Same ~000000.md')
    expect(paths).toContain('/project/pages/P ~111111/_loose layers.md')
    // a board of that name is told apart, also on a page without loose layers
    expect(paths).toContain('/project/pages/P ~222222/_loose layers ~000007.md')
    expect(paths).toContain('/project/pages/..%2Fx/a%2Fb.md')
    const all = createProjectVfs(odd)
    const globbed = all.glob({ pattern: '/project/pages/**' }).paths
    expect(globbed).toHaveLength(paths.length)
    for (const { path } of globbed) expect(all.read({ path }).ok).toBe(true)
  })
})

describe('SRS-23: the overview and empty pages', () => {
  it('SRS-23 FR-2.2 the overview does not say that the screens were read in part', () => {
    const tree = buildProjectTree(snapshot([source('file', 'F', {}, { pages: [], truncated: ['screens'] })]))
    expect(tree.entries.find((e) => e.path === '/project/overview.md').text).not.toContain('Read in part')
    expect(tree.sources[0].truncated).toEqual(['pages'])
  })
  it('SRS-23 FR-1.8 a page with no layers has its folder', () => {
    expect(treeOf([page('p1', 'Empty')]).sources[0].folders).toEqual(['/project/pages/Empty'])
  })
})
