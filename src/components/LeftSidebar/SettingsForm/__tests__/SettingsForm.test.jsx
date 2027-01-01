// @covers SRS-20 AC-9, SRS-20 AC-10
// SRS-20 FR-8.1 to FR-8.3, FR-8.7, FR-9.1 to FR-9.3, FR-9.5, FR-9.8: the Models step of the AI setup.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('openai', () => ({ default: class { get models() { return { list: async () => ({ data: [] }) } } } }))
Element.prototype.scrollIntoView = () => {} // jsdom has none; ModelCombobox scrolls the active option
globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: [] }) }))

const S = await import('@/stores/settingsStore')
const { buildOpenrouterModels } = await import('@/stores/aiSetupLogic')
const { default: SettingsForm } = await import('../SettingsForm')
const { setFastEditsBuilt } = await import('@/utils/fastEditSwitch')
const { SWITCHES } = await import('@/utils/switches')

const TEXT = ['gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.3-sol', 'gpt-6.3-astra'].map((id) => ({ id, name: id, provider: 'openai' }))
const IMAGES = [{ id: 'gpt-image-2.6-flare', name: 'gpt-image-2.6-flare', provider: 'openai' }]
const ALL_ON = { ultra: true, high: true, medium: true, low: true }

let container
let root
const render = () => act(() => root.render(<SettingsForm />))
const q = (sel) => container.querySelector(sel)
const qa = (sel) => [...container.querySelectorAll(sel)]
const click = (el) => act(() => { el.click() })
const byText = (text, tag = 'button') => qa(tag).find((b) => b.textContent.trim() === text)
const sw = (name) => qa('[role="switch"]').find((e) => e.getAttribute('aria-label') === name)

function seedOpenai() {
  S.$primaryProvider.set('openai'); S.$imageProviderOverride.set('')
  S.$openaiApiKey.set('good'); S.$isValidatedOpenai.set(true)
  S.$modelCatalog.set({ openai: { text: TEXT, image: IMAGES } })
  S.$levelModels.set({}); S.$selectedImageModel.set('gpt-image-2.6-flare')
  S.$levelEnabled.set({ ...ALL_ON }); S.$imagesEnabled.set(true); S.$decisionsEnabled.set(true); S.$decisionModel.set('luna')
  S.resetIntelligenceLevel()
}

function seedOpenrouter() {
  seedOpenai()
  const api = (id, out = ['text']) => ({
    id, name: id, supported_parameters: ['tools', 'structured_outputs'],
    architecture: { input_modalities: ['text'], output_modalities: out }, pricing: { prompt: '0.000001', completion: '0.000001' },
  })
  const lists = buildOpenrouterModels([
    api('openai/gpt-6-luna'), api('openai/gpt-6-luna-decisions'), api('typesafe/jev-1.14'),
    api('google/gemini-3.1-flash-lite-image', ['image', 'text']),
  ])
  S.$primaryProvider.set('openrouter'); S.$openrouterApiKey.set('good'); S.$isValidatedOpenrouter.set(true)
  S.$modelCatalog.set({ openrouter: lists })
  S.$selectedImageModel.set('google/gemini-3.1-flash-lite-image')
}

const openSteps = () => { render(); click(byText('Edit')) }

