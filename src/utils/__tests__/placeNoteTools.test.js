// SRS-43 FR-1.2, AC-1: the words reach the model through each family of tools.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { sendMessageToPlugin } from '../pluginUtils'
import { toolsCreateShapes } from '@/assets/tools/toolsCreateShapes'
import { toolsModifyShapes } from '@/assets/tools/toolsModifyShapes'
import { toolsLayoutShapes } from '@/assets/tools/toolsLayoutShapes'
import { toolsComponents } from '@/assets/tools/toolsComponents'
import { iconsTool } from '@/assets/tools/iconsTool'

const place = { off: [{ id: 'i1', name: 'Icon', x: 274, y: 1567, board: { name: 'Home', width: 390, height: 844 } }], offMore: 0 }
const NOTE = 'Now wholly outside the board "Home" (390 x 844), which hides what is outside it: "Icon" (i1) at 274, 1567. Move each back unless it is meant.'

const reply = (payload) => vi.spyOn(window.parent, 'postMessage').mockImplementation((msg) => {
  setTimeout(() => window.dispatchEvent(new MessageEvent('message', {
    data: { source: 'penpotWizardPlugin', messageId: msg.messageId, success: true, message: 'done', payload },
  })), 0)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('SRS-43 the note of a tool', () => {
  it('is in the message and the payload, and the numbers of the plugin are not sent twice', async () => {
    reply({ shape: { id: 'i1' }, place })
    expect(await sendMessageToPlugin('MODIFY_SHAPE', {})).toMatchObject({ message: `done ${NOTE}`, payload: { shape: { id: 'i1' }, placeNote: NOTE } })
    expect((await sendMessageToPlugin('MODIFY_SHAPE', {})).payload.place).toBeUndefined()
  })

  it('the hint takes the numbers of the call, wherever the tool has them', async () => {
    const box = (x, y, width, height) => ({ x, y, width, height })
    const from = { type: 'group', name: 'Bar', parent: box(135, 780, 120, 60), part: box(274, 1567, 24, 24), screen: box(0, 0, 390, 844) }
    reply({ place: { ...place, from } })
    for (const sent of [{ propertiesToModify: { parentX: 139, parentY: 787 } }, { params: { parentX: 139, parentY: 787 } }, { parentX: 139, parentY: 787 }]) {
      expect((await sendMessageToPlugin('MODIFY_SHAPE', sent)).message).toContain('use parentX 4, parentY 7.')
    }
    expect((await sendMessageToPlugin('MODIFY_SHAPE', {})).message).not.toContain('use parentX')
  })

  it('check-layout gets the advice of an off-screen issue', async () => {
    reply({ issues: [{ type: 'off-screen' }, { type: 'clipped', fix: 'x' }] })
    expect((await sendMessageToPlugin('CHECK_LAYOUT', {})).payload.issues)
      .toEqual([{ type: 'off-screen', fix: 'Move it back into the board unless meant.' }, { type: 'clipped', fix: 'x' }])
  })

  it('leaves a reply without it as it is', async () => {
    reply({ a: 1 })
    expect(await sendMessageToPlugin('MODIFY_SHAPE', {})).toMatchObject({ message: 'done', payload: { a: 1 } })
  })

  it.each([
    ['create', toolsCreateShapes, 'create-rectangle'],
    ['modify', toolsModifyShapes, 'modify-rectangle'],
    ['clone', toolsModifyShapes, 'clone-shape'],
    ['place', toolsComponents, 'place-component'],
    ['align', toolsLayoutShapes, 'align-shapes'],
  ])('%s', async (_family, tools, id) => {
    reply({ place })
    const out = await tools.find((t) => t.id === id).function({}, {})
    expect(out.message).toContain(NOTE)
    expect(out.payload.placeNote).toBe(NOTE)
  })

  it('icon', async () => {
    reply({ place })
    vi.stubGlobal('fetch', async () => ({ ok: true, headers: new Headers(), text: async () => '<svg></svg>' }))
    const tool = iconsTool.find((t) => t.id === 'draw-icon') ?? iconsTool.find((t) => /draw/.test(t.id))
    const out = await tool.function({ libraryId: 'lucide', iconName: 'search', styleId: 'outline' })
    expect(out.message, JSON.stringify(out.payload)).toContain(NOTE)
    expect(out.payload.placeNote).toBe(NOTE)
  })
})
