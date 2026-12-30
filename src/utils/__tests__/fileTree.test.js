// @covers SRS-19 AC-6, AC-7, AC-10 (FR-4.1, FR-4.3, FR-4.4, FR-5.4, FR-6.4, FR-7.4).
import { describe, it, expect } from 'vitest'
import {
  indexTree, isExpandable, expandableIds, visibleRows, nextExpanded, typeKind, readAgoLabel, truncatedNote,
  goToFailedNotice, notShownText,
} from '../fileTree'

const tree = () => ({
  currentPageId: 'p2',
  pages: [
    { id: 'p1', name: 'One', isCurrent: false, children: [] },
    {
      id: 'p2', name: 'Two', isCurrent: true,
      children: [
        { id: 'b', name: 'Board', type: 'board', children: [{ id: 't', name: 'Title', type: 'text' }, { id: 'g', name: 'Group', type: 'group', children: [] }] },
        { id: 'c', name: 'Card 1', type: 'board', component: { name: 'Card' }, children: [], childrenTruncated: true, childCount: 4 },
      ],
    },
  ],
})

describe('SRS-19 AC-6 tree helpers', () => {
  it('SRS-19 AC-6 indexTree gives kind, page, parent and level for every node', () => {
    const idx = indexTree(tree())
    expect(idx.get('p2')).toMatchObject({ kind: 'page', pageId: 'p2', parentId: null, level: 1 })
    expect(idx.get('t')).toMatchObject({ kind: 'layer', pageId: 'p2', parentId: 'b', level: 3 })
    expect(indexTree(null).size).toBe(0)
  })

  it('SRS-19 AC-6 pages always have a toggle; a layer only with children or cut-off children', () => {
    const idx = indexTree(tree())
    expect(isExpandable(idx.get('p1'))).toBe(true)
    expect(isExpandable(idx.get('b'))).toBe(true)
    expect(isExpandable(idx.get('t'))).toBe(false)
    expect(isExpandable(idx.get('g'))).toBe(false)
    expect(isExpandable(idx.get('c'))).toBe(true)
    expect([...expandableIds(tree())].sort()).toEqual(['b', 'c', 'p1', 'p2'])
  })

  it('SRS-19 AC-6 visibleRows lists pages and the children of expanded nodes in order', () => {
    expect(visibleRows(tree(), new Set()).map((r) => r.id)).toEqual(['p1', 'p2'])
    const rows = visibleRows(tree(), new Set(['p2', 'b']))
    expect(rows.map((r) => r.id)).toEqual(['p1', 'p2', 'b', 't', 'g', 'c'])
    expect(rows.map((r) => r.level)).toEqual([1, 1, 2, 3, 3, 2])
    expect(rows.find((r) => r.id === 'b')).toMatchObject({ expandable: true, expanded: true, parentId: 'p2' })
    expect(rows.find((r) => r.id === 't')).toMatchObject({ expandable: false, expanded: false })
  })

  it('SRS-19 AC-6 nextExpanded: only the current page without history; keeps ids that still exist and are expandable', () => {
    expect([...nextExpanded(tree(), null)]).toEqual(['p2'])
    const prev = new Set(['b', 'gone', 't', 'p1'])
    expect([...nextExpanded(tree(), prev)].sort()).toEqual(['b', 'p1', 'p2'])
  })

  it('SRS-19 AC-6 typeKind: page, board, group, component, text, other', () => {
    const idx = indexTree(tree())
    expect(['p2', 'b', 'g', 'c', 't'].map((id) => typeKind(idx.get(id)))).toEqual(['page', 'board', 'group', 'component', 'text'])
    expect(typeKind({ kind: 'layer', node: { type: 'rectangle' } })).toBe('other')
    expect(typeKind({ kind: 'layer', node: { type: 'board', isMainComponent: true } })).toBe('component')
  })
})

describe('SRS-19 AC-10 texts', () => {
  it('SRS-19 AC-10 readAgoLabel: just now, minutes, hours', () => {
    expect(readAgoLabel(1000, 1000 + 59_000)).toBe('Read just now')
    expect(readAgoLabel(0, 60_000)).toBe('Read 1 min ago')
    expect(readAgoLabel(0, 59 * 60_000)).toBe('Read 59 min ago')
    expect(readAgoLabel(0, 3 * 3600_000)).toBe('Read 3 h ago')
    expect(readAgoLabel(null, 5)).toBe('')
  })

  it('SRS-19 AC-10 truncatedNote for maxNodes, maxDepth and time; null when complete', () => {
    expect(truncatedNote({ truncated: false })).toBeNull()
    expect(truncatedNote({ truncated: true, truncatedReason: 'maxNodes', nodeCount: 2000 }))
      .toBe("Showing the first 2000 layers. The file has more; open a board in Penpot's layers panel to see the rest.")
    expect(truncatedNote({ truncated: true, truncatedReason: 'maxDepth', nodeCount: 9, caps: { maxDepth: 12 } }))
      .toBe("Showing layers up to 12 levels deep. Deeper layers are not shown; use Penpot's layers panel to see them.")
    expect(truncatedNote({ truncated: true, truncatedReason: 'time', nodeCount: 310 }))
      .toBe('The file took too long to read. Showing the first 310 layers; Refresh to try again.')
  })

  it('SRS-19 AC-10 goToFailedNotice and notShownText', () => {
    expect(goToFailedNotice('Hero')).toBe('Couldn\'t go to "Hero". It may have been deleted or moved. Refresh to update the tree.')
    expect(notShownText({ childCount: 7, children: [1, 2, 3] })).toBe('4 more layers not shown')
    expect(notShownText({ childrenTruncated: true })).toBe('More layers not shown')
  })
})

describe('SRS-19 A-6 one layer left out', () => {
  it('SRS-19 A-6: "1 more layer not shown"', () => {
    expect(notShownText({ childCount: 4, children: [1, 2, 3] })).toBe('1 more layer not shown')
  })
})
