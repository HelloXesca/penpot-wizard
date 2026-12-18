// SRS-5 FR-6: the user sees the preview image the agent saw.
import { describe, it, expect, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import PreviewImage from '../PreviewImage.jsx'
import { $previewImages, addPreviewImage, clearPreviewImages, MAX_CHAT_PREVIEWS } from '@/stores/previewImagesStore'

beforeEach(() => clearPreviewImages())

describe('preview images in the chat', () => {
  it('shows the image the agent saw, with alt text and size', () => {
    addPreviewImage('c1', { base64: 'iVBORw==', mediaType: 'image/png', name: 'Hotel home', width: 833, height: 1024 })
    const html = renderToStaticMarkup(<PreviewImage toolCallId="c1" />)
    expect(html).toContain('src="data:image/png;base64,iVBORw=="')
    expect(html).toContain('alt="Preview of &quot;Hotel home&quot; sent to the agent"')
    expect(html).toContain('833×1024 px')
    expect(html).toContain('aria-pressed="false"')
  })

  it('after a reload (image not in memory) shows a short note instead', () => {
    const html = renderToStaticMarkup(<PreviewImage toolCallId="gone" />)
    expect(html).toContain('Preview image not kept after reload.')
    expect(html).not.toContain('<img')
  })

  it(`keeps the newest ${MAX_CHAT_PREVIEWS} images; re-adding moves an image to newest`, () => {
    for (let i = 0; i < MAX_CHAT_PREVIEWS + 5; i += 1) addPreviewImage(`k${i}`, { base64: 'AA==', name: `n${i}`, width: 1, height: 1 })
    let keys = Object.keys($previewImages.get())
    expect(keys).toHaveLength(MAX_CHAT_PREVIEWS)
    expect(keys[0]).toBe('k5')
    addPreviewImage('k5', { base64: 'AA==', name: 'again', width: 1, height: 1 })
    addPreviewImage('new', { base64: 'AA==', name: 'new', width: 1, height: 1 })
    keys = Object.keys($previewImages.get())
    expect(keys).toContain('k5')
    expect(keys).not.toContain('k6')
  })

  it('ignores calls without an id or image', () => {
    addPreviewImage('', { base64: 'AA==' })
    addPreviewImage('x', { base64: '' })
    expect($previewImages.get()).toEqual({})
  })
})
