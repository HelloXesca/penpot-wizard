// E2E-only trial (SRS-34 spike 6.12, way B; never merged). Around one agent turn on a test screen:
//   { op: 'panel-check-undo', step: 'keep', shapeId }   before the turn (or before Fix now, for the control)
//   { op: 'panel-check-undo', step: 'check', shapeId }  after it: checks, sets back in one undo step, reads again
//   { ..., step: 'check', shapeId, dry: true }          the same counts, writes nothing (the control, and agent alone)
//   { op: 'panel-check-undo', step: 'diff', shapeId, against: 'before'|'agent' }  after an undo: what still differs
// Replies hold counts, ids, rule ids and boxes. No names, no texts.
import { sendMessageToPlugin } from '@/utils/pluginUtils.js'
import { ClientQueryType } from '@/types/types'
import { DEFAULT_RULE_IDS } from '@/plugin/beautyLint'
import { better, indexTree, scoreOf } from '@/utils/fixCopy.js'
import { damageOf } from '@/utils/fixGuard.js'
import { expectsOf } from '@/utils/fixPlan.js'
import { lintOptionsOf, pluginWrites, reader } from '@/utils/fixRun.js'
import { changedKeys, checkUndo, countKinds } from './checkUndo.js'

const FIXES = new Set(['move', 'align', 'inset', 'margin', 'resize', 'height', 'separate', 'spacing', 'padding', 'gap', 'radius', 'font-size', 'colour'])
const kept = new Map() // shapeId -> { tree, agent? }

const findingsOf = (tree, opts) => scoreOf(tree, opts).regions.flatMap((r) => r.findings).filter((f) => FIXES.has(f.fix?.action))

/** For the matching of what judges name: rule, shapes and their boxes, seen from the screen's top left. */
function listed(tree, opts, shapeId) {
  const idx = indexTree(tree)
  const screen = idx.get(shapeId)?.node ?? { x: 0, y: 0 }
  const box = (n) => n && [n.x - screen.x, n.y - screen.y, n.width, n.height].map(Math.round)
  return findingsOf(tree, opts).map((f, i) => {
    const ids = (f.fix.moves?.map((m) => m.shapeId) ?? [f.fix.shapeId]).filter((id) => idx.get(id))
    return { i, rule: f.rule, action: f.fix.action, level: f.level, ids, boxes: ids.map((id) => box(idx.get(id).node)), parent: box(idx.get(ids[0])?.parent) }
  })
}

/** Which findings of the start are gone, and how many are new. */
function against(before, tree, opts) {
  const now = new Set(findingsOf(tree, opts).map((f) => f.key))
  const was = findingsOf(before, opts).map((f) => f.key)
  return { gone: was.flatMap((k, i) => (now.has(k) ? [] : [i])), fresh: [...now].filter((k) => !was.includes(k)).length }
}

const differing = (a, b) => {
  const [x, y] = [indexTree(a), indexTree(b)]
  return {
    changed: [...x].filter(([id, h]) => y.has(id) && (changedKeys(h.node, y.get(id).node).length || h.node.characters !== y.get(id).node.characters)).length,
    removed: [...x.keys()].filter((id) => !y.has(id)).length,
    added: [...y.keys()].filter((id) => !x.has(id)).length,
  }
}

/** One write of the set-back in one undo block, kept. Locked shapes are left out and counted. */
async function writeBack(before, after, writes, send) {
  let list = writes
  let locked = 0
  for (let attempt = 0; attempt < 2 && list.length; attempt += 1) {
    const message = pluginWrites(after.tree, { writes: list, ...expectsOf(after.tree, list) })
    // a text that is sized gets the growing it had before the turn, not a fixed box
    const start = indexTree(before)
    const now = indexTree(after.tree)
    message.writes.forEach((w, i) => {
      if (w.growType === undefined) return
      w.growType = start.get(w.id).node.growType
      message.expects[i].growType = now.get(w.id).node.growType
    })
    const runId = `check-undo-${Date.now()}`
    const reply = await send(ClientQueryType.PLAN_WRITE, { runId, pageId: after.scope?.pageId, shapeIds: message.writes.map((w) => w.id), ...message, fromPanel: true })
    const status = reply?.payload?.status
    if (status === 'written') {
      await send(ClientQueryType.PLAN_SETTLE, { runId, keep: true, fromPanel: true })
      return { status, written: list.length, locked }
    }
    const refused = reply?.payload?.locked ?? []
    if (status !== 'refused' || !refused.length) return { status: status ?? 'failed', written: 0, locked }
    locked += refused.length
    list = list.filter((w) => !refused.includes(w.id))
  }
  return { status: 'nothing', written: 0, locked }
}

export async function checkUndoTrial({ step, shapeId, dry, against: base = 'before', send = sendMessageToPlugin }) {
  const read = reader({ send, shapeIds: [shapeId], rules: DEFAULT_RULE_IDS })
  const page = await read()
  const opts = { lintOptions: lintOptionsOf(page, DEFAULT_RULE_IDS) }
  if (step === 'keep') {
    kept.set(shapeId, { tree: page.tree })
    return { shapes: indexTree(page.tree).size, truncated: page.truncated === true, score: scoreOf(page.tree, opts).score, findings: listed(page.tree, opts, shapeId) }
  }
  const start = kept.get(shapeId)
  if (!start) return { error: 'nothing kept for this shape: run step keep first (a reload of the plugin forgets it)' }
  if (step === 'diff') return differing(base === 'agent' ? start.agent : start.tree, page.tree)
  if (step !== 'check') return { error: 'step: keep, check or diff' }

  const t0 = performance.now()
  const checked = checkUndo(start.tree, page.tree, opts)
  const checkMs = Math.round(performance.now() - t0)
  start.agent = page.tree
  const out = {
    checkMs,
    truncated: page.truncated === true,
    counts: checked.counts,
    harmFound: checked.harm,
    allSetBack: checked.all,
    writes: checked.writes.length,
    score: checked.score,
    findings: { before: findingsOf(start.tree, opts).length, agent: against(start.tree, page.tree, opts), planned: against(start.tree, checked.tree, opts) },
  }
  if (dry) return { ...out, dry: true }
  const written = checked.writes.length ? await writeBack(start.tree, page, checked.writes, send) : { status: 'nothing', written: 0, locked: 0 }
  const real = checked.writes.length ? await read() : page
  const score = scoreOf(real.tree, opts).score
  return {
    ...out,
    written,
    // on the real page: what harm is left, and whether the screen is better than before the turn
    harmLeft: countKinds(damageOf(start.tree, real.tree, { pageBackground: opts.lintOptions.pageBackground })),
    scoreReal: score,
    better: better(score, checked.score.before),
    checked: against(start.tree, real.tree, opts),
    stillDiffering: differing(start.tree, real.tree),
  }
}
