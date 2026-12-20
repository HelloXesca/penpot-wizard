// SRS-15 AC-20: the Guardrails tab (FR-23, FR-8.2, FR-10).
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/components/LeftSidebar/SettingsForm/SettingsForm', () => ({ default: () => <div>models</div> }))
vi.mock('@/components/LeftSidebar/AgentsList/AgentsList', () => ({ default: () => <div>agents</div> }))
vi.mock('@/components/LeftSidebar/Tools/Tools', () => ({ default: () => <div>tools</div> }))
vi.mock('@/components/LeftSidebar/Skills/Skills', () => ({ default: () => <div>skills</div> }))

const settings = await import('@/stores/settingsStore')
const store = await import('@/stores/beautyLintStore')
const { bump } = await import('@/stores/beautyLog')
const { default: Guardrails } = await import('../Guardrails')
const { default: SettingsPanel } = await import('@/components/SettingsPanel/SettingsPanel')
const { default: BeautyRow } = await import('@/components/Chat/Footer/BeautyRow')

let container
let root
const render = (ui) => act(() => root.render(ui))
const q = (sel, scope = document) => scope.querySelector(sel)
const byText = (text, tag = 'button') => [...document.querySelectorAll(tag)].find((b) => b.textContent.trim() === text)
const click = (el) => act(() => { el.click() })

beforeEach(() => {
  store.__resetBeautyLint()
  settings.$guardrails.set({ ...settings.GUARDRAILS_DEFAULTS, rules: {} })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  document.body.innerHTML = ''
})

describe('SRS-15 AC-20 the Guardrails tab (FR-23)', () => {
  it('SRS-15 AC-20 FR-23.1: the tab comes after Skills; locked with the hint until Models is set up; opens when it is', () => {
    const connected = vi.spyOn(settings.$isConnected, 'get')
    connected.mockReturnValue(false)
    render(<SettingsPanel isOpen onClose={() => {}} />)
    const tabs = [...document.querySelectorAll('[role="dialog"] button')].map((b) => b.textContent.trim())
    expect(tabs.slice(0, 5)).toEqual(['Models', 'Agents', 'Tools', 'Skills', 'Guardrails'])
    const g = byText('Guardrails')
    expect(g.disabled).toBe(true)
    expect(document.getElementById('settings-lock-hint').textContent).toContain('Guardrails')
    connected.mockRestore()
  })

  it('SRS-15 AC-20 FR-23.2, FR-23.3: master off keeps the three switches and every Suggest switch visible, aria-disabled and unchanged by a click', () => {
    render(<Guardrails />)
    click(q('#gr-suggest'))
    expect(settings.$guardrails.get().suggest).toBe(false)
    for (const id of ['gr-review', 'gr-hints', 'gr-picture', 'rule-B-1-suggest']) {
      const el = document.getElementById(id)
      expect(el).not.toBeNull()
      expect(el.getAttribute('aria-disabled')).toBe('true')
    }
    click(document.getElementById('gr-hints'))
    expect(settings.$guardrails.get().includeHints).toBe(false)
    click(q('#gr-suggest'))
    click(document.getElementById('gr-hints'))
    expect(settings.$guardrails.get().includeHints).toBe(true)
  })

  it('SRS-15 AC-20 FR-23.4: 12 rules, thirds off, each switch writes the setting; Reset to defaults keeps the other switches', () => {
    render(<Guardrails />)
    expect(document.querySelectorAll('[data-testid="rule-row"]')).toHaveLength(12)
    expect(document.getElementById('rule-B-10T-show').checked).toBe(false)
    click(document.getElementById('rule-B-2-show'))
    click(document.getElementById('rule-B-2-suggest'))
    expect(settings.$guardrails.get().rules['B-2']).toEqual({ show: false, suggest: false })
    expect(JSON.parse(localStorage.guardrails).rules['B-2']).toEqual({ show: false, suggest: false })
    click(document.getElementById('gr-hints'))
    click(byText('Reset to defaults'))
    expect(settings.$guardrails.get().rules).toEqual({})
    expect(settings.$guardrails.get().includeHints).toBe(true)
  })

  it('SRS-15 AC-20 FR-10: "Show findings under the message box" off hides the row; "Show hints" off hides the hints section', () => {
    store.$beautyLint.set({ status: 'idle', old: false, notice: null, result: {
      requestId: 'r', at: 1, signature: 's', scope: { kind: 'page', pageName: 'Home', shapeIds: [] }, checked: 1, units: [], dropped: 0,
      findings: [{ key: 'k1', rule: 'B-8', level: 'hint', shapes: [{ id: 'a', name: 'a' }], owner: { id: 'u', path: [] }, message: 'm' }],
    } })
    render(<><Guardrails /><BeautyRow /></>)
    expect(document.querySelector('[data-testid="beauty-row"]')).not.toBeNull()
    click(document.getElementById('gr-row'))
    expect(document.querySelector('[data-testid="beauty-row"]')).toBeNull()
    click(document.getElementById('gr-row'))
    click(document.getElementById('gr-showhints'))
    expect(document.querySelector('[data-testid="beauty-row"]').textContent).toContain('Beauty check: no findings')
    click(document.getElementById('gr-showhints'))
    expect(document.querySelector('button[aria-controls="beauty-list"]').textContent).toBe('Beauty check: 0 warnings, 1 hint')
  })

  it('SRS-15 AC-20 FR-23.6: every switch has an accessible name and the tables have column headers', () => {
    render(<Guardrails />)
    for (const sw of document.querySelectorAll('input[role="switch"]')) {
      const name = sw.getAttribute('aria-label') || document.querySelector(`label[for="${sw.id}"]`)?.textContent
      expect(name, sw.id).toBeTruthy()
    }
    expect(document.getElementById('rule-B-1-show').getAttribute('aria-label')).toBe('Show Off centre')
    expect([...document.querySelectorAll('th[scope="col"]')].map((h) => h.textContent).slice(0, 4)).toEqual(['Rule', 'Level', 'Show', 'Suggest'])
    expect(q('.visuallyHidden, [class*="visuallyHidden"]').textContent).toBe('Beauty rules')
  })

  it('SRS-15 AC-20 FR-23.4: the rule rows carry the stacking class for 320 px', () => {
    render(<Guardrails />)
    expect(document.querySelector('[data-testid="rule-row"]').className).toMatch(/ruleRow/)
  })
})

