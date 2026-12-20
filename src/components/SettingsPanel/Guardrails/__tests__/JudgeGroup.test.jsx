// @covers SRS-16 AC-10, SRS-16 AC-11
// SRS-16 FR-11 (the Design judge group of the Guardrails tab) and FR-12.3, FR-12.4 (the judge part of the log table).
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const settings = await import('@/stores/settingsStore')
const store = await import('@/stores/beautyLintStore')
const { default: Guardrails } = await import('../Guardrails')
const { default: JudgeGroup } = await import('../JudgeGroup')

let container
let root
let fetchMock
const render = (ui) => act(() => root.render(ui))
const q = (sel) => document.querySelector(sel)
const byText = (text, tag = 'button') => [...document.querySelectorAll(tag)].find((b) => b.textContent.trim() === text)
const click = (el) => act(() => { el.click() })
const text = (sel) => q(sel)?.textContent ?? ''
const radio = (id) => document.getElementById(`gr-judge-${id}`)
const g = () => settings.$guardrails.get()

const setProviders = ({ primary = 'openai', openaiValid = true, orKey = '', orValid = false, models = null } = {}) => {
  act(() => {
    settings.$primaryProvider.set(primary)
    settings.$imageProviderOverride.set('')
    settings.$openaiApiKey.set(primary === 'openai' ? 'good-oa' : '')
    settings.$isValidatedOpenai.set(primary === 'openai' && openaiValid)
    settings.$openrouterApiKey.set(primary === 'openrouter' ? 'good-or-primary' : orKey)
    settings.$isValidatedOpenrouter.set(primary === 'openrouter' ? openaiValid : orValid)
    settings.$levelModels.set({})
    settings.$modelCatalog.set(models ?? (primary === 'openai'
      ? { openai: { text: [{ id: 'gpt-6-luna', name: 'gpt-6-luna', provider: 'openai' }], image: [] } }
      : { openrouter: { text: [{ id: 'anthropic/claude-x', name: 'x', provider: 'openrouter', price: 1 }], image: [] } }))
  })
}

beforeEach(() => {
  fetchMock = vi.fn(async (url, opts = {}) => {
    const ok = (opts.headers?.Authorization || '').startsWith('Bearer good')
    return { ok, status: ok ? 200 : 401, json: async () => ({}) }
  })
  globalThis.fetch = fetchMock
  store.__resetBeautyLint()
  settings.$guardrails.set({ ...settings.GUARDRAILS_DEFAULTS, rules: {} })
  localStorage.removeItem('guardrails')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  setProviders()
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  document.body.innerHTML = ''
})

