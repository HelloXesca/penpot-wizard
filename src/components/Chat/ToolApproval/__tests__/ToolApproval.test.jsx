// SRS-23 FR-2.12: the card with three answers. PYA VULN-004: the two-answer card is unchanged.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import ToolApproval from '../ToolApproval'
import { requestApproval, declineAllApprovals } from '@/stores/approvalStore'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const three = () => ({ toolId: 'create-component', title: 'T', summary: 'S', approveLabel: 'Create', denyLabel: 'Do not create', alwaysLabel: 'Create, and do not ask again in this chat' })

let container
let root
let box
const card = () => container.querySelector('[role="alertdialog"]')
const buttons = () => [...container.querySelectorAll('button')]
const show = (request) => {
  let answer
  box.focus()
  act(() => {
    answer = requestApproval(request)
  })
  return answer
}

beforeEach(() => {
  container = document.createElement('div')
  box = document.createElement('textarea')
  document.body.append(box, container)
  root = createRoot(container)
  act(() => root.render(<ToolApproval />))
})
afterEach(() => {
  act(() => declineAllApprovals())
  act(() => root.unmount())
  container.remove()
  box.remove()
})

describe('SRS-23 FR-2.12: the card with three answers', () => {
  it('SRS-23 AC-19(3): three named buttons in order, and focus on the card, not on an answer', () => {
    show(three())
    expect(document.activeElement).toBe(card())
    expect(card().getAttribute('tabindex')).toBe('-1')
    expect(document.getElementById(card().getAttribute('aria-labelledby')).textContent).toBe('T')
    expect(document.getElementById(card().getAttribute('aria-describedby')).textContent).toBe('S')
    expect(buttons().map((b) => b.textContent)).toEqual(['Do not create', 'Create', 'Create, and do not ask again in this chat'])
    // native buttons: reached by Tab, answered by Enter and Space
    expect(buttons().every((b) => b.type === 'button' && b.tabIndex === 0)).toBe(true)
  })

  it.each([[0, false], [1, true], [2, 'always']])('SRS-23 AC-19(3): button %i answers %s and gives the focus back', async (i, value) => {
    const answer = show(three())
    act(() => {
      buttons()[i].focus()
      buttons()[i].click()
    })
    await expect(answer).resolves.toBe(value)
    expect(card()).toBeNull()
    expect(document.activeElement).toBe(box)
  })

  it('PYA VULN-004: a card without a third answer has two buttons and takes no focus', async () => {
    const answer = show({ toolId: 'delete-page', summary: 'Delete' })
    expect(buttons().map((b) => b.textContent)).toEqual(['Don’t allow', 'Allow'])
    expect(document.activeElement).toBe(box)
    act(() => buttons()[1].click())
    await expect(answer).resolves.toBe(true)
  })
})

describe('a card in a scrolling area', () => {
  it.each([
    ['two', { toolId: 'delete-page', summary: 'S' }],
    ['three', three()],
  ])('a new card with %s answers is scrolled to its start', (_name, request) => {
    const scrolled = []
    Element.prototype.scrollIntoView = function (options) {
      scrolled.push([this.getAttribute('role'), options])
    }
    try {
      show(request)
      expect(scrolled).toEqual([['alertdialog', { block: 'start' }]])
      expect(document.activeElement).toBe(_name === 'two' ? box : card())
    } finally {
      delete Element.prototype.scrollIntoView
    }
  })
})

describe('SRS-38 FR-3.3: a name from the file', () => {
  it('markup in it is shown as text', () => {
    const summary = 'Delete page "<img src=x onerror=alert(1)>" and everything on it.'
    show({ toolId: 'delete-page', summary })
    expect(document.getElementById(card().getAttribute('aria-describedby')).textContent).toBe(summary)
    expect(container.querySelector('img')).toBeNull()
  })
})
