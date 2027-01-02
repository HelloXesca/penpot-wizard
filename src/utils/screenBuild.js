/**
 * SRS-34 FR-8: the parts of build-screens that need no store and no SDK: the limit of Drawers at a time,
 * the message of each Drawer, the block of the two directors and the tool's answer.
 */

import { SWITCHES } from './switches.js'

export const BUILD_SCREENS_ID = 'build-screens'
export const SCREEN_CALL = 'build-screen'
export const MAX_DRAWERS = 4
export const MIN_SCREENS = 2
export const MAX_SCREENS = 8

/** The agents that get the tool and its block. Empty: nobody has them. Its switch is in switches.js. */
export const BUILD_SCREENS_AGENT_IDS = SWITCHES.buildScreens ? ['web-projects-director', 'penpot-wizard'] : []
export const getsBuildScreens = (agent) => BUILD_SCREENS_AGENT_IDS.includes(agent?.id) && agent.delegates !== false

export const BUILD_SCREENS_INSTRUCTIONS = `<build_screens>
- Two or more new screens to draw, and you know each one's name, size and content (the user's message lists them, or a plan does): call build-screens once, as your first step. This rule comes before your workflow: no plan to validate, no Planner, no Designer and no question, unless something you need is really missing.
- Do not draw new screens yourself with run-script, and do not send them one by one with send-query-to-agent. build-screens draws them at the same time. run-script stays yours for small changes to what is already there.
- What the user says about how to work ("work in several run-script calls", "use SVG icons", "name the layers", "verify at the end") is meant for the Drawers: copy it into style. It is not a reason to draw yourself.
- Write style once and keep each content short. Do not design the screens in words.
- When it returns, leave the screens that are done as they are: they are checked. For a failed screen, send one query to drawer with its board id and what is missing. If its board id is null, the board is gone: give the name, size, style and content again. Not so when it could not be checked (it may be drawn: look at its board or ask the user first) or its board was deleted (draw it again only if the user asks). If the reason is that no calls are left, do not try again; tell the user. Then tell the user in a few lines which screens were built and what is left.
- One new screen, an edit, components or tokens: work as before.
</build_screens>`

// what the plugin says to a script whose screen's page is not the open one
export const PAGE_CHANGED = 'opened another page'
export const pageChangedReason = (pageName) => `The user ${PAGE_CHANGED}. This screen is on page "${pageName}", so nothing was drawn.`

export const UNCHECKED = 'Could not be checked:'

export const SKIPPED = Object.freeze({ skipped: true })

/** FIFO limit of `max` at a time. run() answers SKIPPED, without calling fn, when the signal aborts first. */
export function createLimiter(max) {
  let active = 0
  const queue = []

  // the place passes straight to the next in line, so nobody overtakes it
  const release = () => {
    const next = queue.shift()
    if (next) next()
    else active -= 1
  }

  const place = (signal) => {
    if (active < max) {
      active += 1
      return Promise.resolve(true)
    }
    return new Promise((resolve) => {
      const grant = () => {
        signal?.removeEventListener('abort', leave)
        resolve(true)
      }
      const leave = () => {
        queue.splice(queue.indexOf(grant), 1)
        resolve(false)
      }
      signal?.addEventListener('abort', leave, { once: true })
      queue.push(grant)
    })
  }

  async function run(fn, signal) {
    if (signal?.aborted || !(await place(signal))) return SKIPPED
    try {
      return signal?.aborted ? SKIPPED : await fn()
    } finally {
      release()
    }
  }

  return { run, active: () => active, waiting: () => queue.length }
}

