// E2E-only (SRS-34 FR-8, the free trial of build-screens): the real tool, plugin, script queue and boards,
// with stand-in Drawers instead of models. Reached through the `trial` command: { op: 'panel-build', ... }.
// Replies hold counts, times, ids and error types.
import { runScript } from '@/codeMode/runScript.js'
import { buildScreens } from '@/assets/tools/buildScreensTool'
import { sendMessageToPlugin } from '@/utils/pluginUtils.js'
import { createLimiter, MAX_DRAWERS, MIN_SCREENS, MAX_SCREENS, BUILD_SCREENS_AGENT_IDS, PAGE_CHANGED } from '@/utils/screenBuild'
import { relocationBuilt, setRelocationBuilt } from '@/utils/relocationSwitch.js'
import { $streamingMessage, startStreaming, addToolCall, updateToolCall, finalizeStreaming } from '@/stores/streamingMessageStore'
import { addMessageToActive } from '@/stores/activeConversationStore'
import { resetTurnBudget } from '@/stores/turnBudget'
import { ClientQueryType } from '@/types/types'
import { SPEED_PAGE_PREFIX } from './speedPrompts.js'

const CALL_ID = 'e2e-build'
const AGENT_ID = 'penpot-wizard'
const DIRECTORS = ['web-projects-director', 'penpot-wizard']

/** Gives the two directors `build-screens`, or takes it back, until the panel is loaded again. */
export function panelBuildSet({ on } = {}) {
  if (typeof on === 'boolean') {
    BUILD_SCREENS_AGENT_IDS.splice(0, Infinity, ...(on ? DIRECTORS : []))
    // agents are made once: this rebuilds them and leaves relocation as it is
    setRelocationBuilt(relocationBuilt())
  }
  return { agents: [...BUILD_SCREENS_AGENT_IDS] }
}

/** The script of one stand-in step: 20 rectangles and a text in the board, then a pause. */
export const standInCode = (boardId, part, pauseMs) => `
const board = penpot.currentPage.getShapeById(${JSON.stringify(boardId)});
for (let i = 0; i < 20; i++) {
  const r = penpot.createRectangle();
  r.resize(20, 20);
  r.x = board.x + 20 + (i % 10) * 30;
  r.y = board.y + ${part * 100} + Math.floor(i / 10) * 30;
  board.appendChild(r);
}
const t = penpot.createText("Part ${part}");
if (t) { t.x = board.x + 20; t.y = board.y + ${part * 100} + 70; board.appendChild(t); }
for (let left = ${pauseMs}; left > 0; left -= 5000) await utils.sleep(Math.min(left, 5000));
return 1;
`

/** What one read of the file said of the boards: numbers and flags only. */
const readOf = (reply, boardIds, ms) => {
  const top = reply?.payload?.pages?.flatMap((p) => p.children ?? []) ?? []
  const found = top.filter((n) => boardIds.includes(n.id))
  return {
    ms,
    success: !!reply?.success,
    nodeCount: reply?.payload?.nodeCount ?? null,
    truncatedReason: reply?.payload?.truncatedReason ?? null,
    found: found.length,
    counted: found.filter((n) => !n.childrenTruncated || n.childCount !== undefined).length,
  }
}

/**
 * @param {{ screens?: number, widths?: number[], fail?: number, empty?: number, slowMs?: number,
 *   stopAfterMs?: number, chat?: boolean, blind?: boolean }} args `fail` and `empty` are screen numbers, from 1;
 * `blind` answers every read of the file with a failure, as one that cannot count the boards
 */