const EXPECTED_Q = ['Q-1', 'Q-2', 'Q-3', 'Q-4', 'Q-5', 'Q-6', 'Q-7', 'Q-8', 'Q-9', 'Q-10']

describe('SRS-17 AC-7 the Quality rules in the Guardrails tab (SRS-17 FR-12)', () => {
  it('SRS-17 AC-7 SRS-17 FR-12.2: the Q rules are listed under the heading "Quality", after the B rules', () => {
    render(<Guardrails />)
    const heading = [...document.querySelectorAll('h4')].find((h) => h.textContent === 'Quality')
    expect(heading).toBeTruthy()
    const bRows = [...document.querySelectorAll('[data-testid="rule-row"]')]
    const qRows = [...document.querySelectorAll('[data-testid="quality-rule-row"]')]
    expect(bRows).toHaveLength(12)
    expect(qRows).toHaveLength(10)
    expect(bRows.some((r) => r.querySelector('input[id^="rule-Q-"]'))).toBe(false)
    expect(bRows[bRows.length - 1].compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(heading.compareDocumentPosition(qRows[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(qRows.map((r) => r.querySelector('input[id$="-show"]').id)).toEqual(EXPECTED_Q.map((id) => `rule-${id}-show`))
    expect([...document.querySelectorAll('.visuallyHidden, [class*="visuallyHidden"]')].map((c) => c.textContent).slice(0, 2)).toEqual(['Beauty rules', 'Quality rules'])
  })

  it('SRS-17 AC-7 SRS-17 FR-12.1: Show and Suggest are on by default and each switch writes the setting; Reset to defaults clears it', () => {
    render(<Guardrails />)
    for (const id of EXPECTED_Q) {
      expect(document.getElementById(`rule-${id}-show`).checked, id).toBe(true)
      expect(document.getElementById(`rule-${id}-suggest`).checked, id).toBe(true)
    }
    click(document.getElementById('rule-Q-1-show'))
    click(document.getElementById('rule-Q-1-suggest'))
    expect(settings.$guardrails.get().rules['Q-1']).toEqual({ show: false, suggest: false })
    expect(settings.activeRuleIds(settings.$guardrails.get(), 'row')).not.toContain('Q-1')
    click(byText('Reset to defaults'))
    expect(settings.$guardrails.get().rules).toEqual({})
  })

  it('SRS-17 AC-7 SRS-17 FR-12.2: with suggestions off, the Suggest switch of a Q rule is aria-disabled', () => {
    render(<Guardrails />)
    click(q('#gr-suggest'))
    for (const id of EXPECTED_Q) expect(document.getElementById(`rule-${id}-suggest`).getAttribute('aria-disabled'), id).toBe('true')
  })
})

describe('SRS-15 AC-8 the log table (FR-8.2)', () => {
  const seed = () => act(() => {
    const counts = bump(bump({}, 'B-1', 'warning', 'shown', 4), 'B-1', 'warning', 'ignoredNotProblem', 1)
    store.$beautyLogView.set({ file: counts, total: counts, scores: 0 })
  })

  it('SRS-15 AC-8 FR-8.2: empty text; one row per rule with the ignored share; Copy report writes the report; Reset asks first', async () => {
    render(<Guardrails />)
    expect(document.body.textContent).toContain('Nothing counted yet. Counts appear as findings are shown.')
    seed()
    const rows = document.querySelectorAll('[data-testid="log-row"]')
    expect(rows).toHaveLength(1)
    expect(rows[0].textContent).toContain('1 (25%)')
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await act(async () => { byText('Copy report').click() })
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText.mock.calls[0][0]).toContain('B-1 Off centre (warning): shown 4')
    expect(document.body.textContent).toContain('Copied')
    click(byText('Reset'))
    expect(document.body.textContent).toContain('Reset the log for all files?')
    expect(document.querySelectorAll('[data-testid="log-row"]')).toHaveLength(1)
    click(document.querySelector('[role="group"] button'))
    expect(document.querySelectorAll('[data-testid="log-row"]')).toHaveLength(0)
  })

  it('SRS-15 AC-8 FR-8.2: when the clipboard fails the report is shown to select', async () => {
    render(<Guardrails />)
    seed()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new Error('no') } }, configurable: true })
    await act(async () => { byText('Copy report').click() })
    expect(document.body.textContent).toContain("Couldn't copy. Select the text below.")
    expect(document.querySelector('textarea[readonly]').value).toContain('Beauty check log')
  })
})
