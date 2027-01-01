// SRS-34 S-7: the trial steps of the fix run and the goal edits, with a made-up plugin.
import { describe, it, expect, vi } from 'vitest'
import { ClientQueryType as T } from '@/types/types'
import { sendMessageToPlugin } from '@/utils/pluginUtils.js'
import { solid, text } from '../../plugin/__tests__/beautyFixtures'
import { scr } from '../../utils/__tests__/fixFixtures'
import { isPanelTrial, runPanelTrial } from '../panelTrials.js'

vi.mock('@/utils/pluginUtils.js', async (original) => ({ ...(await original()), sendMessageToPlugin: vi.fn() }))

describe('SRS-34 AC-21 trial steps', () => {
  it('SRS-34 AC-21: the steps of a trial in Penpot exist', () => {
    for (const op of ['panel-tree', 'panel-copy', 'panel-fix', 'panel-adjust']) expect(isPanelTrial(op), op).toBe(true)
  })

  it('SRS-34 AC-21: a forced worse reading asks for the old values back, and no name is returned', async () => {
    // one label 3 px off the line of the two above it: a fix that is done by code
    const tree = scr([text('a', 16, 20, 100, 20), text('b', 16, 60, 100, 20), text('Secret name', 19, 100, 100, 20)])
    const settles = []
    sendMessageToPlugin.mockImplementation(async (type, payload) => {
      if (type === T.LINT_DESIGN) return { success: true, payload: { tree: structuredClone(tree), pageBackground: '#ffffff', libraryColours: [], scope: { pageId: 'p1' } } }
      if (type === T.PLAN_WRITE) return { success: true, payload: { status: 'written' } }
      settles.push(payload.keep)
      return { success: true, payload: { status: payload.keep ? 'kept' : 'back' } }
    })
    const result = await runPanelTrial({ op: 'panel-fix', forceWorse: true })
    expect(result).toMatchObject({ status: 'unchanged', why: 'not-better' })
    expect(settles).toEqual([false])
    expect(JSON.stringify({ ...result, left: result.left.map(({ rule, why }) => ({ rule, why })) })).not.toContain('Secret name')
  })

  it('SRS-34 AC-27: panel-tree reads as the fix run does and returns no name or text, and writes nothing', async () => {
    const tree = scr([text('Secret name', 20, 20, 100, 20, { characters: 'Secret words', fills: [solid('#777777')] })])
    const sent = []
    sendMessageToPlugin.mockImplementation(async (type) => {
      sent.push(type)
      return { success: true, payload: { tree: structuredClone(tree), pageBackground: '#ffffff', libraryColours: [], scope: { pageId: 'p-secret', pageName: 'Secret page' } } }
    })
    const result = await runPanelTrial({ op: 'panel-tree', shapeId: 'S' })
    expect(sent).toEqual([T.LINT_DESIGN])
    expect(result.shapes).toBe(3)
    expect(JSON.stringify(result)).not.toMatch(/Secret/)
  })
})
