import { describe, it, expect, vi, beforeEach } from 'vitest'

const send = vi.fn()
vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: (...a) => send(...a) }))
vi.mock('@/stores/settingsStore', async (importOriginal) => {
  const { atom } = await import('nanostores')
  return { ...(await importOriginal()), $availableModels: atom([]), getLevelModelId: () => 'm' }
})

import { $availableModels } from '@/stores/settingsStore'
import { previewTools, renderPreview, previewToModelOutput, toBase64, clearPreviewCache } from '../tools/previewTools.js'
import { scriptableTools } from '../tools/scriptableTools.js'
import { tools } from '../tools/index.js'

const png = new Uint8Array([137, 80, 78, 71])
const ok = { success: true, payload: { shapeId: 'v', name: 'View', width: 100, height: 50, scale: 1, mediaType: 'image/png', data: png } }

beforeEach(() => {
  send.mockReset()
  clearPreviewCache()
  $availableModels.set([])
})

describe('render-preview', () => {
  it('the chat gets a small summary without image bytes; the model gets text + image', async () => {
    send.mockResolvedValue(ok)
    const out = await renderPreview({ shapeId: 'v' }, { toolCallId: 'c1' })
    expect(out.success).toBe(true)
    expect(JSON.stringify(out)).not.toContain(toBase64(png))
    expect(out.payload).toMatchObject({ shapeId: 'v', width: 100, height: 50, imageBytes: 4 })

    const model = previewToModelOutput({ toolCallId: 'c1', output: out })
    expect(model.type).toBe('content')
    expect(model.value[1]).toEqual({ type: 'image-data', data: toBase64(png), mediaType: 'image/png' })
    expect(send).toHaveBeenCalledWith('RENDER_PREVIEW', { shapeId: 'v', maxSize: 1024, keepNotice: true }, { timeoutMs: 60000 })
    const { $previewImages } = await import('@/stores/previewImagesStore')
    expect($previewImages.get().c1).toMatchObject({ url: `data:image/png;base64,${toBase64(png)}`, name: 'View', width: 100, height: 50 })
  })

  it('sends no image when the chat model is known not to read images, and skips the export', async () => {
    $availableModels.set([{ id: 'm', vision: false }])
    const out = await renderPreview({ shapeId: 'v' }, { toolCallId: 'c2' })
    expect(out.success).toBe(false)
    expect(out.message).toMatch(/cannot read images/)
    expect(send).not.toHaveBeenCalled()
  })

  it('plugin errors and timeouts become a failed result pointing to check-layout', async () => {
    send.mockRejectedValue(new Error('Plugin did not respond'))
    const out = await renderPreview({ shapeId: 'v' }, { toolCallId: 'c3' })
    expect(out).toMatchObject({ success: false, payload: { hint: expect.stringMatching(/check-layout/) } })
    expect(previewToModelOutput({ toolCallId: 'c3', output: out }).type).toBe('json')
  })

  it('without a cached image (old call, evicted) the model gets the JSON only', () => {
    expect(previewToModelOutput({ toolCallId: 'unknown', output: { success: true, message: 'x' } }).type).toBe('json')
  })

  it('keeps at most 8 images', async () => {
    send.mockResolvedValue(ok)
    for (let i = 0; i < 9; i += 1) await renderPreview({ shapeId: 'v' }, { toolCallId: `k${i}` })
    expect(previewToModelOutput({ toolCallId: 'k0', output: { success: true } }).type).toBe('json')
    expect(previewToModelOutput({ toolCallId: 'k8', output: { success: true, message: '' } }).type).toBe('content')
  })

  it('toBase64 handles large arrays and structured-clone objects', () => {
    const big = new Uint8Array(100000).fill(65)
    expect(atob(toBase64(big))).toHaveLength(100000)
    expect(toBase64({ 0: 137, 1: 80 })).toBe(toBase64(new Uint8Array([137, 80])))
  })

  it('is registered, has toModelOutput, and is not scriptable; check-layout is scriptable', () => {
    expect(tools.find((t) => t.id === 'render-preview')?.toModelOutput).toBe(previewToModelOutput)
    expect(previewTools[0].id).toBe('render-preview')
    const scriptIds = scriptableTools.map((t) => t.id)
    expect(scriptIds).not.toContain('render-preview')
    expect(scriptIds).toContain('check-layout')
  })

  it('the tool store passes toModelOutput to the AI SDK tool', async () => {
    const { initializeTools, getToolById } = await import('@/stores/toolsStore')
    await initializeTools()
    expect(getToolById('render-preview').instance.toModelOutput).toBe(previewToModelOutput)
    expect(getToolById('check-layout').instance.toModelOutput).toBeTypeOf('function') // SRS-20 FR-7.5: the guardrail picture
  })

  it('the building agents can review: Drawer, Modifier and ComponentBuilder have both tools', async () => {
    const { drawerAgent } = await import('../agents/drawerAgent.js')
    const { modifierAgent } = await import('../agents/modifierAgent.js')
    const { componentBuilderAgent } = await import('../agents/componentBuilderAgent.js')
    for (const a of [drawerAgent, modifierAgent, componentBuilderAgent]) {
      expect(a.toolIds).toEqual(expect.arrayContaining(['check-layout', 'render-preview']))
      expect(a.system).toMatch(/check-layout/)
    }
  })
})
