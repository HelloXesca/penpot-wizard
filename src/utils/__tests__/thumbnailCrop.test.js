// @covers SRS-21 AC-12 (FR-8.9 to FR-8.11, D-22)
import { describe, it, expect } from 'vitest'
import { geoFixture, pngBytes } from '@/components/FileTreePanel/__tests__/geoFixture'
import { buildSurfaceView } from '@/utils/surfaceTree'
import { indexTree } from '@/utils/fileTree'
import {
  SCREEN_MAX_LONG_PX, buildCropPlan, cropBox, cropLayout, exportIdOf, fitSize, intersectBox, isScreenKey,
  rowThumb, screenFrame, screenKey, screenNodeOf, screenScale, thumbKeys,
} from '../thumbnailCrop'

const B = (x, y, width, height) => ({ x, y, width, height })
const planOf = (tree) => buildCropPlan(tree, buildSurfaceView(tree).tree)
const withTree = (mutate) => {
  const t = geoFixture()
  mutate?.(t, t.pages[0].children[0])
  return t
}

describe('SRS-21 AC-12 thumbnail crop (D-22)', () => {
  it('SRS-21 AC-12 screen keys: screenKey, isScreenKey, exportIdOf round trip; a plain id is its own export id', () => {
    expect(screenKey('S')).toBe('screen:S')
    expect(isScreenKey('screen:S')).toBe(true)
    expect(isScreenKey('S')).toBe(false)
    expect(isScreenKey(undefined)).toBe(false)
    expect(exportIdOf(screenKey('S'))).toBe('S')
    expect(exportIdOf('card')).toBe('card')
  })

  it('SRS-21 AC-12 screenNodeOf: a layer at any depth gives its top-level board; the board itself, a layer on the page and a layer under a top-level group give null', () => {
    const t = geoFixture()
    t.pages[0].children.push(
      { id: 'loose', name: 'Loose', type: 'rectangle', paint: true, box: B(500, 0, 50, 50) },
      { id: 'tg', name: 'Top group', type: 'group', box: B(600, 0, 50, 50), children: [{ id: 'tgc', name: 'In group', type: 'text', box: B(600, 0, 10, 10) }] },
    )
    const index = indexTree(t)
    expect(screenNodeOf(index, 'card').id).toBe('S')
    expect(screenNodeOf(index, 'gt').id).toBe('S') // two levels down
    expect(screenNodeOf(index, 'S')).toBeNull()
    expect(screenNodeOf(index, 'loose')).toBeNull()
    expect(screenNodeOf(index, 'tg')).toBeNull()
    expect(screenNodeOf(index, 'tgc')).toBeNull()
    expect(screenNodeOf(index, 'p1')).toBeNull()
    expect(screenNodeOf(index, 'nope')).toBeNull()
  })

  it('SRS-21 AC-12 buildCropPlan: the card (stack) and the button are crop rows of S; texts, the group, the background and the screen are not', () => {
    const { screenOfRow } = planOf(geoFixture())
    expect([...screenOfRow.entries()].sort()).toEqual([['btn', 'S'], ['card', 'S']])
    for (const id of ['lbl', 'ttl', 'grp', 'gt', 'bg', 'off', 'S', 'copy']) expect(screenOfRow.has(id)).toBe(false)
  })

  it('SRS-21 AC-12 buildCropPlan: no crop row for a hidden row, a row on another page, a hidden screen, a screen without a box, a container directly on the page, or a row that does not overlap its screen', () => {
    expect(planOf(geoFixture()).screenOfRow.size).toBe(2) // the baseline has crop rows
    const none = (mutate) => planOf(withTree(mutate)).screenOfRow.size
    const hiddenRows = none((t, S) => { for (const c of S.children) if (['card', 'copy', 'btn'].includes(c.id)) c.hidden = true })
    expect(hiddenRows).toBe(0)
    expect(none((t, S) => { S.hidden = true })).toBe(0)
    expect(none((t, S) => { delete S.box })).toBe(0)
    expect(none((t) => { t.currentPageId = 'p2'; t.pages.push({ id: 'p2', name: 'Two', isCurrent: true, children: [] }) })).toBe(0)
    const loose = withTree((t) => {
      t.pages[0].children = [
        { id: 'loose', name: 'Loose', type: 'rectangle', paint: true, box: B(0, 0, 400, 800), children: [] },
        { id: 'lt', name: 'Text', type: 'text', box: B(10, 10, 50, 20) },
      ]
    })
    expect(planOf(loose).screenOfRow.size).toBe(0)
    const outside = withTree((t, S) => {
      S.children = [
        { id: 'far', name: 'Far', type: 'rectangle', paint: true, box: B(1000, 1000, 100, 100) },
        { id: 'ft', name: 'Far text', type: 'text', box: B(1010, 1010, 40, 20) },
      ]
    })
    expect(planOf(outside).screenOfRow.size).toBe(0)
  })

  it('SRS-21 AC-12 screenScale (FR-8.10): the largest crop-row scale, capped at 2048 px on the longest side, clamped to 0.01..16', () => {
    expect(planOf(geoFixture()).scaleOfScreen.get('S')).toBeCloseTo(256 / 120)
    expect(SCREEN_MAX_LONG_PX).toBe(2048)
    expect(screenScale(B(0, 0, 4000, 1000), 2)).toBeCloseTo(0.512)
    expect(screenScale(B(0, 0, 10, 10), 1e6)).toBe(16)
    expect(screenScale(B(0, 0, 1e6, 10), 5)).toBe(0.01)
    // the largest need among the crop rows decides
    const t = withTree((tree, S) => {
      S.children.push(
        { id: 'tiny', name: 'Tiny', type: 'rectangle', paint: true, box: B(300, 300, 20, 20) },
        { id: 'tt', name: 'Tiny text', type: 'text', box: B(302, 302, 5, 5) },
      )
    })
    expect(planOf(t).scaleOfScreen.get('S')).toBeCloseTo(Math.min(2048 / 800, 256 / 20))
  })

  it('SRS-21 AC-12 thumbKeys: a crop row gives its screen key, a plain row its own id; after the screen failed the crop row gives its own id; order is row order', () => {
    const cropScreenOf = (id) => (id === 'card' || id === 'btn' ? 'S' : null)
    const none = () => 'none'
    expect(thumbKeys(['lbl', 'card', 'btn', 'ttl'], { cropScreenOf, statusOf: none })).toEqual(['lbl', 'screen:S', 'screen:S', 'ttl'])
    const failed = (k) => (k === 'screen:S' ? 'failed' : 'none')
    expect(thumbKeys(['lbl', 'card', 'btn', 'ttl'], { cropScreenOf, statusOf: failed })).toEqual(['lbl', 'card', 'btn', 'ttl'])
    const loading = (k) => (k === 'screen:S' ? 'loading' : 'none')
    expect(thumbKeys(['card'], { cropScreenOf, statusOf: loading })).toEqual(['screen:S'])
  })

  it('SRS-21 AC-12 screenFrame: exact match gives the box; a centre stroke pads the frame; a non-PNG, a truncated header and a size that matches no padding give null', () => {
    const box = B(100, 50, 400, 800)
    expect(screenFrame({ box, scale: 0.5, bytes: pngBytes(200, 400) })).toEqual({ x: 100, y: 50, width: 400, height: 800 })
    const style = { strokes: [{ width: 4, align: 'center' }] }
    expect(screenFrame({ box, scale: 1, bytes: pngBytes(404, 804), style })).toEqual({ x: 98, y: 48, width: 404, height: 804 })
    expect(screenFrame({ box, scale: 0.5, bytes: new Uint8Array([1, 2, 3]) })).toBeNull()
    expect(screenFrame({ box, scale: 0.5, bytes: pngBytes(200, 400).slice(0, 20) })).toBeNull()
    expect(screenFrame({ box, scale: 0.5, bytes: pngBytes(333, 400) })).toBeNull()
    expect(screenFrame({ box, scale: 0.5, bytes: null })).toBeNull()
  })

  it('SRS-21 AC-12 cropLayout: keeps the aspect and maps the row box to image px', () => {
    const L = cropLayout(B(0, 0, 400, 800), B(10, 10, 200, 100), { width: 24, height: 12 })
    expect(L.width).toBe(24)
    expect(L.height).toBe(12)
    expect(L.imgWidth).toBeCloseTo(48)
    expect(L.imgHeight).toBeCloseTo(96)
    expect(L.left).toBeCloseTo(-1.2)
    expect(L.top).toBeCloseTo(-1.2)
    // a frame that starts left of the crop (padding): the image is shifted left by that much
    expect(cropLayout(B(-10, 0, 420, 800), B(0, 0, 100, 100), { width: 50, height: 50 }).left).toBeCloseTo(-5)
  })

  it('SRS-21 AC-12 cropBox: a row partly outside the screen is cut to the part inside; fully outside gives null; zero width or height gives null', () => {
    const frame = B(0, 0, 400, 800)
    expect(cropBox(frame, B(300, 700, 200, 200))).toEqual(B(300, 700, 100, 100))
    expect(cropBox(frame, B(1000, 1000, 10, 10))).toBeNull()
    expect(cropBox(frame, B(400, 0, 10, 10))).toBeNull() // touching only
    expect(cropBox(frame, B(10, 10, 0, 50))).toBeNull()
    expect(cropBox(frame, B(10, 10, 50, 0))).toBeNull()
    expect(intersectBox(null, frame)).toBeNull()
    expect(cropBox(frame, null)).toBeNull()
  })

  it('SRS-21 AC-12 fitSize: longest side 24, the other at least 1, aspect kept', () => {
    expect(fitSize(B(0, 0, 200, 100), 24)).toEqual({ width: 24, height: 12 })
    expect(fitSize(B(0, 0, 1000, 1), 24)).toEqual({ width: 24, height: 1 })
    expect(fitSize(B(0, 0, 50, 100), 24)).toEqual({ width: 12, height: 24 })
  })

  it('SRS-21 AC-12 rowThumb: own status for a plain row, loading while the screen loads, the cropped screen image when ready, own status when the screen failed, failed when there is no overlap', () => {
    const node = { id: 'card', box: B(10, 10, 200, 100) }
    const frame = B(0, 0, 400, 800)
    const mk = (entries) => new Map(Object.entries(entries))
    // plain row
    expect(rowThumb(mk({ card: { status: 'ready', url: 'blob:own' } }), node, null)).toEqual({ key: 'card', status: 'ready', url: 'blob:own', crop: null })
    expect(rowThumb(mk({}), node, null)).toEqual({ key: 'card', status: 'idle', url: null, crop: null })
    // screen loading
    expect(rowThumb(mk({ 'screen:S': { status: 'loading' } }), node, 'S')).toEqual({ key: 'screen:S', status: 'loading', url: null, crop: null })
    expect(rowThumb(mk({}), node, 'S').status).toBe('idle')
    // screen ready
    const ready = rowThumb(mk({ 'screen:S': { status: 'ready', url: 'blob:s', frame } }), node, 'S')
    expect(ready).toEqual({ key: 'screen:S', status: 'ready', url: 'blob:s', crop: { frame, box: B(10, 10, 200, 100) } })
    // screen failed: the row's own thumbnail, whatever its state
    const failedScreen = { status: 'failed' }
    for (const own of [undefined, { status: 'loading' }, { status: 'ready', url: 'blob:own' }, { status: 'failed' }]) {
      const thumbs = mk({ 'screen:S': failedScreen, ...(own ? { card: own } : {}) })
      const r = rowThumb(thumbs, node, 'S')
      expect(r.key).toBe('card')
      expect(r.crop).toBeNull()
      expect(r.status).toBe(own?.status ?? 'idle')
      expect(r.url).toBe(own?.url ?? null)
    }
    // screen ready but no overlap
    const far = { id: 'far', box: B(1000, 1000, 10, 10) }
    expect(rowThumb(mk({ 'screen:S': { status: 'ready', url: 'blob:s', frame } }), far, 'S')).toEqual({ key: 'screen:S', status: 'failed', url: null, crop: null })
  })
})
