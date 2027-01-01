// SRS-34 FR-11: the trial step of a fast edit, with a made-up plugin and made-up answers.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ClientQueryType as T } from '@/types/types'
import { sendMessageToPlugin } from '@/utils/pluginUtils.js'
import { $openaiApiKey, $isValidatedOpenai, $primaryProvider, $fastEditsEnabled } from '@/stores/settingsStore.js'
import { fastEditsBuilt, setFastEditsBuilt } from '@/utils/fastEditSwitch.js'
import { solid, text } from '../../plugin/__tests__/beautyFixtures'
import { scr } from '../../utils/__tests__/fixFixtures'
import { isPanelTrial, runPanelTrial } from '../panelTrials.js'

vi.mock('@/utils/pluginUtils.js', async (original) => ({ ...(await original()), sendMessageToPlugin: vi.fn() }))

const tree = () => scr([text('Secret name', 20, 20, 200, 20, { fills: [solid('#111111')] }), text('Other', 20, 80, 200, 20, { fills: [solid('#333333')] })])
const writes = []

beforeEach(() => {
  writes.length = 0
  // a trial starts from both switches off, also while a build has them on
  setFastEditsBuilt(false)
  $fastEditsEnabled.set(false)
  $primaryProvider.set('openai')
  $openaiApiKey.set('sk-test-0123456789')
  $isValidatedOpenai.set(true)
  vi.stubGlobal('fetch', () => { throw new Error('real fetch called') })
  sendMessageToPlugin.mockImplementation(async (type, payload) => {
    if (type === T.PAGE_SUMMARY) return { success: true, payload: { boards: [{ id: 'S' }], moreBoards: 0 } }
    if (type === T.LINT_DESIGN) return { success: true, payload: { tree: tree(), pageBackground: '#ffffff', libraryColours: [], scope: { pageId: 'p1' } } }
    if (type === T.PLAN_WRITE) { writes.push(payload); return { success: true, payload: { status: 'written' } } }
    return { success: true, payload: { status: payload.keep ? 'kept' : 'back' } }
  })
})

const answers = { operation: 'colour', shape: 'Secret name', colour: '#333333' }

describe('SRS-34 AC-24 the trial step of a fast edit', () => {
  it('SRS-34 AC-24: made-up answers run the built code, without a request and without names in the reply', async () => {
    expect(isPanelTrial('panel-fastedit')).toBe(true)
    const out = await runPanelTrial({ op: 'panel-fastedit', text: 'grey', answers })
    // the made-up reading does not change, so the check finds the colour unchanged and takes it back
    expect(out).toMatchObject({ taken: false, why: 'not-better' })
    expect(writes).toHaveLength(1)
    expect(JSON.stringify(out)).not.toContain('Secret')
    expect(fastEditsBuilt()).toBe(false)
  })

  it('SRS-34 AC-24: a held answer and Stop write nothing', async () => {
    const out = await runPanelTrial({ op: 'panel-fastedit', text: 'grey', answers, holdMs: 200, stopAfterMs: 20 })
    expect(out).toMatchObject({ taken: false, why: 'stopped' })
    expect(writes).toEqual([])
  })
})

describe('SRS-34 AC-24 the two switches of a trial', () => {
  it('SRS-34 AC-24: they are set and read, and a trial step leaves "built" as it was', async () => {
    const set = (more) => runPanelTrial({ op: 'panel-fastedit-set', ...more })
    expect(await set({})).toEqual({ built: false, on: false })
    expect(await set({ built: true, on: true })).toEqual({ built: true, on: true })
    await runPanelTrial({ op: 'panel-fastedit', text: 'grey', answers })
    expect(fastEditsBuilt()).toBe(true)
    expect(await set({ built: false, on: false })).toEqual({ built: false, on: false })
    expect($fastEditsEnabled.get()).toBe(false)
  })
})
