// SRS-25 AC-10, AC-15: the design system part of Page check.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import BeautyRow from '../BeautyRow'
import { $beautyLint, $beautyFile, $beautyPage, ignoreFindings, __resetBeautyLint } from '@/stores/beautyLintStore'
import { $healthTurn } from '@/stores/healthTurnStore'
import { $guardrailsV2 } from '@/stores/settingsStore'
import { $fileTreeView } from '@/stores/fileTreeStore'
import { $isFileTreePanelOpen } from '@/stores/fileTreePanelStore'
import { $draftRequest } from '@/stores/messageDraftStore'
import { emptyGuardrailsV2, withLevelSwitch } from '@/utils/guardrailSettings'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container
let root
const qa = (sel) => [...container.querySelectorAll(sel)]
const button = (name) => qa('button').find((b) => b.textContent === name)
const click = (el) => act(async () => { el.click(); await new Promise((r) => setTimeout(r, 30)) })
const row = () => container.querySelector('[data-testid="beauty-row"]')
const list = () => container.querySelector('#beauty-list')

const H = (rule, i, level = 'warning') => ({
  key: `kh${rule}${i}`, rule, level, variant: rule === 'H-4' ? 'name' : 'W-1', area: rule === 'H-4' ? 'duplicates' : 'place',
  shapes: [], message: `Problem ${i}.`, fix: { text: 'Do it.' },
  subject: { assetType: 'colour', id: `c${i}`, libraryId: 'f', libraryName: 'this file', name: `Accent ${i}`, path: '' },
})
const found = (findings) => act(() => { $healthTurn.set({ turnId: 1, findings }) })
const lintResult = (findings = []) => ({
  requestId: 'r', scope: { kind: 'page', pageId: 'p1', pageName: 'Page 1' }, checked: 3, findings, units: [], truncated: false, dropped: 0, layout: 'ok', rules: [],
})

beforeEach(async () => {
  __resetBeautyLint()
  $healthTurn.set({ turnId: null, findings: [] })
  $beautyFile.set({ fileId: 'f', ignored: {}, dismissed: {}, saveFailed: false })
  $beautyPage.set({ pageId: 'p1', name: 'Page 1' })
  $beautyLint.set({ status: 'idle', result: lintResult(), old: false, notice: null, scope: 'page' })
  $draftRequest.set(null)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => root.render(<BeautyRow />))
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  $guardrailsV2.set(emptyGuardrailsV2())
})

const openList = () => click(row().querySelector('[aria-controls="beauty-list"]'))

describe('SRS-25 FR-4.8 Page check, the design system part', () => {
  it('AC-10: without such findings neither the part nor the count is there', () => {
    expect(row().textContent).not.toContain('in the design system')
  })

  it('AC-10: "no findings on Page 1 · 2 in the design system"', () => {
    found([H('H-4', 1), H('H-4', 2)])
    expect(row().textContent).toContain('Page check: no findings on Page 1 \u00b7 2 in the design system')
  })

  it('AC-10 (FR-4.8): health findings are in their own part, with the link', async () => {
    found([H('H-4', 1)])
    await openList()
    expect(list().textContent).toContain("Design system: from the agent's last turn (1)")
    expect(list().textContent).not.toContain('Warnings (')
    await click(button('Open design system report'))
    expect($fileTreeView.get()).toBe('system')
    expect($isFileTreePanelOpen.get()).toBe(true)
    expect(list()).toBeNull()
  })

  it('AC-10: they stay when another page opens', () => {
    found([H('H-4', 1)])
    act(() => { $beautyPage.set({ pageId: 'p2', name: 'Page 2' }) })
    expect(row().textContent).toContain('1 in the design system')
  })

  it('AC-10: with Show me off a finding is not in Page check', () => {
    $guardrailsV2.set(withLevelSwitch(emptyGuardrailsV2(), 'H-4', 'warning', 'show', false))
    found([H('H-4', 1)])
    expect(row().textContent).not.toContain('in the design system')
  })

  it('AC-15: a Hint is not listed by default', () => {
    found([H('H-4', 1, 'hint')])
    expect(row().textContent).not.toContain('in the design system')
  })

  it('AC-15: ignoring a group does not hide a later one', async () => {
    found([H('H-4', 1), H('H-4', 2)])
    act(() => { ignoreFindings([H('H-4', 1), H('H-4', 2)], 'not-a-problem') })
    expect(row().textContent).not.toContain('in the design system')
    found([H('H-4', 1), H('H-4', 2), H('H-4', 3)])
    expect(row().textContent).toContain('1 in the design system')
  })

  it('AC-15: the button counts the health Warnings without H-1', async () => {
    found([H('H-4', 1), H('H-1', 2)])
    await openList()
    await click(button('Ask the agent to fix this one'))
    expect($draftRequest.get().text).toContain('Accent 1')
    expect($draftRequest.get().text).not.toMatch(/Component out of place|Accent 2/)
  })

  it('FR-6.1: a dismissed one is listed with Restore', async () => {
    found([H('H-4', 1)])
    act(() => { $beautyFile.set({ ...$beautyFile.get(), dismissed: { 'khH-41': { rule: 'H-4', reason: 'meant', level: 'warning' } } }) })
    await openList()
    await click(button('Dismissed by the agent (1)'))
    expect(button('Restore')).toBeDefined()
  })
})

describe('SRS-25 FR-6.5 a health group', () => {
  it('AC-15: names what it counts, not places', async () => {
    const inTheme = (i) => ({ ...H('H-6', i), variant: 'missing', area: 'tokens', subject: { assetType: 'token', id: 't', libraryId: 'f', libraryName: 'this file', name: 'color.a', path: '' } })
    found([inTheme(1), inTheme(2)])
    await openList()
    expect(button('List the 1 token')).toBeTruthy()
    expect(qa('button[aria-label^="Ignore Broken token, 1 token"]')).toHaveLength(1)
    expect(list().textContent).not.toContain('places')
  })
})


describe('SRS-25 FR-6.1 an ignored health finding', () => {
  it('AC-10: is under "Show ignored" in Page check, and Restore brings it back', async () => {
    const f = H('H-4', 1)
    found([f])
    act(() => { ignoreFindings([f], 'not-a-problem') })
    await openList()
    await click(button('Show ignored'))
    expect(list().textContent).toContain('Problem 1.')
    await click(button('Restore'))
    expect($beautyFile.get().ignored).toEqual({})
    expect(list().textContent).toContain("Design system: from the agent's last turn (1)")
  })
})
