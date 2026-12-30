// A fake world for the SRS-16 channel tests (judgeTools, beautyReview.judge, judgeChannels.model):
// a page tree, the lint of each screen, look-at's inspect answers and the judge's fake deps.
// No network: every request goes to the fake decide of judgeCascadeFixtures.
import { vi } from 'vitest'
import { page, board, rect, text } from '@/plugin/__tests__/beautyFixtures'
import { fakeDeps, finding, noNetwork } from '@/utils/__tests__/judgeCascadeFixtures'
import { createJudgeCache } from '@/utils/judgeCascade'
import { setOld } from './guardrailsTestKit'

export { noNetwork }
export const choice = (value, confidence = 0.9) => ({ type: 'choice', value, confidence, probabilities: {} })
export const noul = (p) => ({ type: 'noul', p })

/** Two screens, A (small, with a text) and B (larger), and a loose rectangle that is no screen. */
export const makeTree = () => page([
  board('A', 0, 0, 400, 300, [rect('a1', 0, 0, 10, 10), board('a-card', 20, 20, 100, 100, [text('a-deep', 30, 30, 40, 10)])], { name: 'Screen A' }),
  board('B', 500, 0, 800, 600, [rect('b1', 500, 0, 10, 10)], { name: 'Screen B' }),
  rect('loose', 2000, 0, 5, 5),
])

let n = 0
/** A hint about the balance of a screen: with the answer heavy_left it is Confirmed. Key accepted by SRS-15. */
export const balanceFinding = (screenId, over = {}) => {
  n += 1
  return finding('B-7', screenId, { key: `kbal${screenId.toLowerCase()}${n.toString(36)}`, shapes: [{ id: `${screenId.toLowerCase()}1`, name: 'x' }], name: `Screen ${screenId}`, ...over })
}
export const warningFinding = (screenId, over = {}) => balanceFinding(screenId, { rule: 'B-4', level: 'warning', ...over })

const pathTo = (node, id, acc = []) => {
  const here = [...acc, node]
  if (node.id === id) return here
  for (const c of node.children ?? []) {
    const r = pathTo(c, id, here)
    if (r) return r
  }
  return null
}

/**
 * @param {{ store: object, J: object, settings: object, G: object }} mods beautyLintStore, judgeStore, settingsStore, guardrailRoutingStore
 */
export function createWorld({ store, J, settings, G }, opts = {}) {
  const w = {
    tree: opts.tree ?? makeTree(),
    findings: opts.findings ?? {}, // screen id -> the lint findings of that screen
    otherPage: {}, // shape id -> { name, page }
    baselineFindings: [],
    lints: [],
    inspects: [],
    lintError: null,
    transportError: null,
    route: { available: true, route: 'openrouter', needs: null },
    context: { touchedIds: ['A', 'a1'], createdIds: ['A'], baseline: { status: 'ok', keys: [] }, global: false, reasons: [], overflow: false },
    fx: null,
  }
  w.setFx = (fxOpts = {}) => {
    w.fx = fakeDeps({ cache: createJudgeCache(), ...fxOpts })
    const { decide, picture, now, cache } = w.fx.deps
    J.__setJudgeDeps({ decide, picture, now, cache })
    G.__setDecisionRoute(() => w.route)
    return w.fx
  }
  w.setFx(opts.fx ?? {})
  store.setLintRunner(async (req) => {
    w.lints.push(req)
    if (w.lintError) throw w.lintError
    const isPage = req.scope === 'page'
    const screenId = req.shapeIds?.[0]
    // the baseline lint of beginSuggestionTurn (a read budget is set) sees the page before the turn's changes
    const fs = isPage && req.readBudgetMs !== undefined && !req.row ? w.baselineFindings : isPage ? Object.values(w.findings).flat() : (w.findings[screenId] ?? [])
    return {
      requestId: req.requestId, scope: { kind: isPage ? 'page' : 'shapes', pageId: 'p1', pageName: 'Home' }, checked: 3, findings: fs,
      units: screenId ? [{ id: screenId, name: `Screen ${screenId}`, shapes: 3 }] : [], truncated: false, dropped: 0, layout: 'ok', rules: req.rules,
      ...(req.withTree ? { tree: w.tree } : {}),
    }
  })
  J.__setJudgeTransport(async (_type, payload) => {
    w.inspects.push(payload)
    if (w.transportError) throw w.transportError
    const id = payload.shapeIds[0]
    const other = w.otherPage[id]
    if (other) return { success: false, message: `Shape "${other.name}" is on page "${other.page}". Call open-page first, or ask the user to open it.`, payload: { error: 'x' } }
    const path = pathTo(w.tree, id)
    if (!path) return { success: false, message: `Shape ${id} not found.`, payload: { error: 'x' } }
    if (path.length === 1) return { success: false, message: 'That is the page itself. Use render-preview on a board.', payload: { error: 'x' } }
    const node = path[path.length - 1]
    const ancestors = path.slice(1, -1).reverse().map((a) => ({ id: a.id, name: a.name, type: a.type }))
    return { success: true, payload: { page: { id: 'p1', name: 'Home' }, shapes: [{ id: node.id, name: node.name, type: node.type, box: {}, ancestors }] } }
  })
  store.setSuggestionContextProvider(opts.provider === false ? null : async () => w.context)
  setOld(settings, { judge: true, ...(opts.guardrails ?? {}) })
  return w
}

/** The `<beauty-judgements>` keys listed in a block. */
export const keysOf = (text) => [...String(text).matchAll(/^- \[([jk][0-9a-z]+)\]/gm)].map((m) => m[1])
export const ownKeysOf = (text) => keysOf(text).filter((k) => k.startsWith('j'))
export { vi }
