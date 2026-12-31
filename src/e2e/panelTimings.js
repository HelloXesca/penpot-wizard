// E2E-only (SRS-34 NFR-1 and NFR-2). Times of the panel itself, without a model:
//   panel-stream   an answer of `chars` characters while its last 4 s of text arrive, through the real StreamHandler (T7)
//   panel-chat     one message added to a chat of `messages` made-up messages, up to the next frame (T8)
//   panel-greeting a new chat: until the greeting shows and until the user can type
//   panel-summary  the page block of FR-3: time and counts
// Reached through the `trial` command. Replies hold times and counts, and the length of the greeting, never its text. Nothing is stored, except the
// conversation that `panel-greeting` starts.
import { StreamHandler } from '@/utils/streamingMessageUtils'
import { $streamingMessage, finalizeStreaming, startStreaming } from '@/stores/streamingMessageStore'
import { $activeConversationId, $activeConversationMessages } from '@/stores/activeConversationStore'
import { createNewConversation } from '@/stores/conversationActionsStore'
import { sendMessageToPlugin } from '@/utils/pluginUtils'
import { pageBlock, PAGE_SUMMARY_MS } from '@/utils/pageSummary'
import { ClientQueryType } from '@/types/types'

const now = () => performance.now()
const round = (v) => Math.round(v * 10) / 10
const middle = (list) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)))

const BLOCK = `## Section

A paragraph with **bold words**, a [link](https://example.com) and \`code\` to format.

| Item | Amount | Note |
|---|---|---|
| First | 120 | Steady |
| Second | 75 | Rising |

- One point of the list
- Another point, a bit longer than the first
- The last point

`
/** Tables and lists, exactly `chars` long. */
export const madeUpAnswer = (chars) => BLOCK.repeat(Math.ceil(chars / BLOCK.length)).slice(0, chars)

/** Share of the time in which the panel could do nothing else: gaps between ticks of a message channel. */
function busyMeter() {
  const { port1, port2 } = new MessageChannel()
  let on = true
  let last = now()
  let busy = 0
  let longest = 0
  port1.onmessage = () => {
    const t = now()
    const gap = t - last
    last = t
    if (gap > 2) { busy += gap; longest = Math.max(longest, gap) }
    if (on) port2.postMessage(0)
  }
  port2.postMessage(0)
  return () => { on = false; port1.close(); return { busy, longest } }
}

const needChat = () => {
  if (!$activeConversationId.get() || $streamingMessage.get()) throw new Error('open a chat first, with no answer running')
}

async function streamTrial({ chars = 20000, perSecond = 50, seconds = 4 }) {
  needChat()
  const updates = perSecond * seconds
  const piece = 5
  const text = madeUpAnswer(chars)
  const start = chars - updates * piece
  async function* parts() {
    yield { type: 'text-delta', text: text.slice(0, start) }
    const t0 = now()
    for (let i = 0; i < updates; i += 1) {
      const due = t0 + (i * 1000) / perSecond
      await wait(Math.max(0, due - now()))
      yield { type: 'text-delta', text: text.slice(start + i * piece, start + (i + 1) * piece) }
    }
  }
  startStreaming('e2e-timing', null)
  // SRS-34 FR-4.1: when the shown text changed. Times only.
  const drawnAt = []
  let length = 0
  const unlisten = $streamingMessage.listen((m) => {
    if (!m || m.content.length === length) return
    length = m.content.length
    drawnAt.push(now())
  })
  try {
    const stop = busyMeter()
    const t = now()
    await new StreamHandler(parts()).handleStream()
    await frame()
    const ms = now() - t
    const { busy, longest } = stop()
    const gaps = drawnAt.slice(1).map((at, i) => at - drawnAt[i])
    const intervalMs = gaps.length ? Math.round(middle(gaps)) : null
    return { draws: drawnAt.length, intervalMs, chars, updates, ms: Math.round(ms), busyPercent: Math.round((100 * busy) / ms), longestMs: round(longest), shown: document.body.textContent.includes('Another point, a bit longer') }
  } finally {
    unlisten()
    finalizeStreaming()
  }
}

async function chatTrial({ messages = 120, runs = 5 }) {
  needChat()
  const real = $activeConversationMessages.get()
  const made = (i) => ({ id: `e2e-${i}`, role: i % 2 ? 'assistant' : 'user', content: i % 2 ? madeUpAnswer(2500) : 'A short question about the design', timestamp: new Date(), isStreaming: false })
  try {
    const add = []
    let t = now()
    $activeConversationMessages.set(Array.from({ length: messages }, (_, i) => made(i)))
    await frame()
    const openMs = round(now() - t)
    for (let i = 0; i < runs; i += 1) {
      await wait(300)
      t = now()
      $activeConversationMessages.set([...$activeConversationMessages.get(), made(messages + i)])
      await frame()
      add.push(round(now() - t))
    }
    return { messages, openMs, addMs: add, median: middle(add) }
  } finally {
    $activeConversationMessages.set(real)
  }
}

/**
 * A new chat, up to the frame that shows it: the time until the greeting is in the list and until the text field is
 * open (no answer running). `modelCalls` is the number of answers started meanwhile: 0 with a written greeting.
 */
async function greetingTrial({ agentId = 'penpot-wizard' }) {
  const started = new Set()
  const t = now()
  const stop = $streamingMessage.listen((m) => { if (m) started.add(m.id) })
  try {
    await createNewConversation(agentId)
    await frame()
    const ms = Math.round(now() - t)
    const greeting = $activeConversationMessages.get().find((m) => m.role === 'assistant')
    return { shownMs: greeting ? ms : null, readyMs: $streamingMessage.get() ? null : ms, modelCalls: started.size, chars: String(greeting?.content ?? '').length }
  } finally {
    stop()
  }
}

/** The page block of SRS-34 FR-3 as the panel would get it now: the time and counts, never a name. */
async function summaryTrial() {
  const t = now()
  let reply = null
  try {
    reply = await sendMessageToPlugin(ClientQueryType.PAGE_SUMMARY, null, { timeoutMs: PAGE_SUMMARY_MS })
  } catch {
    // no answer in time: no block
  }
  const ms = round(now() - t)
  const data = reply?.success ? reply.payload : null
  const block = pageBlock(data)
  return {
    ms,
    hasBlock: !!block,
    boards: data?.boards?.length ?? null,
    moreBoards: data?.moreBoards ?? null,
    tokenSets: data?.tokenSets?.length ?? null,
    freeX: data?.free?.x ?? null,
    freeY: data?.free?.y ?? null,
    chars: block.length,
  }
}

export const TIMING_STEPS = { 'panel-stream': streamTrial, 'panel-chat': chatTrial, 'panel-greeting': greetingTrial, 'panel-summary': summaryTrial }
