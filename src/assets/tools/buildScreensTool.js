/**
 * SRS-34 FR-8: build-screens. One message makes an empty board for every screen; then up to 4 Drawers
 * draw them side by side. Scripts still run one at a time (runScript's queue).
 */
import { z } from 'zod'
import { agentIds } from './agentsTools'
import { $activeAgent } from '@/stores/agentsStore'
import { addToolCall, updateToolCall, getAbortSignal, isUserStopRequested } from '@/stores/streamingMessageStore'
import { declinedWatch, takeTurnBudget } from '@/stores/turnBudget'
import { queryAgent } from '@/utils/agentUtils'
import { checkDelegation, chainFromContext } from '@/utils/delegation'
import { sendMessageToPlugin } from '@/utils/pluginUtils'
import { pageBlock } from '@/utils/pageSummary'
import {
  BUILD_SCREENS_ID, SCREEN_CALL, MAX_DRAWERS, MIN_SCREENS, MAX_SCREENS, SKIPPED,
  createLimiter, drawerQuery, screenResult, summaryOf, pageChangedReason, UNCHECKED,
} from '@/utils/screenBuild'
import { ClientQueryType } from '@/types/types'

const DRAWER_ID = 'drawer'
const REASON_CHARS = 300
// SRS-34 FR-8.4: the read of one finished board holds up the scripts of the others, so it is short
const CHECK_READ_MS = 3000
const UNREAD_WHY = 'the board was not read.'
const EMPTY_REASON = 'Nothing was drawn inside its board.'
const GONE_REASON = 'Its board is gone: it was deleted during the build. Do not draw it again unless the user asks.'
const NO_BUDGET_REASON = 'No calls to other agents are left in this message.'
const STOPPED_ANSWER = { success: false, message: 'The user stopped this turn.' }

// D-3, P-5: the places are shared by every call of this panel
const drawerPlaces = createLimiter(MAX_DRAWERS)

const scriptQueue = async (fn, signal) => (await import('@/codeMode/runScript.js')).withScriptQueue(fn, signal)

const size = (max) => z.number().int().min(16).max(max)

const inputSchema = z.object({
  style: z.string().min(1).max(6000).describe('What all screens share (see above).'),
  screens: z.array(z.object({
    name: z.string().min(1).max(80).describe('The board\'s name, for example "2 Transactions". Each name once.'),
    width: size(10000).describe('Width of the board in px.'),
    height: size(20000).describe('Height of the board in px.'),
    content: z.string().min(1).max(4000).describe('What is on this screen, in full.'),
  })).min(MIN_SCREENS).max(MAX_SCREENS).refine(
    (screens) => new Set(screens.map((s) => s.name.trim().toLowerCase())).size === screens.length,
    'Two screens have the same name.',
  ),
})

const description = `
Build ${MIN_SCREENS} to ${MAX_SCREENS} new screens at the same time. Each screen gets its own board and its own Drawer, and up to ${MAX_DRAWERS} Drawers work side by side instead of one after another.

Use it whenever two or more new screens (boards, views, pages of an app or a site) are to be drawn and you know the name, the size and the content of each one. That is the case as soon as the user's message or a plan lists the screens. Then do not ask the Planner or the Designer first, do not draw the screens yourself with run-script, and do not send them one by one with send-query-to-agent.
Do not use it for one screen, for changes to screens that exist, or for components and tokens.

- style: what all the screens share, written once: colours as hex values, font and text sizes, spacing, corner radius, the token set if there is one (when the file has a library and the user did not ask for another look, name the colours, text styles and components to use), and the parts that repeat on several screens (a tab bar, a header) described exactly, so that every Drawer draws them the same. The user's instructions about how to build (SVG icons, layer names, what to check) also go here.
- screens: one entry per screen, in the order they stand on the page from left to right. content says in full what is on that screen. A Drawer reads only the style and its own entry, nothing else of the conversation. Keep it short: what the user said about the screen and what a Drawer cannot guess.

The boards are made first, in one row to the right of everything on the page, 60 px apart. The result has one entry per screen: done, failed or stopped, the board id, the layout check, and the reason if it failed.
More than ${MAX_SCREENS} screens: call it again with the rest when it has returned.
`