describe('SRS-16 AC-10 the Design judge group (FR-11)', () => {
  it('SRS-16 AC-10 FR-11.1: the second section of the tab is "Design judge", after "Beauty linter"', () => {
    render(<Guardrails />)
    const sections = [...document.querySelectorAll('section')]
    expect(sections.map((s) => s.querySelector('h3').textContent)).toEqual(['Beauty linter', 'Design judge'])
    expect(sections[1].getAttribute('aria-labelledby')).toBe('guardrails-judge')
  })

  it('SRS-16 AC-10 FR-11.2, NFR-6: the master is off by default; its help names the model, who bills it, TypeSafe and OpenRouter; it needs the suggestions master and writes the setting', () => {
    render(<JudgeGroup />)
    const sw = q('#gr-judge')
    expect(sw.checked).toBe(false)
    expect(text('label[for="gr-judge"]')).toBe('Use a design judge')
    expect(text('#gr-judge-help')).toBe('Sends a picture of the design to a decision model, which answers questions the measurements cannot. Under $0.002 per run with Luna; billed by OpenAI. With Jev the picture goes to TypeSafe through OpenRouter.')
    act(() => settings.setJudgeModel('jev'))
    expect(text('#gr-judge-help')).toContain('with Jev; billed by OpenRouter.')
    act(() => settings.setJudgeModel('luna'))
    act(() => settings.setGuardrail('suggest', false))
    expect(sw.getAttribute('aria-disabled')).toBe('true')
    click(sw)
    expect(g().judge).toBe(false)
    act(() => settings.setGuardrail('suggest', true))
    expect(sw.getAttribute('aria-disabled')).toBeNull()
    click(sw)
    expect(g().judge).toBe(true)
    expect(JSON.parse(localStorage.guardrails).judge).toBe(true)
  })

  it('SRS-16 AC-10 FR-11.3: one radio group "Judge" with Luna and Jev, Luna checked, each with its line', () => {
    render(<JudgeGroup />)
    const groups = document.querySelectorAll('[role="radiogroup"]')
    expect(groups).toHaveLength(1)
    expect(document.getElementById(groups[0].getAttribute('aria-labelledby')).textContent).toBe('Judge')
    const radios = [...groups[0].querySelectorAll('input[type="radio"]')]
    expect(radios.map((r) => document.querySelector(`label[for="${r.id}"]`).textContent)).toEqual(['OpenAI GPT-6 Luna', 'TypeSafe Jev'])
    expect(radios.map((r) => r.checked)).toEqual([true, false])
    expect(new Set(radios.map((r) => r.name)).size).toBe(1)
    expect(text('#gr-judge-luna-help')).toBe('Image input is production-ready. Through OpenAI.')
    expect(text('#gr-judge-jev-help')).toBe('Cheaper. Image input is experimental at TypeSafe. Through OpenRouter.')
    setProviders({ primary: 'openrouter' })
    expect(text('#gr-judge-luna-help')).toBe('Image input is production-ready. Through OpenRouter.')
  })

  it('SRS-16 AC-10 FR-11.4: Jev is disabled without a valid OpenRouter key; it cannot be chosen; a key makes it available; a key that stops working keeps the choice and shows the notice', () => {
    render(<JudgeGroup />)
    const jev = radio('jev')
    expect(jev.getAttribute('aria-disabled')).toBe('true')
    expect(jev.getAttribute('aria-describedby')).toContain('gr-judge-jev-reason')
    expect(text('#gr-judge-jev-reason')).toBe('Needs an OpenRouter key')
    click(jev)
    expect(g().judgeModel).toBe('luna')
    act(() => settings.$openrouterApiKey.set('good-or'))
    act(() => settings.$isValidatedOpenrouter.set(true))
    expect(jev.getAttribute('aria-disabled')).toBeNull()
    click(jev)
    expect(g().judgeModel).toBe('jev')
    expect(JSON.parse(localStorage.guardrails).judgeModel).toBe('jev')
    act(() => settings.setGuardrail('judge', true))
    act(() => settings.$isValidatedOpenrouter.set(false))
    expect(radio('jev').checked).toBe(true)
    expect(radio('jev').getAttribute('aria-disabled')).toBe('true')
    const notice = q('#gr-judge-unavailable')
    expect(notice.getAttribute('role')).toBe('status')
    expect(notice.textContent).toBe('Jev is not available: it needs an OpenRouter key. The judge does not run until the key is valid.')
    expect(g().judgeModel).toBe('jev')
    act(() => settings.setGuardrail('judge', false))
    expect(q('#gr-judge-unavailable')).toBeNull()
  })

  it('SRS-16 AC-10 FR-11.4: with the judge on and OpenAI as primary a key field appears; Enter checks the key and Jev becomes available; the field is absent with the judge off or with OpenRouter in use', async () => {
    render(<JudgeGroup />)
    expect(q('#openrouter-key')).toBeNull()
    act(() => settings.setGuardrail('judge', true))
    const input = q('#openrouter-key')
    expect(input).not.toBeNull()
    input.focus()
    expect(document.body.textContent).toContain('To use Jev, add an OpenRouter key. It is used for the judge only.')
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      set.call(input, 'good-or')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      await vi.waitFor(() => expect(settings.$isValidatedOpenrouter.get()).toBe(true))
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/key$/)
    expect(radio('jev').getAttribute('aria-disabled')).toBeNull()
    expect(q('#openrouter-key')).toBe(input) // the field stays: focus is kept and "Key verified" is announced
    expect(document.activeElement).toBe(input)
    expect(document.body.textContent).toContain('Key verified')
    expect(document.body.textContent).not.toContain('To use Jev, add an OpenRouter key')
    // OpenRouter in use and its key not valid: the hint, no field
    setProviders({ primary: 'openrouter', openaiValid: false })
    expect(q('#openrouter-key')).toBeNull()
    expect(document.body.textContent).toContain('Add a working OpenRouter key in Settings > Models.')
  })

  it('SRS-16 AC-10 FR-11.5: the two sub-switches are on by default, aria-disabled while the judge or the suggestions are off, and write the setting when both are on; the review help follows "Review after each turn"', () => {
    render(<JudgeGroup />)
    for (const id of ['gr-judge-review', 'gr-judge-unsure']) {
      const el = document.getElementById(id)
      expect(el.checked).toBe(true)
      expect(el.getAttribute('aria-disabled')).toBe('true')
      click(el)
      expect(el.checked).toBe(true)
    }
    expect(text('#gr-judge-review-help')).toBe('Does nothing until "Review after each turn" is on.')
    expect(text('#gr-judge-unsure-help')).toBe('Adds up to 3 judgements the judge was not sure about, marked Unsure.')
    act(() => settings.setGuardrail('judge', true))
    click(document.getElementById('gr-judge-review'))
    click(document.getElementById('gr-judge-unsure'))
    expect(g()).toMatchObject({ judgeInReview: false, judgeIncludeUnsure: false })
    expect(JSON.parse(localStorage.guardrails)).toMatchObject({ judgeInReview: false, judgeIncludeUnsure: false })
    act(() => settings.setGuardrail('reviewAfterTurn', true))
    expect(text('#gr-judge-review-help')).toBe('Judges one screen the agent changed, in the review after each turn.')
    act(() => settings.setGuardrail('suggest', false))
    expect(document.getElementById('gr-judge-review').getAttribute('aria-disabled')).toBe('true')
  })

  it('SRS-16 AC-10 FR-11.6: the same-family note shows for Luna with OpenAI models, not for Jev, not with the judge off, and follows the models on OpenRouter', () => {
    const NOTE = "The judge and the agent are from the same model family. Judges tend to be lenient with their own family's work."
    render(<JudgeGroup />)
    expect(q('#gr-judge-family')).toBeNull() // judge off
    act(() => settings.setGuardrail('judge', true))
    expect(text('#gr-judge-family')).toBe(NOTE)
    act(() => settings.$openrouterApiKey.set('good-or'))
    act(() => settings.$isValidatedOpenrouter.set(true))
    act(() => settings.setJudgeModel('jev'))
    expect(q('#gr-judge-family')).toBeNull()
    act(() => settings.setJudgeModel('luna'))
    setProviders({ primary: 'openrouter' })
    expect(q('#gr-judge-family')).toBeNull() // every level on a non-OpenAI model
    setProviders({ primary: 'openrouter', models: { openrouter: { text: [{ id: 'anthropic/claude-x', provider: 'openrouter', price: 1 }, { id: 'openai/gpt-6', provider: 'openrouter', price: 2 }], image: [] } } })
    act(() => settings.$levelModels.set({ low: 'openai/gpt-6' }))
    expect(text('#gr-judge-family')).toBe(NOTE)
  })

  it('SRS-16 AC-10 FR-11.7, NFR-8: the switches have a role and a name; every radio has a label and a description that exists', () => {
    render(<Guardrails />)
    const group = q('section[aria-labelledby="guardrails-judge"]')
    const switches = [...group.querySelectorAll('input[role="switch"]')]
    expect(switches.map((s) => s.id)).toEqual(['gr-judge', 'gr-judge-review', 'gr-judge-unsure'])
    for (const sw of document.querySelectorAll('input[role="switch"]')) {
      const name = sw.getAttribute('aria-label') || document.querySelector(`label[for="${sw.id}"]`)?.textContent
      expect(name, sw.id).toBeTruthy()
    }
    for (const r of group.querySelectorAll('input[type="radio"]')) {
      expect(document.querySelector(`label[for="${r.id}"]`)?.textContent, r.id).toBeTruthy()
      for (const id of r.getAttribute('aria-describedby').split(' ')) expect(document.getElementById(id), id).not.toBeNull()
    }
  })

  it('SRS-16 AC-10 NFR-8: at 320 px the rows are the wrapping grid rows and no element has a fixed width (visual check is V-10)', () => {
    render(<JudgeGroup />)
    for (const row of document.querySelectorAll('[data-testid="judge-option"]')) expect(row.className).toMatch(/switchRow/)
    for (const el of document.querySelectorAll('section *')) expect(el.style.width, el.tagName).toBe('')
    for (const sw of document.querySelectorAll('input[role="switch"]')) expect(sw.parentElement.className).toMatch(/switchRow/)
  })
})

