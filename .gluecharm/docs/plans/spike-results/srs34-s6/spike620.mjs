// SRS-34, spike 6.20: counts again what the spike says about text sizes, the rule for "clearly" and the time limit of a
// reading. The real code with stored data; no network, no Penpot. From the repo root:
// node .gluecharm/docs/plans/spike-results/srs34-s6/spike620.mjs
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { readJson, score } from './score.mjs'

const root = fileURLToPath(new URL('../../../../../', import.meta.url))
const HARM = new Set(['edge', 'outside', 'centre', 'anchor', 'flip', 'bleed', 'cut']) // as in goalEdits.js
const find = (json) => (json?.tree ? json : find(json?.payload ?? json?.result))

const server = await createServer({ root, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } })
try {
  const load = (path) => server.ssrLoadModule(path)
  const { pickEdit, possibleEdits, designValues } = await load('/src/utils/goalEdits.js')
  const { applyWrites, indexTree, scoreOf } = await load('/src/utils/fixCopy.js')
  const { damageOf, guardOf } = await load('/src/utils/fixGuard.js')
  const { DEFAULT_RULE_IDS } = await load('/src/plugin/beautyLint.js')
  const { buildLintTree } = await load('/src/plugin/beautyTree.js')
  const { boardOf, decisionOf } = await load('/src/utils/fastEdit.js')
  const { EDIT_LIMITS } = await load('/src/assets/editQuestions.js')

  const optionsOf = (page) => ({ rules: DEFAULT_RULE_IDS, pageBackground: page.pageBackground, libraryColours: page.libraryColours ?? [], layoutStale: false })
  const textsOf = (tree) => [...indexTree(tree).values()].map((h) => h.node).filter((n) => n.type === 'text' && !n.hidden && n.fontSize)

  // 1. Two drawn screens: what refuses each bigger size
  {
    const page = readJson('spike620-screens.json')
    const { tree } = page
    const lintOptions = optionsOf(page)
    const values = designValues(tree, { libraryColours: lintOptions.libraryColours, typographySizes: tree.typographySizes })
    const base = scoreOf(tree, { lintOptions }).score
    const guard = guardOf(tree)
    const count = { accepted: 0, 'harm and a new warning': 0, 'harm only': 0, 'new warning only': 0 }
    let sizes = 0
    let taken = 0
    const texts = textsOf(tree)
    for (const { id } of texts) {
      const request = { shapeIds: [id], goal: 'bigger', amount: 'clearly' }
      if (pickEdit(tree, request, { lintOptions, budgetMs: Infinity }).status === 'ok') taken += 1
      for (const edit of possibleEdits(tree, request, values, { pageBackground: page.pageBackground }).edits) {
        const next = applyWrites(tree, edit.writes)
        const { score: now } = scoreOf(next, { lintOptions })
        const harm = damageOf(tree, next, { guard, targets: new Set([id]) }).some((d) => HARM.has(d.kind))
        const worse = now[0] > base[0] || now[1] > base[1]
        count[harm ? (worse ? 'harm and a new warning' : 'harm only') : worse ? 'new warning only' : 'accepted'] += 1
        sizes += 1
      }
    }
    console.log(`1. two drawn screens: ${taken} of ${texts.length} texts can be made bigger; ${sizes} sizes: ${JSON.stringify(count)}`)
  }

  // 2. "much bigger" on the stored real screens
  {
    const dir = `${root}src/utils/__tests__/fixScreens/`
    const files = readdirSync(dir).filter((f) => f.startsWith('real-'))
    const count = { texts: 0, 'no size': 0, 'under 25%': 0, '25% or more': 0, 'of these 50% or more': 0 }
    for (const file of files) {
      const page = find(JSON.parse(readFileSync(dir + file, 'utf8')))
      for (const { id, fontSize } of textsOf(page.tree)) {
        const got = pickEdit(page.tree, { shapeIds: [id], goal: 'bigger', amount: 'a-lot' }, { lintOptions: optionsOf(page), budgetMs: Infinity })
        const ratio = got.status === 'ok' ? got.edit.value / fontSize : 0
        count.texts += 1
        count[!ratio ? 'no size' : ratio < 1.25 ? 'under 25%' : '25% or more'] += 1
        if (ratio >= 1.5) count['of these 50% or more'] += 1
      }
    }
    console.log(`2. "much bigger" on ${files.length} real screens: ${JSON.stringify(count)}`)
  }

  // 3. Unsure how much, and the best guess is not "a lot": take "clearly"
  {
    const data = readJson('edits.json')
    for (const [model, file] of [['luna', 'answers-luna-openai.json'], ['luna', 'answers-luna-openrouter.json'], ['jev', 'answers-jev-openrouter.json']]) {
      const limits = EDIT_LIMITS[model]
      const rule = (a, rows) => decisionOf(a.amount.confidence < limits.amount && a.amount.value !== 'a-lot' ? { ...a, amount: { value: 'clearly', confidence: 1 } } : a, rows, limits)
      const [now, then] = [(a, rows) => decisionOf(a, rows, limits), rule].map((decide) => score(data, readJson(file), decide))
      console.log(`3. ${file}: taken ${now.taken} (right ${now.right}), with the rule ${then.taken} (right ${then.right})`)
    }
  }

  // 4. A flat board whose top shape is selected, on a clock that moves `ms` for each shape read: where 150 ms is too short
  for (const ms of [0.4, 0.57]) {
    const fails = (n) => {
      let clock = 0
      const shape = (id, type, parent, more = {}) => Object.defineProperty({ id, type, parent, x: 0, y: 0, width: 40, height: 40, fills: [], ...more }, 'name', { get() { clock += ms; return id } })
      const page = shape('page', 'board', null, { children: [] })
      const board = shape('board', 'board', page, { children: [] })
      page.children.push(board)
      for (let i = 1; i < n; i += 1) board.children.push(shape(`s${i}`, 'rectangle', board))
      const top = board.children.at(-1)
      const pp = { currentPage: { id: 'p', name: 'p', root: page, getShapeById: () => top }, selection: [] }
      const { root: tree } = buildLintTree(pp, { shapeIds: [top.id], need: [], readBudgetMs: 150, minShapes: 200, now: () => clock })
      return boardOf(tree, [top.id]) === null
    }
    let n = 100
    while (!fails(n)) n += 10
    console.log(`4. at ${ms} ms a shape, a reading of 150 ms loses the top shape from about ${n} shapes`)
  }
} finally {
  await server.close()
}
