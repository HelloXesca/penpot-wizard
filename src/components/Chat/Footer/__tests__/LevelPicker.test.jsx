// @covers SRS-7 AC-1, SRS-20 AC-9
// SRS-7 AC-1: the intelligence level picker in the message box (FR-1). SRS-20 AC-9: levels that are off (FR-8.4, D-16).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import LevelPicker from '../LevelPicker'
import {
  $primaryProvider, $openaiApiKey, $isValidatedOpenai, $modelCatalog, $levelModels,
  $intelligenceLevel, resetIntelligenceLevel, $levelEnabled, setLevelEnabled,
} from '@/stores/settingsStore'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const TEXT = ['gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.3-sol', 'gpt-6.3-astra']
  .map((id) => ({ id, name: id, provider: 'openai' }))

let container
let root
const render = (ui) => act(() => root.render(ui))
const select = () => container.querySelector('select')

beforeEach(() => {
  $primaryProvider.set('openai'); $openaiApiKey.set('k'); $isValidatedOpenai.set(true)
  $modelCatalog.set({ openai: { text: TEXT, image: [] } })
  $levelModels.set({})
  $levelEnabled.set({ ultra: true, high: true, medium: true, low: true })
  resetIntelligenceLevel()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('SRS-7 AC-1: level picker', () => {
  it('AC-1: lists Ultra, High, Medium, Low with hint and model, and starts at Low (FR-1.2, FR-1.3)', () => {
    render(<LevelPicker />)
    const options = [...select().options].map((o) => [o.value, o.textContent])
    expect(options).toEqual([
      ['ultra', 'Ultra · Hardest tasks, slowest, highest cost · gpt-6.3-astra'],
      ['high', 'High · Harder tasks, slower · gpt-6.3-sol'],
      ['medium', 'Medium · Most tasks · gpt-6.1-terra'],
      ['low', 'Low · Quick edits, fastest, lowest cost · gpt-6-luna'],
    ])
    expect(select().value).toBe('low')
    expect(container.textContent).toContain('Low') // the closed picker shows the label only
  })

  it('AC-1: has an accessible name and is a native select (keyboard support) (FR-1.4)', () => {
    render(<LevelPicker />)
    expect(select().getAttribute('aria-label')).toBe('Intelligence level')
    expect(select().tagName).toBe('SELECT')
  })

  it('AC-1: choosing a level updates the store and calls onChange', () => {
    const onChange = vi.fn()
    render(<LevelPicker onChange={onChange} />)
    act(() => {
      select().value = 'high'
      select().dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect($intelligenceLevel.get()).toBe('high')
    expect(onChange).toHaveBeenCalledWith('high')
    expect(container.querySelector('[aria-hidden="true"]').textContent).toBe('High')
  })

  it('AC-1: is disabled while a turn runs (FR-1.5)', () => {
    render(<LevelPicker disabled />)
    expect(select().disabled).toBe(true)
  })

  it('AC-1: shows an override chosen in Settings (FR-2)', () => {
    $levelModels.set({ ultra: 'gpt-6.1-terra' })
    render(<LevelPicker />)
    expect(select().options[0].textContent).toBe('Ultra · Hardest tasks, slowest, highest cost · gpt-6.1-terra')
  })
})

describe('SRS-20 AC-9: picker and levels that are off', () => {
  it('SRS-20 AC-9 FR-8.4: lists only the levels that are on, Ultra first', () => {
    act(() => { setLevelEnabled('ultra', false); setLevelEnabled('medium', false) })
    render(<LevelPicker />)
    expect([...select().options].map((o) => o.value)).toEqual(['high', 'low'])
  })

  it('SRS-20 AC-9 FR-8.3: a level turned off while the picker is on it moves the select to the start level', () => {
    act(() => { $intelligenceLevel.set('low'); setLevelEnabled('high', true) })
    act(() => setLevelEnabled('low', false))
    render(<LevelPicker />)
    expect(select().value).toBe('medium')
    act(() => { setLevelEnabled('low', true); setLevelEnabled('medium', false) })
    expect(select().value).toBe('low')
  })

  it('SRS-20 AC-9 FR-8.4, D-16: with one level on there is no select, only its name; nothing is disabled', () => {
    act(() => { setLevelEnabled('ultra', false); setLevelEnabled('high', false); setLevelEnabled('medium', false) })
    render(<LevelPicker />)
    expect(select()).toBeNull()
    const span = container.firstElementChild
    expect(span.textContent).toBe('Low')
    expect(span.getAttribute('title')).toBe('Turn on more levels in Settings > Models')
    expect(container.querySelector('[disabled]')).toBeNull()
  })

  it('SRS-20 AC-9 FR-8.4: turning a second level on brings the select back', () => {
    act(() => { setLevelEnabled('ultra', false); setLevelEnabled('high', false); setLevelEnabled('medium', false) })
    render(<LevelPicker />)
    expect(select()).toBeNull()
    act(() => setLevelEnabled('high', true))
    expect([...select().options].map((o) => o.value)).toEqual(['high', 'low'])
  })
})