const DRAWER_RULES = [
  'Your board exists and is empty. Start your first script with penpot.currentPage.getShapeById(board.id) and put everything inside it. Do not create another board on the page: your board is the view, so the step of your workflow that creates one does not apply. Do not move or rename your board and do not change its width; make it taller only if the content needs it.',
  'Other Drawers are building the other screens on this page right now. Never read, change, check or delete the other screens or anything else on the page outside your board. Searching the library and placing components is fine. Do not call get-current-page.',
  'The other screens use the same layer names. Find your shapes by the ids your own scripts returned or through your board\'s children, never by name on the whole page.',
  'check-layout, render-preview and look-at: only with your board\'s id or ids inside it.',
  'Follow the style exactly, and draw the parts it says repeat exactly as described: the screens must look like one product.',
  // SRS-34 FR-8.12: linked at creation, nothing is recoloured afterwards
  'When the file has library colours, text styles or components, use them as you create a layer, unless the style asks for other colours, fonts or parts: api.createRectangle, api.createBoard or api.createText with fills: [{ libraryColorId }] (add fillOpacity for a see-through fill), api.createText with typographyId and no font properties, api.placeComponent with componentId; add libraryId for a connected library. Check that each id you looked up was found: an undefined one is refused. Type a hex only for a colour the library lacks.',
  'Scripts of all Drawers run one after another, so a script can wait for its turn. Write few, complete scripts (2 to 4 for the screen), not many small ones: this replaces the rule about keeping scripts small.',
  'A picture can be slow while other scripts run. If render-preview or look-at fails, do not try again: rely on check-layout and say so.',
  // SRS-34 FR-8.11: measured in spike 6.17 with these words in this place
  'Review in one round only; this replaces the review step of your workflow. Run check-layout on your board, look at it once with render-preview, repair what is wrong in one script, then run check-layout again.',
  'Go on after that only while check-layout reports errors. Do not call beauty-check, look-at or dismiss-suggestion, and leave the suggestions that check-layout lists as they are.',
  'Do not ask questions. Report in under 100 words: what you built, the last check-layout result, and what is missing.',
]

/** FR-8.3: what one Drawer is told. It gets its own content and only the names of the other screens. */
export const drawerQuery = ({ screen, board, style, others }) => ({
  task: 'Build one screen inside the board that already exists for it.',
  screen: { name: screen.name, width: screen.width, height: screen.height, content: screen.content },
  board: { id: board.id, name: board.name, x: board.x, y: board.y, width: board.width, height: board.height },
  style,
  otherScreens: others,
  rules: DRAWER_RULES,
})

/** FR-8.7: one entry per screen. boardId is null only when the board was removed. */
export const screenResult = ({ name, status, boardId = null, layout = null, reason, loose, looseMore }) => ({
  name, status, boardId, layout, ...(reason && { reason }),
  // SRS-42 FR-1.7
  ...(loose && { loose, ...(looseMore && { looseMore }), looseAdvice: 'Put these into the screen they belong to (in a flex or grid board with layoutChild.absolute in the same modify call), unless meant.' }),
})

const count = (screens, status) => screens.filter((s) => s.status === status).length

export function summaryOf(screens, { userStopped = false, emptyBoardsRemoved = 0, emptyBoardsLeft = 0 } = {}) {
  const done = count(screens, 'done')
  const failed = count(screens, 'failed')
  const stopped = count(screens, 'stopped')
  const parts = [`${done} of ${screens.length} screens built.`]
  if (userStopped) parts.unshift('Stopped by the user.')
  else {
    if (failed) parts.push(`${failed} failed.`)
    if (stopped) parts.push(`${stopped} stopped.`)
  }
  if (emptyBoardsLeft) parts.push(`${emptyBoardsLeft} empty ${emptyBoardsLeft === 1 ? 'board was' : 'boards were'} left on the page.`)
  // FR-8.7: so that a screen that is there is not drawn, and paid for, a second time
  if (screens.some((s) => s.reason?.startsWith(UNCHECKED))) {
    parts.push('A screen that could not be checked may be drawn: look at its board, or ask the user, before sending it to a Drawer again.')
  }
  return {
    success: !userStopped && done > 0,
    message: parts.join(' '),
    payload: { screens, emptyBoardsRemoved, ...(emptyBoardsLeft && { emptyBoardsLeft }) },
  }
}
