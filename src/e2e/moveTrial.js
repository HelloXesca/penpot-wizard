// E2E-only (SRS-25 AC-12 and NFR-1): one move of the open E2E file through the real store, with the time of
// each message and the boxes of every page before and after. The trial approves the plan itself.
import { sendMessageToPlugin } from '@/utils/pluginUtils.js'
import { $dsMove, __setDsMoveTransport, approve, checkRecord, makePlan, startRun } from '@/stores/dsMoveStore.js'
import { PluginMessageType } from '@/types/types'
import { relocationBuilt, setRelocationBuilt } from '@/utils/relocationSwitch.js'

const trial = async (op, args = {}) => {
  const res = await sendMessageToPlugin('E2E_TRIALS', { op, ...args })
  if (!res?.success) throw new Error(res?.message ?? `The trial op ${op} failed.`)
  return res.payload
}

async function boxes() {
  const { pages } = await trial('pages')
  const out = {}
  for (const page of pages) out[page.name] = (await trial('ds-measure', { pageId: page.id })).boxes
  return out
}

export async function moveTrial() {
  // it approves a move by itself: refused on any file that is not a test file, before anything is read
  await trial('ds-testfile')
  // relocation is switched off for users: on in the panel and in the plugin for this trial only
  const wasHere = relocationBuilt()
  const { was } = await trial('ds-move-switch', { on: true })
  setRelocationBuilt(true)
  try {
    return await measured()
  } finally {
    setRelocationBuilt(wasHere)
    await trial('ds-move-switch', { on: was })
  }
}

function offWithFile(event) {
  if (event.data?.type !== PluginMessageType.FILE_CHANGE || event.data.payload?.event !== 'filechange') return
  relocationTrial({ on: false }).catch(() => {}) // the panel is off at once below, whatever the plugin says
  setRelocationBuilt(false)
}

/**
 * Relocation on (or off) in the panel and in the plugin until the plugin is closed, for a trial by hand with the buttons,
 * the messages and the agents (part 6.9 of the plan). Like the trial above only on a test file. After a reload it is off
 * again: switching it on then also looks for an interrupted move, as opening the plugin would. Another file, or a new
 * name of this one, may be a real design: it is off from then on. Off works on every file.
 */
export async function relocationTrial({ on = true } = {}) {
  if (on) await trial('ds-testfile')
  await trial('ds-move-switch', { on })
  setRelocationBuilt(on)
  window.removeEventListener('message', offWithFile)
  if (on) {
    window.addEventListener('message', offWithFile)
    await checkRecord()
  }
  return { on: relocationBuilt(), notice: $dsMove.get().notice?.kind ?? null }
}

async function measured() {
  const sent = []
  const before = await boxes()
  __setDsMoveTransport(async (type, payload) => {
    const t = performance.now()
    const res = await sendMessageToPlugin(type, payload)
    const { fixed, skipped, failed, unknown, why } = res?.payload ?? {}
    const outcome = Object.entries({ fixed, skipped, failed, unknown }).find(([, ids]) => ids?.length)?.[0]
    sent.push({ type, ms: Math.round(performance.now() - t), unit: payload?.target?.id, outcome, why })
    return res
  })
  try {
    await makePlan()
    const { plan, notice } = $dsMove.get()
    if (!plan) return { units: [], notice: notice?.kind ?? null }
    approve()
    await startRun()
    const { state, run } = $dsMove.get()
    const longest = sent.reduce((a, b) => (b.ms > a.ms ? b : a))
    return {
      state,
      run,
      left: plan.left.map((u) => u.why),
      units: sent.filter((m) => m.unit).map(({ unit, ms, outcome, why }) => ({ unit, ms, outcome, why })),
      longest: { type: longest.type, ms: longest.ms },
      before,
      after: await boxes(),
    }
  } finally {
    __setDsMoveTransport(null)
  }
}
