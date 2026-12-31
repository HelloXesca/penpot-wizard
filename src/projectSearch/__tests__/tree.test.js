// SRS-23 AC-18: the project tree and the search over it.
import { describe, it, expect } from 'vitest'
import { buildProjectTree, createProjectVfs } from '../tree.js'
import { assets, component, member, sample, snapshot, source, token } from './fixtures.js'

const file = source('file', 'Checkout', sample('f'))
const lib = source('library', 'Acme DS', sample('a'))
const files = (root) => [
  `${root}/colors/Brand/Primary 500.md`,
  `${root}/components/Button.md`,
  `${root}/components/Form/Date picker.md`,
  `${root}/overview.md`,
  `${root}/tokens/light/color.action.primary.md`,
  `${root}/typography/Heading/H1.md`,
]

describe('SRS-23 AC-18 (FR-1.8): each row of the table', () => {
  const tree = buildProjectTree(snapshot([lib, file]))

  it('SRS-23 AC-18: overview, component, set, colour, typography and token, in the file and in a library', () => {
    expect(tree.entries.map((e) => e.path)).toEqual([...files('/project'), ...files('/libraries/Acme DS')])
  })

  it('SRS-23 AC-18: a set is one file with all its components', () => {
    const set = tree.entries.find((e) => e.path === '/project/components/Button.md')
    expect(set).toMatchObject({ type: 'component set', id: 'f-set' })
    expect(set.text).toContain('- f-m1   size=S\n- f-m2   size=M')
  })

  it('SRS-23 AC-18: every path of glob opens with read', () => {
    const vfs = createProjectVfs(tree)
    const { paths, totals } = vfs.glob({ pattern: '/{project,libraries}/**' })
    expect(totals).toEqual({ project: 6, 'library:Acme DS': 6 })
    for (const { path, size } of paths) {
      expect(vfs.read({ path }).ok).toBe(true)
      expect(size).toBeGreaterThan(0)
    }
    expect(vfs.read({ path: '/project/components' }).error).toBe('/project/components is a folder. Use glob to list its files.')
    expect(vfs.read({ path: '/libraries' }).error).toMatch(/is a folder/)
    expect(vfs.read({ path: '/project/nope.md' }).error).toBe('No such file: /project/nope.md')
  })

  it('SRS-23 AC-18 (FR-1.7): the same name in the file and a library is returned twice, the file first; libraries by name', () => {
    const named = (name, id) => source('library', name, { components: [component(`${id}-b`, 'Button')] }, { id, key: id })
    const t = buildProjectTree(snapshot([named('Zed', 'a'), named('Alpha', 'z'), source('file', 'F', { components: [component('f-b', 'Button')] })]))
    expect(createProjectVfs(t).glob({ pattern: '/**/Button.md' }).paths.map((p) => p.path)).toEqual([
      '/project/components/Button.md',
      '/libraries/Alpha/components/Button.md',
      '/libraries/Zed/components/Button.md',
    ])
  })

  it('SRS-23 AC-18: the same token id in two sets still gives two files', () => {
    const t = buildProjectTree(snapshot([source('file', 'F', { tokens: [token('same', 'a', 's'), token('same', 'b', 't'), token('same', 'b', 't ')] })]))
    const paths = createProjectVfs(t).paths()
    expect(paths).toHaveLength(4)
    expect(new Set(paths).size).toBe(4)
  })

  it('SRS-23 AC-18: an unread part is named and adds no entries; an item without an id is left out and its part is read in part', () => {
    const t = buildProjectTree(
      snapshot([{ ...source('file', 'F'), assets: assets({ components: [component(undefined, 'Broken')] }), unread: ['colors'] }])
    )
    expect(t.sources[0].unread).toEqual(['colors'])
    expect(t.sources[0].truncated).toEqual(['components'])
    expect(t.entries.map((e) => e.path)).toEqual(['/project/overview.md'])
  })

  it('SRS-23 AC-18: a source with no assets still has its overview, and the tree is built once per snapshot', () => {
    const snap = snapshot([source('file', 'Empty')])
    const t = buildProjectTree(snap)
    expect(t.entries.map((e) => e.path)).toEqual(['/project/overview.md'])
    expect(t.entries[0].text).toContain('components: 0')
    expect(buildProjectTree(snap)).toBe(t)
  })
})

describe('SRS-23 AC-9 (FR-1.5): a part that was not read is named after its folder', () => {
  it.each([['components', 'components'], ['colors', 'colors'], ['typographies', 'typography'], ['tokens', 'tokens']])(
    'SRS-23 AC-9 the part %s shows as %s',
    (part, folder) => {
      const tree = (extra) => buildProjectTree(snapshot([source('file', 'F', {}, extra)]))
      const unread = tree({ unread: [part] })
      expect(unread.sources[0].unread).toEqual([folder])
      expect(unread.entries[0].text).toContain(`${folder}: 0 (not read)`)
      const cut = tree({ truncated: [part] })
      expect(cut.sources[0].truncated).toEqual([folder])
      expect(cut.entries[0].text).toContain(`Read in part only: ${folder}`)
    }
  )
})

describe('SRS-23 AC-11, D-9: a long note is read cut and searched in full', () => {
  const note = `${'a'.repeat(296)} dropdown ${'b'.repeat(50)}\nlast`
  const items = {
    'a single component': [component('c1', 'Select', '', note)],
    'a set member': [member('m1', 's', 'Select', { size: 'S' }, note), member('m2', 's', 'Select', { size: 'M' }, 'short')],
  }

  it.each(Object.entries(items))('SRS-23 D-9: %s: a word across the cut is on its own line, once', (_, components) => {
    const vfs = createProjectVfs(buildProjectTree(snapshot([source('file', 'F', { components })])))
    const [file] = vfs.grepFiles({ path: '/project/components' }).files
    const read = vfs.read({ path: file.path }).content.split('\n')
    const searched = file.text.split('\n')
    expect(read.join('\n')).not.toContain('dropdown')
    expect(searched).toHaveLength(vfs.read({ path: file.path }).totalLines + 1)
    const hits = searched.filter((l) => l.includes('dropdown'))
    expect(hits).toHaveLength(1)
    expect(hits[0]).toMatch(/note: a+ dropdown b+ last$/)
    // the line that `read` shows cut has the same number
    const at = searched.indexOf(hits[0])
    expect(read[at]).toContain('note: aaa')
  })
})
