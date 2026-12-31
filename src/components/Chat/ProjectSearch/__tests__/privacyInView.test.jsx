// SRS-23 FR-5.4: the privacy text lies in a scrolling area. It counts as shown only once its end has been
// in view. jsdom has no IntersectionObserver and no layout, so the observer is a fake.
import { describe, it, expect, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import '@/stores/__tests__/beautyMemoryStorage'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: vi.fn(async () => ({ success: true, payload: {} })) }))

let report
let observed
globalThis.IntersectionObserver = class {
  constructor(callback) {
    report = (intersectionRatio) => callback([{ intersectionRatio }])
  }
  observe(element) {
    observed = element
  }
  disconnect() {}
}

const { $projectPrivacy } = await import('@/stores/projectIndexStore')
const { default: ProjectSearchBar } = await import('../ProjectSearchBar')

const later = () => act(() => new Promise((r) => setTimeout(r, 100)))

describe('SRS-23 AC-12: the privacy text in a scrolling area', () => {
  it('SRS-23 FR-5.4 is not shown while its end is out of view, then is', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => root.render(<ProjectSearchBar />))
    expect(observed.textContent).toBe('Got it')
    await later()
    expect($projectPrivacy.get()).toBe('')
    await act(async () => report(0.3))
    await later()
    expect($projectPrivacy.get()).toBe('')
    await act(async () => report(1))
    await later()
    expect($projectPrivacy.get()).toBe('shown-1')
    act(() => root.unmount())
    container.remove()
  })
})
