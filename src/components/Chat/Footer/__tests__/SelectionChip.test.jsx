// SRS-12 AC-3: the selection chip under the message box (FR-3) and the line on a sent message (FR-4.3).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import SelectionChip from '../SelectionChip'
import MessageHistory from '@/components/Chat/ChatMessages/MessageHistory'
import {
  applySelectionMessage, resetCanvasSelection, $selectionLeftOut, selectionSent,
} from '@/stores/canvasSelectionStore'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container
let root
let seq = 0
const render = (ui) => act(() => root.render(ui))
const select = (shapes, total = shapes.length) =>
  act(() => { applySelectionMessage({ seq: ++seq, pageId: 'p', pageName: 'Home', total, shapes }) })
const s = (id, name, type = 'rectangle') => ({ id, name, type })
const row = () => container.querySelector('[data-testid="selection-row"]')

beforeEach(() => {
  resetCanvasSelection()
  seq = 0
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('SRS-12 AC-3: selection chip', () => {
  it('FR-3.1: nothing selected: an empty row (the message box does not move)', () => {
    render(<SelectionChip />)
    expect(row()).not.toBeNull()
    expect(row().textContent).toBe('')
    expect(row().querySelector('button')).toBeNull()
  })

  it('FR-3.1, FR-3.4: one object, then several; updates as the selection changes', () => {
    render(<SelectionChip />)
    select([s('a', 'Primary button', 'component copy')])
    expect(row().textContent).toBe('Selected: Primary button')
    expect(row().querySelector('svg')).not.toBeNull()
    select([s('a', 'Card'), s('b', 'Title', 'text'), s('c', 'Icon')])
    expect(row().textContent).toBe('Selected: Card + 2 more')
    select([])
    expect(row().textContent).toBe('')
  })

  it('FR-3.3, FR-3.6, FR-7.1: tooltip with 10 names and "and n more"; accessible name; in the tab order', () => {
    render(<SelectionChip />)
    select(Array.from({ length: 50 }, (_, i) => s(`i${i}`, `N${i}`)), 62)
    const chip = row().querySelector('[tabindex="0"]')
    expect(row().textContent).toBe('Selected: N0 + 61 more')
    expect(chip.getAttribute('title').split('\n')).toEqual([...Array.from({ length: 10 }, (_, i) => `N${i}`), 'and 52 more'])
    expect(chip.getAttribute('aria-label')).toMatch(/^Selected in Penpot: N0, N1, .*, and 52 more$/)
    expect(row().getAttribute('aria-live')).toBeNull()
  })

  it('FR-3.5: × leaves the selection out; it comes back after a message or a new selection', () => {
    render(<SelectionChip />)
    select([s('a', 'Card')])
    const button = row().querySelector('button')
    expect(button.getAttribute('aria-label')).toBe("Don't send the selection with the next message")
    act(() => button.click())
    expect($selectionLeftOut.get()).toBe(true)
    expect(row().textContent).toBe('Selection not sent')
    act(() => selectionSent())
    expect(row().textContent).toBe('Selected: Card')
    act(() => row().querySelector('button').click())
    select([s('b', 'Other')])
    expect(row().textContent).toBe('Selected: Other')
  })

  it('FR-4.3: a sent message shows "On: <name>"; a message without a selection shows nothing', () => {
    const base = { role: 'user', timestamp: new Date(0) }
    render(<MessageHistory messages={[
      { ...base, id: '1', content: 'make this red', selection: { total: 2, shapes: [s('a', 'Card'), s('b', 'Title')] } },
      { ...base, id: '2', content: 'plain' },
    ]} />)
    const notes = [...container.querySelectorAll('[aria-label^="Sent with the selection"]')]
    expect(notes.map((n) => n.textContent)).toEqual(['On: Card + 1 more'])
    expect(notes[0].getAttribute('title')).toBe('Card\nTitle')
  })
})
