// E2E-only (checks in Penpot of SRS-15 section 8.8 and SRS-5 V-2). Steps that need the panel: the lint with its
// times, exports with their first and last painted pixel, the background of a text against the exported pixel, and
// the shapes a turn recorded. Reached through the `trial` command: { op: 'check-...' }.
// Replies hold counts, times, ids, names of test shapes and colours. Never a key or a picture.
import { sendMessageToPlugin } from '@/utils/pluginUtils.js'
import { ClientQueryType } from '@/types/types'
import { lintNow } from '@/stores/beautyLintStore.js'
import { RULE_IDS, DEFAULT_RULE_IDS } from '@/plugin/beautyLint'
import { buildIndex } from '@/plugin/designUnits'
import { backgroundUnder, UNKNOWN } from '@/plugin/beautyRules/b4Contrast'
import { composite, toHex } from '@/plugin/colourMath'
import { exportOrigin, pngSize } from '@/utils/lookAt.js'

const median = (list) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null }
const round = (v) => Math.round(v * 100) / 100

/** SRS-15 L-3 and the lint of a fixture. `readBudgetMs` above the default shows the time of a full read. */
export async function lintRuns({ shapeIds, runs = 1, readBudgetMs, waitMs, rules, all = false, findings = true }) {
  const out = []
  let last = null
  for (let i = 0; i < runs; i += 1) {
    last = await lintNow({ scope: shapeIds ? undefined : 'page', shapeIds, rules: rules ?? (all ? RULE_IDS : DEFAULT_RULE_IDS), readBudgetMs, waitMs, timeoutMs: 15000 })
    out.push({ msRead: last.msRead, msRules: last.msRules, msWait: last.msWait, checked: last.checked, truncated: last.truncated, why: last.truncatedReason ?? null, layout: last.layout })
  }
  return {
    median: Object.fromEntries(['msRead', 'msRules', 'msWait'].map((k) => [k, median(out.map((r) => r[k]))])),
    runs: out,
    count: last.findings.length,
    skipped: Object.fromEntries(Object.entries(last.skipped).filter(([, n]) => n)),
    ...(findings ? { findings: last.findings.slice(0, 60).map((f) => ({ key: f.key, rule: f.rule, level: f.level, path: f.owner.path, unit: f.owner.role, text: f.message, measured: f.measured, fix: f.fix, stale: f.stale, ids: (f.shapes ?? []).map((s) => s.id ?? s) })) } : {}),
  }
}

async function pixels(data) {
  const bytes = data instanceof Uint8Array ? data : Uint8Array.from(Object.values(data))
  const size = pngSize(bytes)
  const img = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
  const canvas = new OffscreenCanvas(img.width, img.height)
  const g = canvas.getContext('2d', { willReadFrequently: true })
  g.drawImage(img, 0, 0)
  return { size, width: img.width, height: img.height, bytes: bytes.length, rgba: g.getImageData(0, 0, img.width, img.height).data }
}

/** First and last column and row with a pixel at least `alpha` opaque, in picture px (the last one is exclusive). */
export function inkBox({ rgba, width, height }, alpha = 128) {
  let x0 = Infinity; let y0 = Infinity; let x1 = -1; let y1 = -1
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (rgba[(y * width + x) * 4 + 3] < alpha) continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
  return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 }
}

const exportOf = async (exports) => {
  const r = await sendMessageToPlugin(ClientQueryType.LOOK_AT, { step: 'export', exports }, { timeoutMs: 60000 })
  if (!r?.success) throw new Error(r?.message ?? 'the export failed')
  return r.payload.images
}

/** SRS-15 L-1 and L-6: size, time and painted area of exports, in design px from the shape's own box. */
export async function exportSteps({ shapes, alpha }) {
  const out = []
  for (const { id, scale = 1 } of shapes) {
    const [e] = await exportOf([{ id, scale }])
    if (e.error) { out.push({ id, scale, error: e.error }); continue }
    const p = await pixels(e.data)
    const origin = exportOrigin({ box: e.box, scale, imgW: p.width, imgH: p.height, style: e.style })
    const ink = inkBox(p, alpha)
    out.push({
      id, scale, ms: e.ms, bytes: p.bytes, px: [p.width, p.height],
      box: Object.values(e.box).map(round),
      extra: [round(p.width / scale - e.box.width), round(p.height / scale - e.box.height)],
      how: origin.how, exact: origin.exact,
      // where the paint starts and ends against the box, with the origin look-at works out
      ink: ink && { left: round(origin.x + ink.x0 / scale - e.box.x), top: round(origin.y + ink.y0 / scale - e.box.y), right: round(origin.x + ink.x1 / scale - e.box.x - e.box.width), bottom: round(origin.y + ink.y1 / scale - e.box.y - e.box.height) },
      inkPx: ink,
    })
  }
  return out
}

