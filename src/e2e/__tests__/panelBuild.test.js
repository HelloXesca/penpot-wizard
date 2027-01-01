// SRS-34 FR-8: the free trial of build-screens, with the real tool and board handler and a fake plugin.
import { installStorage } from '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
// first: the tool modules and the stores import each other; the app reaches them through the tools store
import '@/stores/toolsStore'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { handleScreenBoards } from '@/plugin/screenBoards'
import { handleGetFileTree } from '@/plugin/fileTreeHandlers'
import { readPageSummary } from '@/plugin/pageSummary'
import { $streamingMessage } from '@/stores/streamingMessageStore'
import { buildAgentRuntime } from '@/stores/agentsStore'
import { agents } from '@/assets/agents/agents'
import { BUILD_SCREENS_AGENT_IDS, BUILD_SCREENS_ID } from '@/utils/screenBuild'
import { panelBuild, panelBuildSet, standInCode } from '../panelBuild'
import { ClientQueryType } from '@/types/types'

let fake
beforeEach(() => {
  installStorage()
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  penpot.currentPage.name = 'E2E-speed 1'
})
afterEach(() => { delete globalThis.penpot })

const send = async (type, payload) => {
  if (type === ClientQueryType.SCREEN_BOARDS) return handleScreenBoards(payload)
  if (type === ClientQueryType.GET_FILE_TREE) return handleGetFileTree(payload)
  if (type === ClientQueryType.PAGE_SUMMARY) return { success: true, payload: readPageSummary(penpot) }
  return { success: true, payload: { counts: { errors: 0, warnings: 0 } } }
}

// a script that draws one shape in the board it names
const run = vi.fn(async ({ code }) => {
  const id = /getShapeById\("([^"]+)"\)/.exec(code)[1]
  penpot.currentPage.getShapeById(id).appendChild(penpot.createRectangle())
  return { success: true, stats: { durationMs: 1 }, saved: true }
})

describe('panel-build', () => {
  it('builds with stand-in Drawers and reports boards, order and statuses', async () => {
    const r = await panelBuild({ screens: 5, widths: [390, 768], fail: 2, empty: 3 }, { send, run })
    expect(r.screens.map((s) => s.status)).toEqual(['done', 'failed', 'failed', 'done', 'done'])
    expect(r.maxAtOnce).toBeGreaterThan(1)
    expect(r.maxAtOnce).toBeLessThanOrEqual(4)
    expect(r.boards.map((b) => b.name)).toEqual(['Screen 1', 'Screen 2', 'Screen 4', 'Screen 5'])
    expect(r.gaps[0]).toBe(60)
    expect(r.scripts.every((s) => s.saved === true)).toBe(true)
    expect(r.busy).toBe(false)
    expect($streamingMessage.get()).toBeNull()
  })

  it('reports each read of the file, in numbers and flags', async () => {
    const r = await panelBuild({ screens: 2 }, { send, run })
    expect(r.reads).toHaveLength(2)
    expect(r.reads[0]).toMatchObject({ success: true, truncatedReason: 'maxDepth', found: 2, counted: 2 })
  })

  it('blind: no board can be counted, and the removal decides', async () => {
    const r = await panelBuild({ screens: 4, empty: 2, blind: true }, { send, run })
    expect(r.screens.map((s) => s.status)).toEqual(['done', 'failed', 'done', 'done'])
    expect(r.screens[1].reason).toBe('Nothing was drawn inside its board.')
    expect(r.reads.every((x) => !x.success)).toBe(true)
    expect(r.boards.map((b) => b.name)).toEqual(['Screen 1', 'Screen 3', 'Screen 4'])
  })

  it('sends the scripts of a stand-in Drawer through the page guard', async () => {
    const guarded = vi.fn(async (args) => (args.pageId === penpot.currentPage.id
      ? { success: false, error: { type: 'ScriptError', message: 'The user opened another page' }, stats: {} }
      : run(args)))
    const r = await panelBuild({ screens: 2 }, { send, run: guarded })
    expect(r.scripts.map((s) => s.errorType)).toEqual(['Aborted', 'Aborted'])
    expect(r.screens.map((s) => s.status)).toEqual(['failed', 'failed'])
    expect(r.screens[0].reason).toMatch(/^The user opened another page\. This screen is on page "E2E-speed 1"/)
  })

  it('stops after the given time', async () => {
    const slow = vi.fn(async ({ signal }) => {
      await new Promise((r) => signal.addEventListener('abort', r))
      return { success: false, error: { type: 'Aborted', message: 'cancelled' }, stats: {} }
    })
    const r = await panelBuild({ screens: 6, stopAfterMs: 5 }, { send, run: slow })
    expect(r.message).toBe('Stopped by the user. 0 of 6 screens built.')
    expect(slow).toHaveBeenCalledTimes(4)
  })

  it('only draws on a speed page', async () => {
    penpot.currentPage.name = 'Home'
    expect(await panelBuild({}, { send, run })).toEqual({ error: 'only on a page whose name starts with E2E-speed' })
    expect(Array.from(penpot.currentPage.root.children)).toEqual([])
  })

  it('panel-build-set gives the two directors build-screens and takes it back', () => {
    const holders = () => agents.filter((a) => BUILD_SCREENS_ID in buildAgentRuntime(a, { engineAvailable: true }).tools)
      .map((a) => a.id).sort()
    try {
      expect(panelBuildSet({ on: true }).agents).toHaveLength(2)
      expect(holders()).toEqual(['penpot-wizard', 'web-projects-director'])
      expect(panelBuildSet({ on: false })).toEqual({ agents: [] })
      expect(holders()).toEqual([])
    } finally {
      BUILD_SCREENS_AGENT_IDS.splice(0)
    }
  })

  it('the script names its board', () => {
    expect(standInCode('b-1', 1, 300)).toContain('getShapeById("b-1")')
  })
})