const childOutput = ({ status, boardId, layout, reason, report }) => ({
  success: status === 'done',
  message: status === 'done' ? 'Done' : reason ?? 'Stopped',
  payload: { status, boardId, ...(layout !== undefined && { layout }), ...(reason && { reason }), ...(report && { report }) },
})
const closeChild = (childId, screen) => updateToolCall(childId, {
  state: screen.status === 'done' ? 'success' : 'error', output: childOutput(screen),
})

/** One Drawer for one screen. Returns { status, reason?, report? }; never throws. */
async function drawScreen({ screen, board, childId, others, style, page, chain, signal, isStopped, context, runDrawer }) {
  if (isStopped()) return { status: 'stopped' }
  const check = checkDelegation(chain, DRAWER_ID, agentIds())
  if (!check.ok) return { status: 'failed', reason: check.message }
  if (takeTurnBudget('delegations')) return { status: 'failed', reason: NO_BUDGET_REASON }
  // the signal of this Drawer alone: aborted when it ends, so none of its scripts waits or runs on
  const own = new AbortController()
  const abort = () => own.abort()
  // set when a script was refused because another page is open: the screen has failed, and its Drawer ends
  let refused
  const screenPage = {
    id: page.pageId,
    board: { id: board.id, name: screen.name },
    refused: () => {
      refused = pageChangedReason(page.pageName)
      setTimeout(abort) // after the script's result has reached the stream
      return refused
    },
  }
  signal?.addEventListener('abort', abort, { once: true })
  updateToolCall(childId, { state: 'started' })
  try {
    const report = await runDrawer({
      id: DRAWER_ID,
      query: drawerQuery({ screen, board, style, others }),
      parentToolCallId: childId,
      delegationChain: check.chain,
      modelId: context?.modelId,
      turnContext: context?.turnContext,
      page: pageBlock(page, { ownBoard: board }),
      abortSignal: own.signal,
      failOnStreamError: true,
      // a Drawer cut off at its step limit has not finished its screen
      failWhenCut: true,
      screenPage,
    })
    if (isStopped()) return { status: 'stopped' }
    return refused ? { status: 'failed', reason: refused } : { status: 'done', report }
  } catch (error) {
    if (isStopped()) return { status: 'stopped' }
    if (refused) return { status: 'failed', reason: refused }
    return { status: 'failed', reason: String(error?.message ?? error).slice(0, REASON_CHARS) }
  } finally {
    own.abort()
    signal?.removeEventListener('abort', abort)
  }
}

/**
 * How many layers each of the boards holds, read without opening its page (GET_FILE_TREE, SRS-19: read only):
 * a number, or null when it could not be read. `why` says why.
 */
async function countLayers(ask, pageId, ids, readBudgetMs = 8000) {
  const reply = await ask(ClientQueryType.GET_FILE_TREE, { maxDepth: 1, maxNodes: 5000, readBudgetMs })
  const top = reply.success ? reply.payload?.pages?.find((p) => p.id === pageId)?.children ?? [] : []
  const counts = ids.map((id) => {
    const node = top.find((n) => n.id === id)
    if (!node) return null
    // cut off without a count: the time ran out before the board was read
    return node.childrenTruncated ? node.childCount ?? null : node.children?.length ?? 0
  })
  return { counts, why: reply.success ? UNREAD_WHY : reply.message }
}

/**
 * "Done" is said only for a board seen to hold something, so no screen is taken back later. A board that cannot be
 * counted says nothing about the screen: `unchecked` leaves it to the removal of the empty boards.
 */