/** The most common colour of an area, which behind a text is its background. */
export function commonColour({ rgba, width, height }, { x0, y0, x1, y1 }) {
  const seen = new Map()
  for (let y = Math.max(0, y0); y < Math.min(height, y1); y += 1) {
    for (let x = Math.max(0, x0); x < Math.min(width, x1); x += 1) {
      const i = (y * width + x) * 4
      if (rgba[i + 3] < 250) continue
      const k = (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2]
      seen.set(k, (seen.get(k) ?? 0) + 1)
    }
  }
  const top = [...seen].sort((a, b) => b[1] - a[1])[0]
  return top ? { r: (top[0] >> 16) & 255, g: (top[0] >> 8) & 255, b: top[0] & 255 } : null
}

/** SRS-15 L-4: the background FR-11.2 works out for each text of a board against the exported picture. */
export async function backgroundSteps({ boards }) {
  const out = []
  for (const shapeId of boards) {
    const r = await sendMessageToPlugin(ClientQueryType.LINT_DESIGN, { requestId: 'check', shapeIds: [shapeId], need: ['textBounds', 'layout'], fromPanel: true, readBudgetMs: 1000, waitMs: 1000 })
    if (!r?.success) { out.push({ shapeId, error: r?.message }); continue }
    const index = buildIndex(r.payload.tree, {})
    const [e] = await exportOf([{ id: shapeId, scale: 1 }])
    if (e.error) { out.push({ shapeId, error: e.error }); continue }
    const p = await pixels(e.data)
    const o = exportOrigin({ box: e.box, scale: 1, imgW: p.width, imgH: p.height, style: e.style })
    const row = { shapeId, texts: 0, unknown: 0, within2: 0, worst: 0, off: [] }
    for (const info of index.order) {
      if (info.node.type !== 'text') continue
      row.texts += 1
      const bg = backgroundUnder({ index, pageBackground: r.payload.pageBackground }, info)
      if (bg === UNKNOWN) { row.unknown += 1; continue }
      const want = composite(bg.base.colour, bg.layers)
      const got = commonColour(p, { x0: Math.floor(info.box.x0 - o.x), y0: Math.floor(info.box.y0 - o.y), x1: Math.ceil(info.box.x1 - o.x), y1: Math.ceil(info.box.y1 - o.y) })
      if (!got) { row.off.push({ name: info.node.name, reason: 'no opaque pixel' }); continue }
      const d = Math.max(Math.abs(want.r - got.r), Math.abs(want.g - got.g), Math.abs(want.b - got.b))
      if (d <= 2) row.within2 += 1
      else row.off.push({ name: String(info.node.name).slice(0, 30), want: toHex(want), got: toHex(got), d: Math.round(d) })
      row.worst = Math.max(row.worst, Math.round(d))
    }
    row.off = row.off.slice(0, 6)
    out.push(row)
  }
  return out
}

/** SRS-15 L-5: depth and roles of what is on the page. */
export async function unitSteps({ shapeIds }) {
  const r = await sendMessageToPlugin(ClientQueryType.LINT_DESIGN, { requestId: 'check', shapeIds, scope: shapeIds ? undefined : 'page', need: ['textBounds', 'layout'], fromPanel: true, readBudgetMs: 1000, waitMs: 1000 })
  if (!r?.success) throw new Error(r?.message)
  const index = buildIndex(r.payload.tree, {})
  const roles = {}
  let depth = 0
  let thin = 0 // groups and boards with one child
  for (const i of index.order) {
    let d = 0
    for (let p = i.parent; p; p = p.parent) d += 1
    depth = Math.max(depth, d)
    if ((i.node.type === 'group' || i.node.type === 'board') && (i.node.children ?? []).length === 1) thin += 1
  }
  for (const u of index.units) roles[u.role] = (roles[u.role] ?? 0) + 1
  return { shapes: index.order.length, depth, thin, roles, units: index.units.slice(0, 40).map((u) => [u.role, String(u.info.node.name).slice(0, 30)]) }
}

/** SRS-15 L-7: begins or ends a turn, sends one write as a tool would, or reads what was recorded. */
export async function turnStep({ step, type, payload }) {
  if (step === 'begin') return (await sendMessageToPlugin(ClientQueryType.TURN_BEGIN, { label: 'E2E', turnId: `e2e-${Date.now()}` }))?.success
  if (step === 'end') return (await sendMessageToPlugin(ClientQueryType.TURN_END, {}))?.success
  if (step === 'send') {
    if (!Object.values(ClientQueryType).includes(type)) throw new Error('unknown query type')
    const r = await sendMessageToPlugin(type, payload ?? {})
    return { success: r?.success, message: String(r?.message ?? '').slice(0, 1500), payload: JSON.stringify(r?.payload ?? null).slice(0, 2500) }
  }
  return (await sendMessageToPlugin(ClientQueryType.GET_TURN_CHANGES, { fromPanel: true }))?.payload
}

export const CHECK_STEPS = {
  'check-lint': lintRuns,
  'check-export': exportSteps,
  'check-background': backgroundSteps,
  'check-units': unitSteps,
  'check-turn': turnStep,
}