describe('SRS-16 AC-11 the judge part of the log table (FR-12.3, FR-12.4)', () => {
  const counts = {
    'J:run': { judge: { runs: 3, runsLuna: 2, runsJev: 1, requests: 10, cachedRequests: 2, ms: 6000, costMicro: 2400, stageJ1: 3, stageJ2: 3 } },
    'J:focal_point': { judge: { asked: 12, signal: 9, suggested: 4, dismissedByAgent: 1, fixedByAgent: 1, rechecked: 2, settled: 1 } },
    'J:overlap': { judge: { asked: 50, signal: 20, oNothing: 50 } },
  }
  const seed = (c = counts) => act(() => store.$beautyLogView.set({ file: c, total: c, scores: 0 }))

  it('SRS-16 AC-11 FR-12.3: the heading, the run lines and one row per question with the share next to Signal, and the column headers', () => {
    render(<Guardrails />)
    expect(document.body.textContent).toContain('Nothing counted yet.')
    seed()
    expect([...document.querySelectorAll('h5')].map((h) => h.textContent)).toContain('Design judge')
    const lines = [...document.querySelectorAll('[data-testid="judge-runs"] li')].map((l) => l.textContent)
    expect(lines[0]).toBe('Runs: 3 (Luna 2, Jev 1).')
    expect(lines).toContain('Cost: $0.0024.')
    const rows = [...document.querySelectorAll('[data-testid="judge-log-row"]')]
    expect(rows).toHaveLength(2)
    expect(rows[0].className).toMatch(/judgeRow/)
    const focal = rows.find((r) => r.querySelector('th').textContent.startsWith('focal point'))
    expect([...focal.querySelectorAll('td')].map((td) => td.textContent)).toEqual(['12', '9 (75%)', '1 (50%)', '4', '1', '1 (25%)', '0'])
    expect([...focal.querySelectorAll('td')].every((td) => td.getAttribute('data-label'))).toBe(true)
    const table = rows[0].closest('table')
    expect(table.querySelector('caption').textContent).toBe('Design judge log')
    expect([...table.querySelectorAll('th[scope="col"]')].map((h) => h.textContent)).toEqual(['Question', 'Asked', 'Signal', 'Settled', 'Given', 'Fixed by the agent', 'Dismissed by the agent', 'Restored by you'])
  })

  it('SRS-16 AC-11 FR-12.4: a question asked 50 times and unsure more than half the time is marked as a candidate to drop', () => {
    render(<Guardrails />)
    seed()
    const rows = [...document.querySelectorAll('[data-testid="judge-log-row"]')]
    expect(rows.find((r) => r.querySelector('th').textContent.startsWith('breaker: overlap')).querySelector('th').textContent).toBe('breaker: overlap - candidate to drop from the question set')
    expect(rows.find((r) => r.querySelector('th').textContent.startsWith('focal point')).querySelector('th').textContent).toBe('focal point')
  })

  it('SRS-16 AC-11 FR-12.3: Copy report writes the Design judge runs line; judge counts alone hide the empty text; Reset clears the rows', async () => {
    const write = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true })
    render(<Guardrails />)
    seed({ 'J:run': counts['J:run'] })
    expect(document.body.textContent).not.toContain('Nothing counted yet.')
    seed()
    await act(async () => { byText('Copy report').click() })
    expect(write).toHaveBeenCalledTimes(1)
    expect(write.mock.calls[0][0]).toContain('Design judge runs: Runs: 3')
    expect(write.mock.calls[0][0]).toContain('J:focal_point focal point: asked 12')
    click(byText('Reset'))
    click([...document.querySelectorAll('[role="group"] button')].find((b) => b.textContent === 'Reset'))
    expect(document.querySelectorAll('[data-testid="judge-log-row"]')).toHaveLength(0)
    expect(document.body.textContent).toContain('Nothing counted yet.')
  })
})
