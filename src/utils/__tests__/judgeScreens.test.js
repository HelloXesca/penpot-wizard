// @covers SRS-16 AC-5
// SRS-16 FR-5.1, FR-5.2, FR-5.3: the screen of a shape (channel A) and the screen channel B judges.
import { describe, it, expect, afterEach, vi } from 'vitest'
import { screenOfInspect, screensOfTree, pickReviewScreen } from '../judgeScreens'
import { shapeOnCurrentPage } from '@/plugin/api10/common'
import { handleLookAt } from '@/plugin/lookAtHandlers'
import { page, board, rect, text } from '@/plugin/__tests__/beautyFixtures'

afterEach(() => vi.unstubAllGlobals())

const inspect = (shape, ancestors = []) => ({
  success: true,
  payload: { page: { id: 'p1', name: 'Home' }, shapes: [{ id: shape.id, name: shape.name, type: shape.type, box: {}, ancestors }] },
})

describe('SRS-16 AC-5 screenOfInspect (FR-5.1, FR-5.2)', () => {
  it('SRS-16 AC-5: a top-level board is its own screen', () => {
    expect(screenOfInspect(inspect({ id: 'b1', name: 'Home', type: 'board' }))).toEqual({ ok: true, screenId: 'b1', screenName: 'Home', pageId: 'p1', pageName: 'Home' })
  })

  it('SRS-16 AC-5: a shape inside a board gives the top-most ancestor (the last of nearest..top-level)', () => {
    const r = screenOfInspect(inspect({ id: 't', name: 'T', type: 'text' }, [{ id: 'card', name: 'Card', type: 'board' }, { id: 'screen', name: 'Screen', type: 'board' }]))
    expect(r).toMatchObject({ ok: true, screenId: 'screen', screenName: 'Screen' })
  })

  it('SRS-16 AC-5: a top-level shape that is not a board is not a screen', () => {
    expect(screenOfInspect(inspect({ id: 'r', name: 'R', type: 'rectangle' }))).toEqual({ ok: false, reason: 'not-a-screen' })
    expect(screenOfInspect(inspect({ id: 't', name: 'T', type: 'text' }, [{ id: 'g', name: 'G', type: 'group' }]))).toEqual({ ok: false, reason: 'not-a-screen' })
  })

  it('SRS-16 AC-5: the page itself is not a screen; not found; any other error', () => {
    expect(screenOfInspect({ success: false, message: 'That is the page itself. Use render-preview on a board.' })).toEqual({ ok: false, reason: 'not-a-screen' })
    expect(screenOfInspect({ success: false, message: 'Shape abc not found.' })).toEqual({ ok: false, reason: 'not-found' })
    expect(screenOfInspect({ success: false, message: 'No current page' })).toEqual({ ok: false, reason: 'error' })
    expect(screenOfInspect(null)).toEqual({ ok: false, reason: 'error' })
    expect(screenOfInspect({ success: true, payload: { shapes: [] } })).toEqual({ ok: false, reason: 'error' })
  })

  const twoPages = (name) => {
    const other = { id: 'p2', name, getShapeById: (id) => (id === 'x1' ? { id: 'x1', name: 'Hero' } : null) }
    const here = { id: 'p1', name: 'Home', getShapeById: () => null, root: { id: 'root' } }
    vi.stubGlobal('penpot', { currentPage: here, currentFile: { pages: [here, other] } })
  }

  it('SRS-16 AC-5: the other-page answer of the REAL shapeOnCurrentPage (and the look-at handler) is read', async () => {
    twoPages('Landing')
    const real = shapeOnCurrentPage('x1')
    expect(screenOfInspect({ success: false, message: real.error })).toEqual({ ok: false, reason: 'other-page', pageName: 'Landing' })
    const viaHandler = await handleLookAt({ step: 'inspect', shapeIds: ['x1'] })
    expect(screenOfInspect(viaHandler)).toEqual({ ok: false, reason: 'other-page', pageName: 'Landing' })
    const missing = shapeOnCurrentPage('nope')
    expect(screenOfInspect({ success: false, message: missing.error })).toEqual({ ok: false, reason: 'not-found' })
  })

  it('SRS-16 AC-5: a page name with quotes and angle brackets is cleaned and read whole', () => {
    twoPages('A "b" <i>x</i> page')
    const real = shapeOnCurrentPage('x1')
    const r = screenOfInspect({ success: false, message: real.error })
    expect(r.reason).toBe('other-page')
    expect(r.pageName).not.toMatch(/[<>"]/)
    expect(r.pageName).toContain('page')
    expect(r.pageName).toContain('b')
  })
})

describe('SRS-16 AC-5 screensOfTree and pickReviewScreen (FR-5.2, FR-5.3)', () => {
  const tree = () => page([
    board('A', 0, 0, 400, 300, [rect('a1', 0, 0, 10, 10), board('inner', 10, 10, 100, 100, [text('deep', 20, 20, 30, 10)])]),
    board('B', 500, 0, 800, 600, [rect('b1', 500, 0, 10, 10)]),
    rect('loose', 2000, 0, 5, 5),
  ])
  const w = (id, owner) => ({ key: `k${id}`, rule: 'B-1', level: 'warning', shapes: [{ id }], owner: { id: owner } })
  const ctxOf = (ids, extra = {}) => ({ touchedIds: ids, createdIds: [], global: false, baseline: { status: 'ok', keys: [] }, reasons: [], overflow: false, ...extra })

  it('SRS-16 AC-5: top-level boards with every id below; a non-page tree gives none', () => {
    const s = screensOfTree(tree())
    expect(s.map((x) => x.id)).toEqual(['A', 'B'])
    expect(s[0].ids.has('deep')).toBe(true)
    expect(s[0].area).toBe(120000)
    expect(screensOfTree(board('x', 0, 0, 1, 1))).toEqual([])
    expect(screensOfTree(null)).toEqual([])
  })

  it('SRS-16 AC-5: untouched screens are never picked, also with global true; no context gives null', () => {
    expect(pickReviewScreen({ tree: tree(), findings: [w('b1', 'B'), w('b1', 'B')], context: ctxOf(['A']) })).toBe('A')
    expect(pickReviewScreen({ tree: tree(), findings: [w('b1', 'B')], context: ctxOf([], { global: true }) })).toBeNull()
    expect(pickReviewScreen({ tree: tree(), findings: [], context: ctxOf(['loose']) })).toBeNull()
    expect(pickReviewScreen({ tree: tree(), findings: [], context: null })).toBeNull()
    expect(pickReviewScreen({ tree: null, findings: [], context: ctxOf(['A']) })).toBeNull()
  })

  it('SRS-16 AC-5: global never widens the choice: with a touched screen only it is picked, with no touched screen nothing is', () => {
    expect(pickReviewScreen({ tree: tree(), findings: [w('b1', 'B'), w('b1', 'B')], context: ctxOf(['a1'], { global: true }) })).toBe('A')
    expect(pickReviewScreen({ tree: tree(), findings: [], context: ctxOf(['loose'], { global: true }) })).toBeNull()
  })

  it('SRS-16 AC-5: a created shape deep inside a board picks that board', () => {
    expect(pickReviewScreen({ tree: tree(), findings: [], context: { ...ctxOf([]), createdIds: ['deep'] } })).toBe('A')
  })

  it('SRS-16 AC-5: most warnings wins, then the largest, then tree order; stale warnings do not count', () => {
    const ctx = ctxOf(['a1', 'b1'])
    expect(pickReviewScreen({ tree: tree(), findings: [w('a1', 'A'), w('deep', 'A'), w('b1', 'B')], context: ctx })).toBe('A')
    expect(pickReviewScreen({ tree: tree(), findings: [w('a1', 'A'), { ...w('deep', 'A'), stale: true }, w('b1', 'B')], context: ctx })).toBe('B') // equal after stale: the larger
    expect(pickReviewScreen({ tree: tree(), findings: [], context: ctx })).toBe('B') // none: the larger
    const hint = { ...w('a1', 'A'), level: 'hint' }
    expect(pickReviewScreen({ tree: tree(), findings: [hint, hint], context: ctx })).toBe('B')
  })

  it('SRS-16 AC-5: exclude is respected; all excluded gives null', () => {
    const ctx = ctxOf(['a1', 'b1'])
    expect(pickReviewScreen({ tree: tree(), findings: [], context: ctx, exclude: new Set(['B']) })).toBe('A')
    expect(pickReviewScreen({ tree: tree(), findings: [], context: ctx, exclude: new Set(['A', 'B']) })).toBeNull()
  })

  it('SRS-16 AC-5: a touched shape missing from a truncated tree is no candidate (fail closed)', () => {
    expect(pickReviewScreen({ tree: tree(), findings: [], context: ctxOf(['gone']) })).toBeNull()
  })
})
