// @covers SRS-20 AC-10
// SRS-20 FR-9.1: with Images off in Settings > Models, generate-image fails with a clear message and makes no request.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: vi.fn() }))
vi.mock('@/utils/imageUtils', () => ({ generateImageFromPrompt: vi.fn() }))

const { sendMessageToPlugin } = await import('@/utils/pluginUtils')
const { generateImageFromPrompt } = await import('@/utils/imageUtils')
const { $imagesEnabled } = await import('@/stores/settingsStore')
const { imageTools } = await import('../imageTools')

const tool = imageTools.find((t) => t.id === 'generate-image')

describe('SRS-20 AC-10 FR-9.1 generate-image with Images off', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    $imagesEnabled.set(true)
  })

  it('SRS-20 AC-10 FR-9.1: off returns the message and calls nothing', async () => {
    $imagesEnabled.set(false)
    const res = await tool.function({ shapeId: 's1', imagePrompt: 'a cat', width: 100, height: 100 })
    expect(res.success).toBe(false)
    expect(res.message).toBe('Image generation is turned off in Settings > Models.')
    expect(sendMessageToPlugin).not.toHaveBeenCalled()
    expect(generateImageFromPrompt).not.toHaveBeenCalled()
  })

  it('SRS-20 AC-10 FR-9.1: on reaches the image request', async () => {
    generateImageFromPrompt.mockRejectedValue(new Error('stop here'))
    const res = await tool.function({ shapeId: 's1', imagePrompt: 'a cat', width: 100, height: 100 })
    expect(generateImageFromPrompt).toHaveBeenCalledTimes(1)
    expect(res.success).toBe(false)
    expect(res.message).toContain('stop here')
  })
})