async function confirmDrawn(ask, pageId, boardId, result) {
  const { counts: [layers] } = await countLayers(ask, pageId, [boardId], CHECK_READ_MS)
  if (layers > 0) return result
  return layers === 0 ? { ...result, status: 'failed', reason: EMPTY_REASON } : { ...result, unchecked: true }
}

/**
 * FR-8.7, FR-8.8: the result of an unchecked screen. The removal kept its board or took it away; when the removal
 * failed, `read` is the count made instead.
 */
function settle({ unchecked, ...result }, id, i, cleared, read) {
  let holds = read?.counts[i]
  if (!read && cleared.payload?.kept?.includes(id)) holds = 1
  if (!read && (cleared.payload?.removed?.includes(id) || cleared.payload?.empty?.includes(id))) holds = 0
  if (holds > 0) return result
  return { ...result, status: 'failed', reason: holds === 0 ? EMPTY_REASON : `${UNCHECKED} ${read?.why ?? UNREAD_WHY}` }
}

/**
 * @param {{ style: string, screens: object[] }} input
 * @param {{ toolCallId?: string, abortSignal?: AbortSignal, experimental_context?: object }} [options]
 * @param {object} [deps] tests and the free trial: send, runDrawer, places, queue
 */
export async function buildScreens({ style, screens }, { toolCallId, abortSignal, experimental_context } = {}, deps = {}) {
  const { send = sendMessageToPlugin, runDrawer = queryAgent, places = drawerPlaces, queue = scriptQueue } = deps
  const signal = abortSignal ?? getAbortSignal()
  const isStopped = () => !!signal?.aborted || isUserStopRequested()
  const ask = async (type, payload) => {
    try {
      // SRS-10 FR-12.3: this tool answers in its own words, so the notice waits for a screen's script
      return await send(type, { ...payload, keepNotice: true })
    } catch (error) {
      return { success: false, message: error?.message ?? String(error) }
    }
  }
  if (isStopped()) return STOPPED_ANSWER
  const chain = chainFromContext(experimental_context, $activeAgent.get())
  const said = declinedWatch() // SRS-38 FR-5.1: a Drawer can ask too

  // FR-8.2: every board exists before the first Drawer starts; the message waits its turn like a script
  const reply = await queue(() => ask(ClientQueryType.SCREEN_BOARDS, {
    screens: screens.map(({ name, width, height }) => ({ name, width, height })),
  }), signal)
  if (reply.aborted) return STOPPED_ANSWER
  const boards = reply.success ? reply.payload?.boards : undefined
  if (!boards) {
    return {
      success: false,
      message: `No screen was started: the boards could not be made. ${reply.message ?? ''}`.trim(),
      payload: { error: 'boards' },
    }
  }
  const { page } = reply.payload

  const children = screens.map((s, i) => `${toolCallId}:${i}`)
  screens.forEach((screen, i) => addToolCall({
    toolCallId: children[i],
    toolName: SCREEN_CALL,
    state: 'pending',
    input: { agentId: DRAWER_ID, screen: screen.name, boardId: boards[i].id },
  }, toolCallId))

  // FR-8.6: said at once, so the stored message is right also when the turn closes before the tool ends
  const ended = []
  const markStopped = () => children.forEach((childId, i) => {
    if (ended[i] && !ended[i].unchecked) return
    if (ended[i]) ended[i] = { status: 'stopped' }
    closeChild(childId, { status: 'stopped', boardId: boards[i].id })
  })
  signal?.addEventListener('abort', markStopped, { once: true })
  if (isStopped()) markStopped()
  // after one board that could not be counted, no other is read in this call: the removal will say
  let unreadable = false

  const settled = await Promise.allSettled(screens.map(async (screen, i) => {
    const result = await places.run(() => drawScreen({
      screen,
      board: boards[i],
      childId: children[i],
      others: screens.filter((_, j) => j !== i).map((s) => s.name),
      style, page, chain, signal, isStopped,
      context: experimental_context,
      runDrawer,
    }), signal)
    // outside the places, so the next Drawer does not wait for this read
    let checked = result
    if (result.status === 'done') {
      checked = unreadable ? { ...result, unchecked: true } : await confirmDrawn(ask, page.pageId, boards[i].id, result)
      unreadable ||= !!checked.unchecked
    }
    ended[i] = result === SKIPPED || (result.status === 'done' && isStopped()) ? { status: 'stopped' } : checked
    // an unchecked screen stays Drawing until the removal has answered
    if (!ended[i].unchecked) closeChild(children[i], { ...ended[i], boardId: boards[i].id })
  }))

  // FR-8.8, also after Stop, so without the signal. The page id keeps it off any other page.
  const cleared = await queue(() => ask(ClientQueryType.SCREEN_BOARDS, {
    pageId: page.pageId, removeEmpty: true, shapeIds: boards.map((b) => b.id),
  }))
  const removed = new Set(cleared.success ? cleared.payload?.removed : [])
  const stuck = new Set(cleared.success ? cleared.payload?.empty : [])
  const missing = new Set(cleared.success ? cleared.payload?.missing : [])
  // Not removed (another page is open, or no answer): the empty boards are counted
  const read = cleared.success
    ? undefined
    : await queue(() => countLayers(ask, page.pageId, boards.map((b) => b.id)))

  // Stop until here turns an unchecked screen into a stopped one (markStopped)
  signal?.removeEventListener('abort', markStopped)
  const results = screens.map((s, i) => {
    if (!ended[i]) return { status: 'failed', reason: String(settled[i].reason?.message ?? settled[i].reason).slice(0, REASON_CHARS) }
    if (!ended[i].unchecked) return ended[i]
    return isStopped() ? { status: 'stopped' } : settle(ended[i], boards[i].id, i, cleared, read)
  }).map((r, i) => (r.status === 'failed' && missing.has(boards[i].id) ? { ...r, reason: GONE_REASON } : r))
  // at once, not after the layout checks: the turn may be stored before the tool ends
  results.forEach((r, i) => {
    if (ended[i]?.unchecked) closeChild(children[i], { ...r, boardId: removed.has(boards[i].id) ? null : boards[i].id })
  })

  const final = []
  let emptyBoardsLeft = 0
  for (const [i, screen] of screens.entries()) {
    const gone = removed.has(boards[i].id)
    const { status, reason, report } = results[i]
    if (read?.counts[i] === 0 || stuck.has(boards[i].id)) emptyBoardsLeft += 1
    let layout = null
    let loose = {}
    if (!gone && !isStopped()) {
      const checked = await ask(ClientQueryType.CHECK_LAYOUT, { shapeId: boards[i].id, loose: true })
      const counts = checked.success ? checked.payload?.counts : undefined
      if (counts) layout = { errors: counts.errors, warnings: counts.warnings }
      // SRS-42 FR-1.7: which parts are loose over it, or the director would read a warning and find none
      const found = (checked.payload?.issues ?? []).filter((x) => x.type === 'loose-part')
      if (found.length) loose = { loose: found.map((x) => x.shape), looseMore: checked.payload.looseMore }
    }
    const boardId = gone ? null : boards[i].id
    final.push(screenResult({ name: screen.name, status, boardId, layout, reason, ...loose }))
    closeChild(children[i], { status, boardId, layout, reason, report })
  }

  return said(summaryOf(final, { userStopped: isStopped(), emptyBoardsRemoved: removed.size - missing.size, emptyBoardsLeft }))
}

export const buildScreensTool = {
  id: BUILD_SCREENS_ID,
  name: 'BuildScreensTool',
  inputSchema,
  description,
  function: (input, options) => buildScreens(input, options),
}

export const buildScreensTools = [buildScreensTool]
