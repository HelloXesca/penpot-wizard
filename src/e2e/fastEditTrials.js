// E2E-only: trials of SRS-34 FR-11 before the chat calls it. `panel-fastedit` runs one message through the built code
// with the switches on for that call only; with `answers` the decision request never leaves the panel. With `cases` it
// sends the questions of S-6 for tables given by the driver (paid). Replies hold no name of the design.
import { ASK_MS } from '@/assets/editQuestions'
import { selectionForMessage } from '@/stores/canvasSelectionStore.js'
import { $fastEditsEnabled, setFastEditsEnabled } from '@/stores/settingsStore.js'
import { decide, judgeRoute } from '@/utils/decisionClient.js'
import { editContext, questionsFor } from '@/utils/fastEdit.js'
import { fastEditLog } from '@/utils/fastEditLog.js'
import { currentSettings, tryFastEdit } from '@/utils/fastEditRun.js'
import { fastEditsBuilt, setFastEditsBuilt } from '@/utils/fastEditSwitch.js'

const slim = (answers) => Object.fromEntries(Object.entries(answers).map(([k, a]) => [k, a && (a.p !== undefined ? { p: a.p } : { value: a.value, confidence: a.confidence })]))

/** `shape` may be given by name: its number is looked up in the table of this request. */
function madeUp(given, holdMs) {
  return (request) => {
    const shape = Object.entries(request.questions.shape.criteria).find(([, d]) => d.startsWith(`${given.shape} (`))?.[0] ?? given.shape
    const choice = (value) => ({ type: 'choice', choice: value ?? 'none', confidence: 1 })
    const noul = (p = 0) => ({ type: 'noul', probability: p })
    const answers = {
      operation: choice(given.operation), shape: choice(shape), goal: choice(given.goal), amount: choice(given.amount ?? 'clearly'),
      colour: choice(given.colour), edge: choice(given.edge), alike: noul(given.alike), several: noul(), words: noul(), deletes: noul(),
    }
    const fetchImpl = async () => {
      await new Promise((r) => setTimeout(r, holdMs))
      return { ok: true, status: 200, text: async () => JSON.stringify({ answers }) }
    }
    return decide({ ...request, apiKey: 'made-up', fetchImpl })
  }
}

async function sendCases(cases) {
  const { judge, primaryProvider, keys, valid } = currentSettings()
  const { available, route, reason } = judgeRoute({ judge, primaryProvider, keys, valid })
  if (!available) return { error: reason }
  const out = []
  for (const { no, text, rows, colours } of cases) {
    try {
      const answer = await decide({ judge, route, context: editContext({ text, rows }), questions: questionsFor(rows, colours), timeoutMs: 4 * ASK_MS, mayRepeat: () => false })
      out.push({ no, ms: answer.ms, cost: answer.usage.cost, tokens: answer.usage.inputTokens, answers: slim(answer.answers) })
    } catch (error) {
      out.push({ no, error: error.kind ?? 'error' })
    }
  }
  return { judge, route, out }
}

/** `send`: the messages of the run, so a trial can force a reading (panelTrials.js). */
export async function fastEditTrial({ text, answers, cases, holdMs = 0, stopAfterMs, send }) {
  if (cases) return sendCases(cases)
  const controller = new AbortController()
  const timer = stopAfterMs === undefined ? null : setTimeout(() => controller.abort(), stopAfterMs)
  const started = performance.now()
  const was = fastEditsBuilt()
  setFastEditsBuilt(true)
  try {
    const out = await tryFastEdit(
      { text, selection: selectionForMessage(), signal: controller.signal },
      { send, settings: () => ({ ...currentSettings(), enabled: true }), ...(answers ? { decide: madeUp(answers, holdMs) } : {}) },
    )
    const ms = Math.round(performance.now() - started)
    if (!out.taken) return { ...out, ms }
    const { status, why, edit } = out.result
    return { taken: true, ms, status, ...(why ? { why } : {}), edit, sentence: out.sentence.replace(/"[^"]*"/g, '"…"') }
  } finally {
    clearTimeout(timer)
    setFastEditsBuilt(was)
  }
}

/**
 * `panel-fastedit-set`: the two switches for trials in the chat (E2E build only). `built` shows the row in Models when
 * that page is drawn next and lets the turn try a fast edit; it holds until the panel is loaded again. `on` is the
 * user's stored switch.
 */
export function fastEditSet({ built, on }) {
  if (typeof built === 'boolean') setFastEditsBuilt(built)
  if (typeof on === 'boolean') setFastEditsEnabled(on)
  return { built: fastEditsBuilt(), on: $fastEditsEnabled.get() }
}

/** `panel-fastedit-log`: what the last messages came to. Fixed words and numbers only (SRS-34 FR-11.11). */
export const fastEditLogTrial = () => ({ log: fastEditLog() })