beforeEach(() => {
  seedOpenai()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('SRS-20 AC-9: text level switches', () => {
  it('SRS-20 AC-9 FR-8.1, FR-8.3: four switches, all on; turning Low off changes the help line, disables its combobox and says why', () => {
    openSteps()
    const names = ['Ultra level', 'High level', 'Medium level', 'Low level']
    for (const n of names) {
      expect(sw(n).checked, n).toBe(true)
      expect(sw(n).getAttribute('type')).toBe('checkbox')
    }
    expect(container.textContent).toContain('Every message starts at Low.')
    click(sw('Low level'))
    expect(sw('Low level').checked).toBe(false)
    expect(container.textContent).toContain('Every message starts at Medium.')
    expect(q('#level-model-low').disabled).toBe(true)
    expect(q('#level-model-medium').disabled).toBe(false)
    expect(container.textContent).toContain('Off · not offered in the chat')
    expect(sw('Low level').getAttribute('aria-describedby')).toBe('level-off-low')
    expect(q('#level-off-low').textContent).toBe('Off · not offered in the chat')
  })

  it('SRS-20 AC-9 FR-8.2: the last level on cannot be turned off; its switch is aria-disabled and described by the note', () => {
    S.$levelEnabled.set({ ultra: false, high: false, medium: false, low: true })
    openSteps()
    const low = sw('Low level')
    expect(low.getAttribute('aria-disabled')).toBe('true')
    expect(low.getAttribute('aria-describedby')).toBe('level-note-low')
    expect(q('#level-note-low').textContent).toBe('At least one level stays on')
    click(low)
    expect(S.$levelEnabled.get().low).toBe(true)
    expect(sw('Ultra level').getAttribute('aria-disabled')).toBeNull()
  })
})

describe('SRS-20 AC-10: Images and Decisions rows', () => {
  it('SRS-20 AC-10 FR-9.1: Images has a switch, no "Optional" tag and no off button; off dims the combobox and keeps the value', () => {
    openSteps()
    expect(sw('Images').checked).toBe(true)
    expect(container.textContent).not.toContain('Optional')
    expect(container.textContent).not.toContain('Turn image generation off')
    click(sw('Images'))
    expect(S.$imagesEnabled.get()).toBe(false)
    expect(q('#image-model').disabled).toBe(true)
    expect(q('#image-model').placeholder).toBe('openai: gpt-image-2.6-flare')
    expect(container.textContent).toContain('Off · the agent cannot generate images')
    expect(sw('Images').getAttribute('aria-describedby')).toBe('images-off')
    expect(q('#images-off').textContent).toBe('Off · the agent cannot generate images')
    expect(S.$selectedImageModel.get()).toBe('gpt-image-2.6-flare')
  })

  it('SRS-20 AC-10 FR-9.3, FR-9.8: Decisions on OpenAI is static text, with no select or combobox in the row', () => {
    openSteps()
    const row = q('#decision-model').closest('div[class*="modelRow"]')
    expect(q('#decision-model').textContent).toBe('OpenAI: gpt-6-luna (Decisions)')
    expect(row.querySelector('select, [role="combobox"], input:not([role="switch"]), [disabled]')).toBeNull()
    expect(q('#decisions-help').textContent).toBe('Used by Opinion rules in Guardrails. A separate model from your text models.')
    expect(row.textContent).toContain('OpenAI')
    click(sw('Decisions'))
    expect(S.$decisionsEnabled.get()).toBe(false)
    expect(q('#decisions-help').textContent).toBe('Off · Opinion rules in Guardrails do not run.')
  })

  it('SRS-20 AC-10 FR-9.3, FR-9.4: Decisions on OpenRouter is a combobox of two entries; Jev sets the decision model; switching provider shows the static text and Luna', () => {
    seedOpenrouter()
    openSteps()
    const input = q('#decision-model')
    expect(input.getAttribute('role')).toBe('combobox')
    expect(input.placeholder).toBe('OpenAI: openai/gpt-6-luna-decisions')
    act(() => input.focus())
    const options = qa('#decision-model-list [role="option"]').map((o) => o.textContent)
    expect(options).toEqual(['OpenAI: openai/gpt-6-luna-decisions', 'TypeSafe: typesafe/jev-1.14'])
    const jev = qa('#decision-model-list [role="option"]')[1]
    act(() => { jev.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })) })
    expect(S.$decisionModel.get()).toBe('jev')
    act(() => S.$primaryProvider.set('openai'))
    expect(S.$decisionModel.get()).toBe('luna')
  })

  it('SRS-20 AC-10 FR-9.7: no decision model is in any text or image list of the form', () => {
    seedOpenrouter()
    openSteps()
    for (const id of ['ultra', 'high', 'medium', 'low']) {
      act(() => q(`#level-model-${id}`).focus())
      const text = qa(`#level-model-${id}-list [role="option"]`).map((o) => o.textContent).join('|')
      expect(text).not.toMatch(/decisions|jev/i)
      expect(text).toContain('openai/gpt-6-luna')
    }
  })

  it('SRS-20 AC-10 FR-9.5: each provider card has the chips Text, Images and Decisions', () => {
    openSteps()
    for (const p of ['openai', 'openrouter']) {
      const chips = qa(`#provider-card-${p} span[class*="capability"]`).map((c) => c.textContent.trim())
      expect(chips).toEqual(['Text', 'Images', 'Decisions'])
    }
  })
})

