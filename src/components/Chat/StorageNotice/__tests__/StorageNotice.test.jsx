// SRS-33 FR-5: the notice a full storage leaves.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { noteRemoved, noteNotSaved, noteNotStarted, dismissStorageNotice, STORAGE_NOTICE } from '@/stores/storageNoticeStore'
import StorageNotice from '../StorageNotice'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container
let root
const note = () => container.querySelector('[data-testid="storage-notice"]')
const lines = () => [...note().querySelectorAll('p')].map((p) => p.textContent)

beforeEach(() => {
  dismissStorageNotice()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<StorageNotice />))
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('SRS-33 AC-8 the notice in the panel', () => {
  it('SRS-33 AC-8: nothing when there is nothing to say', () => {
    expect(note()).toBeNull()
  })

  it('SRS-33 AC-8: shows one line per thing that happened, and "Got it" clears it', () => {
    act(() => { noteRemoved(['Landing page']); noteNotSaved(); noteNotStarted() })
    expect(note().getAttribute('role')).toBe('status')
    expect(note().querySelector('h2').textContent).toBe(STORAGE_NOTICE.title)
    expect(lines()).toEqual([STORAGE_NOTICE.removed(['Landing page']), STORAGE_NOTICE.notSaved, STORAGE_NOTICE.notStarted])
    act(() => note().querySelector('button').click())
    expect(note()).toBeNull()
  })
})
