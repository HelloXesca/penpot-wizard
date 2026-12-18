// SRS-5 §10: model-based checks tying the code to the Lean model in specs/lean/srs5.
// Seeded random inputs; each test asserts the JS code satisfies the matching Lean theorem.
// Bounded random testing, not proof.
// @covers SRS-5 FR-2.1 FR-2.2 FR-2.3 FR-3.1 FR-3.2 FR-3.3 FR-4.3
import { describe, it, expect, vi } from 'vitest'

vi.mock('ai', () => ({ generateImage: vi.fn() }))
vi.mock('@/utils/modelUtils', () => ({ createImageModelInstance: vi.fn() }))
vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: vi.fn() }))
vi.mock('@/stores/settingsStore', async () => {
  const { atom } = await import('nanostores')
  return {
    $availableImageModels: atom([]), $selectedImageModel: atom(''), $openrouterApiKey: atom(''),
    $availableModels: atom([]), $selectedLanguageModel: atom('m'),
  }
})

import { pickImageSize } from '@/utils/imageUtils'
import { analyzeLayout } from '@/plugin/layoutCheck.js'

function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1))

// Lean `supported` and `budgetOk` (Srs5/ImageSize.lean).
const SUPPORTED = {
  'gpt-image-2.6-flare': ['1024x1024', '1536x1024', '1024x1536'],
  'dall-e-3': ['1024x1024', '1792x1024', '1024x1792'],
  'dall-e-2': ['256x256', '512x512', '1024x1024'],
}
const budgetOk = (s) => {
  const [w, h] = s.split('x').map(Number)
  return w % 16 === 0 && h % 16 === 0 && w <= 3840 && h <= 3840 && w <= 3 * h && h <= 3 * w
    && w * h >= 655360 && w * h <= 8294400
}

describe('SRS-5 model: image sizes (Lean ImageSize)', () => {
  it('pick_supported, pick_gpt_budget, pick_landscape/portrait on 5000 random shapes', () => {
    const r = rng(5)
    for (let i = 0; i < 5000; i += 1) {
      const w = r() < 0.05 ? 0 : int(r, 1, 6000)
      const h = r() < 0.05 ? 0 : int(r, 1, 6000)
      for (const [model, list] of Object.entries(SUPPORTED)) {
        const s = pickImageSize(w, h, model)
        expect(list).toContain(s)
        const [sw, sh] = s.split('x').map(Number)
        if (w > 0 && h > 0 && 5 * w >= 6 * h) expect(sw).toBeGreaterThanOrEqual(sh)
        if (w > 0 && h > 0 && 6 * w <= 5 * h) expect(sw).toBeLessThanOrEqual(sh)
        if (model.startsWith('gpt-image')) expect(budgetOk(s)).toBe(true)
      }
    }
    expect(budgetOk('512x512')).toBe(false) // old_512_rejected
  })
})

// Random flat layouts inside one non-clipping root; some shapes nested in a content board.
function randomLayout(r) {
  const n = int(r, 2, 8)
  const kids = []
  for (let i = 0; i < n; i += 1) {
    const x = int(r, 0, 300); const y = int(r, 0, 300)
    const w = int(r, 1, 200); const h = int(r, 1, 200)
    const kind = r()
    if (kind < 0.4) kids.push({ id: `t${i}`, name: `t${i}`, type: 'text', x, y, width: w, height: h, content: true })
    else if (kind < 0.85) kids.push({ id: `r${i}`, name: `r${i}`, type: 'rectangle', x, y, width: w, height: h, opaque: r() < 0.8 })
    else kids.push({ id: `b${i}`, name: `b${i}`, type: 'board', x, y, width: w, height: h, clip: false, opaque: true, content: true,
      children: [{ id: `b${i}c`, name: `b${i}c`, type: 'rectangle', x, y, width: w, height: h, opaque: true }] })
  }
  return { id: 'root', name: 'root', type: 'board', x: -1000, y: -1000, width: 3000, height: 3000, clip: false, children: kids }
}
const overlaps = (a, b) => a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1
const contains = (b, a) => b.x <= a.x && a.x + a.width <= b.x + b.width && b.y <= a.y && a.y + a.height <= b.y + b.height

describe('SRS-5 model: layout check (Lean Layout)', () => {
  it('right_order_quiet, own_children_ignored, full_cover_flagged on 3000 random layouts', () => {
    const r = rng(42)
    for (let k = 0; k < 3000; k += 1) {
      const root = randomLayout(r)
      const res = analyzeLayout(root, { maxIssues: 1000 })
      const covered = new Map(res.issues.filter((i) => i.type === 'covered').map((i) => [i.shape.id, i]))
      // paint order of the top-level shapes and their descendants
      const flat = []
      for (const c of root.children) { flat.push({ s: c, anc: [] }); for (const g of c.children || []) flat.push({ s: g, anc: [c.id] }) }
      flat.forEach(({ s }, i) => {
        if (!s.content) return
        const later = flat.slice(i + 1)
        const cands = later.filter(({ s: o, anc }) => o.opaque && !anc.includes(s.id) && overlaps(s, o))
        if (cands.length === 0) expect(covered.has(s.id)).toBe(false) // right_order_quiet / own_children_ignored
        const full = later.find(({ s: o, anc }) => o.opaque && !anc.includes(s.id) && contains(o, s))
        if (full && s.width > 2 && s.height > 2) expect(covered.get(s.id)?.severity).toBe('error') // full_cover_flagged
      })
    }
  })

  it('inside_not_clipped: content inside its clipping board is never reported clipped', () => {
    const r = rng(7)
    for (let k = 0; k < 2000; k += 1) {
      const bw = int(r, 50, 400); const bh = int(r, 50, 400)
      const w = int(r, 1, bw); const h = int(r, 1, bh)
      const x = int(r, 0, bw - w); const y = int(r, 0, bh - h)
      const res = analyzeLayout({ id: 'b', name: 'b', type: 'board', x: 0, y: 0, width: bw, height: bh, clip: true,
        children: [{ id: 't', name: 't', type: 'text', x, y, width: w, height: h, content: true }] })
      expect(res.issues.filter((i) => i.type === 'clipped')).toEqual([])
    }
  })
})

describe('SRS-5 model: preview cache (Lean Cache)', () => {
  it('remember_bounded and remember_new_available over 2000 random call sequences', async () => {
    const { sendMessageToPlugin } = await import('@/utils/pluginUtils')
    const { renderPreview, previewToModelOutput, clearPreviewCache } = await import('@/assets/tools/previewTools.js')
    sendMessageToPlugin.mockResolvedValue({ success: true, payload: { shapeId: 's', name: 'S', width: 1, height: 1, mediaType: 'image/png', data: new Uint8Array([1]) } })
    const r = rng(9)
    for (let seq = 0; seq < 200; seq += 1) {
      clearPreviewCache()
      const ids = []
      for (let step = 0; step < 10; step += 1) {
        const id = `c${int(r, 0, 15)}`
        const out = await renderPreview({ shapeId: 's' }, { toolCallId: id })
        if (!ids.includes(id)) ids.push(id)
        expect(previewToModelOutput({ toolCallId: id, output: out }).type).toBe('content') // newest available
        const held = ids.filter((x) => previewToModelOutput({ toolCallId: x, output: out }).type === 'content')
        expect(held.length).toBeLessThanOrEqual(8) // bounded
      }
    }
  })
})