describe('SRS-34 AC-24: the Fast edits row', () => {
  afterEach(() => { setFastEditsBuilt(SWITCHES.fastEdits); S.$fastEditsEnabled.set(SWITCHES.fastEdits) })
  const help = () => q('#fast-edits-help').textContent

  it('SRS-34 AC-24: not built: the Models page has no Fast edits row, also with a stored "on"', () => {
    setFastEditsBuilt(false)
    S.$fastEditsEnabled.set(true)
    openSteps()
    expect(sw('Fast edits')).toBeUndefined()
    expect(q('#fast-edits-help')).toBeNull()
    expect(container.textContent).not.toContain('Fast edit')
  })

  it('SRS-34 AC-24: built and on, the text says what is sent and to whom, off and on', () => {
    setFastEditsBuilt(true)
    S.$fastEditsEnabled.set(true)
    openSteps()
    expect(sw('Fast edits').checked).toBe(true)
    click(sw('Fast edits'))
    expect(S.$fastEditsEnabled.get()).toBe(false)
    const sent = 'your message and the names, texts, sizes and colours of the shapes of the board are sent to'
    expect(help()).toContain(`${sent} OpenAI. No picture is sent.`)
    click(sw('Fast edits'))
    expect(S.$fastEditsEnabled.get()).toBe(true)
    expect(help()).toContain(`${sent} OpenAI. No picture is sent.`)
  })

  it('SRS-34 AC-24: at first the user\'s switch follows the build switch; switched off, it stays off after a reload', async () => {
    delete localStorage.fastEditsEnabled
    vi.resetModules()
    expect((await import('@/stores/settingsStore')).$fastEditsEnabled.get()).toBe(SWITCHES.fastEdits)
    localStorage.fastEditsEnabled = 'false' // as the persistent atom writes it
    vi.resetModules()
    const fresh = await import('@/stores/settingsStore')
    expect(fresh.$fastEditsEnabled.get()).toBe(false)
  })

  it('SRS-34 AC-24: on OpenRouter the text names who gets it, per decision model', () => {
    seedOpenrouter()
    setFastEditsBuilt(true)
    openSteps()
    expect(help()).toContain('sent to OpenAI through OpenRouter.')
    act(() => S.setDecisionModel('jev'))
    expect(help()).toContain('sent to TypeSafe through OpenRouter.')
  })
})

describe('SRS-20 AC-9 / AC-10: the Summary', () => {
  const summary = () => Object.fromEntries(qa('dl dt').map((dt) => [dt.textContent.trim(), dt.nextElementSibling.textContent.trim()]))

  it('SRS-20 AC-9 FR-8.7, AC-10 FR-9.5: a level that is off, Images off and Decisions read Off or the model', () => {
    S.$levelEnabled.set({ ...ALL_ON, high: false })
    S.$imagesEnabled.set(false)
    render()
    expect(summary()).toMatchObject({ High: 'Off', Images: 'Off', Decisions: 'gpt-6-luna (Decisions)', Low: 'gpt-6-luna' })
    act(() => S.setDecisionsEnabled(false))
    expect(summary().Decisions).toBe('Off')
  })

  it('SRS-20 AC-10 FR-9.5: Decisions on OpenRouter with Jev reads the slug', () => {
    seedOpenrouter()
    S.setDecisionModel('jev')
    render()
    expect(summary().Decisions).toBe('typesafe/jev-1.14')
  })
})

describe('SRS-20 FR-2 focus stays in the form', () => {
  it('SRS-20 FR-2: focus stays in the form after "Use the default" and "Done"', () => {
    S.$levelModels.set({ low: 'gpt-6.3-sol' })
    openSteps()
    const use = qa('button').find((b) => b.textContent.startsWith('Use the default'))
    act(() => use.focus())
    click(use)
    expect(document.activeElement).toBe(q('#level-model-low'))
    const done = byText('Done')
    act(() => done.focus())
    click(done)
    expect(document.activeElement).toBe(byText('Edit'))
  })
})