export async function panelBuild({ screens = 4, widths = [], fail, empty, slowMs = 300, stopAfterMs, chat, blind } = {}, deps = {}) {
  const { send = sendMessageToPlugin, run = runScript, now = () => performance.now() } = deps
  if (!Number.isInteger(screens) || screens < MIN_SCREENS || screens > MAX_SCREENS) {
    return { error: `screens must be ${MIN_SCREENS} to ${MAX_SCREENS}` }
  }
  if ($streamingMessage.get()) return { error: 'an agent is working: wait for it to end' }
  const before = await send(ClientQueryType.PAGE_SUMMARY, null)
  if (!String(before?.payload?.pageName ?? '').startsWith(SPEED_PAGE_PREFIX)) {
    return { error: `only on a page whose name starts with ${SPEED_PAGE_PREFIX}` }
  }

  const t0 = now()
  const since = () => Math.round(now() - t0)
  const scripts = []
  const reads = []
  const boardIds = []
  let running = 0
  let maxAtOnce = 0
  let boardsMs = null

  const runDrawer = async ({ query, parentToolCallId, abortSignal, screenPage }) => {
    const n = Number(query.screen.name.split(' ')[1])
    boardIds[n - 1] = query.board.id
    running += 1
    maxAtOnce = Math.max(maxAtOnce, running)
    try {
      if (n === empty) return 'Drew nothing'
      for (const part of [1, 2]) {
        const toolCallId = `${parentToolCallId}:s${part}`
        const input = { description: `Draw part ${part} of screen ${n}`, code: standInCode(query.board.id, part, slowMs) }
        addToolCall({ toolCallId, toolName: 'run-script', state: 'started', input }, parentToolCallId)
        const askedMs = since()
        // the page guard, as run-script passes it on for a real Drawer
        const r = await run({
          pageId: screenPage?.id,
          code: input.code, signal: abortSignal, toolCallId,
          agentCodeMode: { engine: 'plugin', limits: { timeoutMs: Math.min(300000, 20000 + slowMs) } },
        })
        if (screenPage && r.error?.message.includes(PAGE_CHANGED)) r.error = { type: 'Aborted', message: screenPage.refused() }
        updateToolCall(toolCallId, { state: r.success ? 'success' : 'error', output: r })
        scripts.push({
          screen: n, part, askedMs, waitMs: Math.max(0, since() - askedMs - Math.round(r.stats?.durationMs ?? 0)),
          ok: r.success, errorType: r.error?.type ?? null, saved: r.saved ?? null,
        })
        if (!r.success) throw new Error(r.error?.message ?? 'The script failed.')
        if (n === fail) throw new Error('Stand-in failure')
      }
      return 'Stand-in report'
    } finally {
      running -= 1
    }
  }

  const stop = new AbortController()
  const timer = stopAfterMs === undefined ? undefined : setTimeout(() => stop.abort(), stopAfterMs)
  resetTurnBudget()
  startStreaming(CALL_ID, AGENT_ID)
  addToolCall({ toolCallId: CALL_ID, toolName: 'build-screens', state: 'started', input: { screens } })
  let result
  try {
    result = await buildScreens({
      style: 'Stand-in',
      screens: Array.from({ length: screens }, (_, i) => ({ name: `Screen ${i + 1}`, width: widths[i] ?? 390, height: 844, content: 'Stand-in' })),
    }, { toolCallId: CALL_ID, abortSignal: stop.signal, experimental_context: { delegationChain: [AGENT_ID] } }, {
      send: async (type, payload) => {
        const asked = since()
        const read = type === ClientQueryType.GET_FILE_TREE
        const reply = read && blind ? { success: false, message: 'Blind trial' } : await send(type, payload)
        if (read) reads.push(readOf(reply, boardIds, since() - asked))
        if (type === ClientQueryType.SCREEN_BOARDS && !payload.removeEmpty) {
          boardsMs = since()
          reply?.payload?.boards?.forEach((b, i) => { boardIds[i] = b.id })
        }
        return reply
      },
      runDrawer,
      places: createLimiter(MAX_DRAWERS),
    })
    updateToolCall(CALL_ID, { state: 'success', output: result })
  } finally {
    clearTimeout(timer)
    const message = finalizeStreaming()
    if (chat && message) addMessageToActive(message)
  }

  const after = await send(ClientQueryType.PAGE_SUMMARY, null)
  const boards = (after?.payload?.boards ?? []).filter((b) => boardIds.includes(b.id))
    .map(({ name, x, y, width, height }) => ({ name, x, y, width, height })).sort((a, b) => a.x - b.x)
  return {
    success: result.success,
    message: result.message,
    screens: result.payload?.screens?.map((s) => ({ name: s.name, status: s.status, layout: s.layout, reason: s.reason ?? null })) ?? [],
    boardsMs,
    boards,
    gaps: boards.slice(1).map((b, i) => b.x - (boards[i].x + boards[i].width)),
    maxAtOnce,
    scripts,
    reads,
    busy: scripts.some((s) => s.errorType === 'Busy'),
    totalMs: since(),
  }
}
