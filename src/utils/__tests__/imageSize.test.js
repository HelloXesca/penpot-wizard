import { describe, it, expect, vi } from 'vitest'

vi.mock('ai', () => ({ generateImage: vi.fn() }))
vi.mock('@/utils/modelUtils', () => ({ createImageModelInstance: vi.fn() }))
vi.mock('@/stores/settingsStore', () => ({
  $availableImageModels: { get: () => [] },
  $selectedImageModel: { get: () => '' },
  $openrouterApiKey: { get: () => '' },
}))

import { pickImageSize } from '../imageUtils.js'

describe('pickImageSize', () => {
  it('never sends the shape pixel size (512x512 was rejected by the model)', () => {
    expect(pickImageSize(512, 512, 'gpt-image-1')).toBe('1024x1024')
  })
  it('maps the shape orientation to a supported gpt-image size', () => {
    expect(pickImageSize(400, 260)).toBe('1536x1024')
    expect(pickImageSize(300, 600)).toBe('1024x1536')
    expect(pickImageSize(300, 320)).toBe('1024x1024')
  })
  it('uses the dall-e-3 and dall-e-2 size sets', () => {
    expect(pickImageSize(1600, 900, 'dall-e-3')).toBe('1792x1024')
    expect(pickImageSize(900, 1600, 'dall-e-3')).toBe('1024x1792')
    expect(pickImageSize(1600, 900, 'dall-e-2')).toBe('1024x1024')
  })
  it('falls back to square for missing or invalid sizes', () => {
    expect(pickImageSize(0, 0)).toBe('1024x1024')
    expect(pickImageSize(NaN, 100)).toBe('1024x1024')
  })
})
