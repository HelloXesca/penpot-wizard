// SRS-20 AC-2 (FR-2, FR-10.1), AC-3 (FR-3, FR-4.4, NFR-3) and AC-13 (FR-12.1): the Guardrails tab.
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
const routing = await import('@/stores/guardrailRoutingStore')
const rules = await import('@/utils/guardrailRules')
const v2lib = await import('@/utils/guardrailSettings')
const view = await import('@/utils/guardrailTableView')
const { default: Guardrails } = await import('../Guardrails')
const { default: SettingsPanel } = await import('@/components/SettingsPanel/SettingsPanel')

const { GUARDRAIL_RULES, ruleById } = rules
const { $guardrailsV2 } = settings

let container
let root
const render = (ui) => act(() => root.render(ui))
const click = (el) => act(() => { el.click() })
const byLabel = (label, scope = document) => scope.querySelector(`[aria-label="${label}"]`)
const checked = (el) => el.getAttribute('aria-checked')
const rowOf = (id) => document.querySelector(`tr[data-rule="${id}"]:not([data-level])`)
const childRows = (id) => [...document.querySelectorAll(`tr[data-rule="${id}"][data-level]`)]
const tabText = () => container.textContent
const expand = (id) => click(byLabel(`${ruleById(id).name} levels`))
const expandAll = () => GUARDRAIL_RULES.filter(view.isMultiLevel).forEach((r) => expand(r.id))
const filterBtn = (label) => [...document.querySelectorAll('[aria-label="Filter by type"] button')].find((b) => b.textContent === label)
// persistentAtom writes storage properties (not setItem), so read them the same way
const stored = () => localStorage['guardrails.v2'] ?? null
const V = () => $guardrailsV2.get()
const lv = (id, level, col) => v2lib.levelSwitch(V(), id, level, col)

beforeEach(() => {
  localStorage.clear()
  $guardrailsV2.set(v2lib.emptyGuardrailsV2())
  settings.$decisionsEnabled.set(true)
  settings.$describeSeen.set(true)
  settings.$decisionModel.set('luna')
  settings.$primaryProvider.set('openai')
  settings.$openaiApiKey.set('k')
  settings.$isValidatedOpenai.set(true)
  routing.__setDecisionRoute(null)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  document.body.innerHTML = ''
})

describe('SRS-20 AC-2 the intro and the rule types', () => {
  it('SRS-20 AC-2 FR-2.1: the intro has the eyebrow, the heading and both lines, and says findings, not issues', () => {
    render(<Guardrails />)
    const t = tabText()
    expect(t).toContain('Design harness')
    expect(container.querySelector('h3').textContent).toBe('Guardrails')
    expect(t).toContain('Rules that keep the agent aligned with what you want. They check what the agent draws and send it findings to fix.')
    expect(t).toContain('They never block the agent. It fixes each finding or says why it left it, and you can undo what it dismissed in Page check or on the AI review card.')
    expect(t).not.toMatch(/\bissues\b/i)
  })

  it('SRS-20 AC-2 FR-2.2, FR-2.3, FR-2.4: one card per rule type with badge, rule count, purpose, facts and one On switch; the Opinion card has the price', () => {
    render(<Guardrails />)
    const block = container.querySelector('section[aria-labelledby="gr-types-h"]')
    const cards = block.querySelectorAll('[data-type]')
    expect(cards).toHaveLength(2)
    const switches = [...block.querySelectorAll('[role="switch"]')]
    expect(switches.map((s) => s.getAttribute('aria-label'))).toEqual(['Lint rules on', 'Describe what the reviewer sees', 'Opinion rules on']) // SRS-24 FR-9.14
    const [lint, opinion] = cards
    expect(lint.textContent).toContain('Lint')
    expect(lint.textContent).toContain('40 rules')
    expect(lint.textContent).toContain('Measures spacing, alignment, contrast and sizes in what the agent draws.')
    expect(lint.textContent).toContain('Same answer every time · runs in the plugin · free')
    expect(lint.textContent).not.toContain('Less than 1 cent per screen')
    expect(opinion.textContent).toContain('19 rules')
    expect(opinion.textContent).toContain('A decision model looks at a picture of one screen and answers what measuring cannot.')
    expect(opinion.textContent).toContain('Can be wrong · uses your decision model from Models')
    expect(opinion.textContent).toContain('Less than 1 cent per screen')
    expect(block.textContent).toContain('On')
  })

  it('SRS-20 AC-2 FR-2.6: both types are on for a new install; a click turns a type off, saves it at once and keeps the rules\' switches', () => {
    render(<Guardrails />)
    const sw = byLabel('Opinion rules on')
    const lintSw = byLabel('Lint rules on')
    expect(checked(sw)).toBe('true')
    expect(checked(lintSw)).toBe('true')
    click(byLabel('Send Off centre Warning to agent'))
    const rulesBefore = JSON.stringify(V().rules)
    click(sw)
    expect(V().types).toEqual({ opinion: { on: false } })
    expect(JSON.stringify(V().rules)).toBe(rulesBefore)
    expect(checked(byLabel('Opinion rules on'))).toBe('false')
    expect(byLabel('Opinion rules on').parentElement.textContent).toBe('Off')
    expect(byLabel('Lint rules on').parentElement.textContent).toBe('On')
    expect(JSON.parse(stored()).types).toEqual({ opinion: { on: false } })
  })

  it('SRS-20 AC-2 FR-2.5: no status while Opinion can run, and none while Opinion is off', () => {
    render(<Guardrails />)
    expect(container.querySelector('[role="status"]').textContent).toBe('')
    act(() => { settings.$decisionsEnabled.set(false) })
    expect(container.querySelector('[role="status"]').textContent).not.toBe('')
    click(byLabel('Opinion rules on'))
    expect(container.querySelector('[role="status"]').textContent).toBe('')
  })

  it('SRS-20 AC-2 FR-2.5: with Decisions off the status reads "Not running: Decisions is off in Models." and appears without a reload', () => {
    render(<Guardrails />)
    act(() => { settings.$decisionsEnabled.set(false) })
    const status = container.querySelectorAll('[role="status"]')
    expect(status).toHaveLength(1)
    expect(status[0].textContent).toBe('Not running: Decisions is off in Models.')
    expect(status[0].closest('[data-type]').getAttribute('data-type')).toBe('opinion')
  })

  it('SRS-20 AC-2 FR-2.5: with a key that is not valid the status reads "Not running: needs a valid key. Add it in Models." with no provider name (D-18)', () => {
    render(<Guardrails />)
    act(() => { settings.$isValidatedOpenai.set(false) })
    expect(container.querySelector('[role="status"]').textContent).toBe('Not running: needs a valid key. Add it in Models.')
    act(() => { settings.$primaryProvider.set('openrouter'); settings.$openrouterApiKey.set('k'); settings.$isValidatedOpenrouter.set(false) })
    expect(container.querySelector('[role="status"]').textContent).toBe('Not running: needs a valid key. Add it in Models.')
  })

  it('SRS-20 AC-2 FR-2.5: the status link opens the Models tab', () => {
    const connected = vi.spyOn(settings.$isConnected, 'get')
    connected.mockReturnValue(true)
    act(() => { settings.$decisionsEnabled.set(false) })
    render(<SettingsPanel isOpen onClose={() => {}} />)
    const tabs = [...document.querySelectorAll('[role="dialog"] button')]
    const models = tabs.find((b) => b.textContent.trim() === 'Models')
    const guard = tabs.find((b) => b.textContent.trim() === 'Guardrails')
    click(guard)
    expect(guard.className).toMatch(/active/)
    expect(models.className).not.toMatch(/active/)
    click(document.querySelector('[role="status"] button'))
    expect(models.className).toMatch(/active/)
    expect(guard.className).not.toMatch(/active/)
    expect(document.activeElement).toBe(models)
    connected.mockRestore()
  })

  it('SRS-20 AC-2 FR-2.7, FR-10.1: none of the removed controls is rendered', () => {
    render(<Guardrails />)
    const t = tabText()
    for (const s of ['Give suggestions to the agent', 'Review after each turn', 'Include hints', 'Attach a picture to the review',
      'Show findings under the message box', 'Show hints', 'Reset to defaults', 'Beauty linter', 'Design judge', 'Use a design judge',
      'Judge in the review', 'Include unsure judgements', 'Copy report', 'When to check']) {
      expect(t).not.toContain(s)
    }
    for (const re of [/\bLog\b/, /\bActivity\b/, /\bReset\b/]) expect(t).not.toMatch(re)
    expect(container.querySelector('input[type="radio"]')).toBeNull()
    expect(container.querySelector('input[type="password"]')).toBeNull()
    expect(container.querySelector('textarea')).toBeNull()
  })

  it('SRS-20 AC-2 FR-2.2: the tab names no model or provider and has no billed line', () => {
    render(<Guardrails />)
    expect(tabText()).not.toMatch(/gpt|luna|jev|typesafe|openai|openrouter|billed/i)
    expect(tabText()).not.toMatch(/gpt|luna|jev|typesafe|billed/i)
  })

  it('SRS-20 AC-2 FR-2.2: the tab comes after Skills and is locked until Models is set up', () => {
    const connected = vi.spyOn(settings.$isConnected, 'get')
    connected.mockReturnValue(false)
    render(<SettingsPanel isOpen onClose={() => {}} />)
    const tabs = [...document.querySelectorAll('[role="dialog"] button')].map((b) => b.textContent.trim())
    expect(tabs.slice(0, 5)).toEqual(['Models', 'Agents', 'Tools', 'Skills', 'Guardrails'])
    const g = [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === 'Guardrails')
    expect(g.disabled).toBe(true)
    expect(document.getElementById('settings-lock-hint').textContent).toContain('Guardrails')
    connected.mockRestore()
  })
})

describe('SRS-20 AC-3 the rules table', () => {
  it('SRS-20 AC-3 FR-3.1: three filter buttons in the group "Filter by type" with aria-pressed; All is the default; the filter is not saved', () => {
    render(<Guardrails />)
    const group = container.querySelector('[role="group"][aria-label="Filter by type"]')
    const btns = [...group.querySelectorAll('button')]
    expect(btns.map((b) => b.textContent)).toEqual(['All · 59', 'Lint · 40', 'Opinion · 19'])
    expect(btns.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false'])
    const keys = Object.keys(localStorage).sort()
    const snapshot = JSON.stringify(V())
    click(btns[1])
    expect(filterBtn('Lint · 40').getAttribute('aria-pressed')).toBe('true')
    expect(Object.keys(localStorage).sort()).toEqual(keys)
    expect(JSON.stringify(V())).toBe(snapshot)
    act(() => root.unmount())
    root = createRoot(container)
    render(<Guardrails />)
    expect(filterBtn('All · 59').getAttribute('aria-pressed')).toBe('true')
  })

  it('SRS-20 AC-3 FR-3.1, FR-3.2: All shows 59 rules in eight topic groups with their counts; Lint shows 40; Opinion shows 19; a topic with no row is not shown', () => {
    render(<Guardrails />)
    const topics = () => [...document.querySelectorAll('th[scope="rowgroup"]')].map((t) => t.textContent)
    const count = () => document.querySelectorAll('tr[data-rule]:not([data-level])').length
    expect(count()).toBe(59)
    expect(topics()).toEqual([
      'Spacing · 8 lint · 1 opinion', 'Composition · 5 lint · 4 opinion', 'Readability · 3 lint · 3 opinion',
      'Colour · 1 lint · 2 opinion', 'Consistency · 3 lint · 1 opinion', 'Finish · 4 lint · 8 opinion', 'Reuse · 6 lint', 'Design system · 10 lint',
    ])
    click(filterBtn('Lint · 40'))
    expect(count()).toBe(40)
    expect(topics()).toHaveLength(8)
    expect(topics()[0]).toBe('Spacing · 8 lint')
    click(filterBtn('Opinion · 19'))
    expect(count()).toBe(19)
    expect(topics()[3]).toBe('Colour · 2 opinion')
  })

  it('SRS-20 AC-3 FR-3.3, FR-3.9: caption "Rules", five column headers, a row header per rule, a rowgroup header per topic', () => {
    render(<Guardrails />)
    expect(container.querySelector('table caption').textContent).toBe('Rules')
    const cols = [...container.querySelectorAll('thead th[scope="col"]')].map((t) => t.querySelector('span')?.textContent ?? t.textContent)
    expect(cols).toEqual(['Rule', 'Type', 'Show me', 'Send to agent', 'End of turn'])
    expect(container.querySelectorAll('tbody th[scope="row"]')).toHaveLength(59)
    expect(container.querySelectorAll('tbody th[scope="rowgroup"]')).toHaveLength(8)
  })

  it('SRS-20 AC-3 FR-3.3: each header control points at its description with aria-describedby; the texts are exact; End of turn states the cost', () => {
    render(<Guardrails />)
    for (const c of view.COLUMN_INFO) {
      const ctl = byLabel(`${c.name}: all rules shown`)
      expect(ctl.getAttribute('aria-describedby')).toBe(`gr-col-${c.id}-desc`)
      expect(document.getElementById(`gr-col-${c.id}-desc`).textContent).toBe(c.description)
    }
    expect(document.getElementById('gr-col-end-desc').textContent).toContain('Costs one more agent reply per message')
  })

  it('SRS-20 AC-3 FR-3.4: a rule control is role checkbox and shows on, off and mixed', () => {
    render(<Guardrails />)
    const send = byLabel('Send to agent Grouping, all levels')
    expect(send.getAttribute('role')).toBe('checkbox')
    expect(checked(byLabel('Show me Grouping, all levels'))).toBe('true')
    expect(checked(send)).toBe('mixed')
    expect(checked(byLabel('End of turn Grouping, all levels'))).toBe('false')
  })

  it('SRS-20 AC-3 FR-3.4: a click on a rule control sets every live switch of the rule in that column, on unless all were on, then off', () => {
    render(<Guardrails />)
    const send = () => byLabel('Send to agent Grouping, all levels')
    const others = () => JSON.stringify(['show', 'end'].flatMap((c) => ['warning', 'hint'].map((l) => lv('B-6', l, c))))
    const before = others()
    click(send())
    expect(checked(send())).toBe('true')
    expect(lv('B-6', 'warning', 'send')).toBe(true)
    expect(lv('B-6', 'hint', 'send')).toBe(true)
    click(send())
    expect(checked(send())).toBe('false')
    expect(lv('B-6', 'warning', 'send')).toBe(false)
    expect(lv('B-6', 'hint', 'send')).toBe(false)
    expect(others()).toBe(before)
  })

  it('SRS-20 AC-3 FR-3.4, FR-3.7: a rule with one reported level has no expand button, a level tag and three plain switches', () => {
    render(<Guardrails />)
    const one = GUARDRAIL_RULES.filter((r) => !view.isMultiLevel(r))
    expect(one).toHaveLength(28)
    for (const r of one) {
      const row = rowOf(r.id)
      expect(row.querySelector('[aria-expanded]')).toBeNull()
      expect(row.querySelector('th').textContent).toContain(view.LEVEL_NAMES[r.reports[0]])
      expect(row.querySelectorAll('[role="switch"]')).toHaveLength(3)
      expect(row.querySelector('[role="checkbox"]')).toBeNull()
    }
    const b1 = [...rowOf('B-1').querySelectorAll('[role="switch"]')].map((s) => s.getAttribute('aria-label'))
    expect(b1).toEqual(['Show me Off centre Warning', 'Send Off centre Warning to agent', 'Off centre Warning at end of turn'])
  })

  it('SRS-20 AC-3 FR-3.5: a header control shows on, off and mixed over the rules shown', () => {
    render(<Guardrails />)
    expect(checked(byLabel('Show me: all rules shown'))).toBe('mixed')
    expect(checked(byLabel('Send to agent: all rules shown'))).toBe('mixed')
    expect(checked(byLabel('End of turn: all rules shown'))).toBe('false')
    click(filterBtn('Opinion · 19'))
    expect(checked(byLabel('Send to agent: all rules shown'))).toBe('true')
    expect(byLabel('Show me: all rules shown').getAttribute('role')).toBe('checkbox')
  })

  it('SRS-20 AC-3 FR-3.5: a header click changes only the rules the filter shows and only its column', () => {
    render(<Guardrails />)
    const all = () => JSON.stringify(GUARDRAIL_RULES.map((r) => ['show', 'send', 'end'].map((c) => r.reports.map((l) => lv(r.id, l, c)))))
    const before = JSON.parse(all())
    click(filterBtn('Opinion · 19'))
    click(byLabel('Send to agent: all rules shown'))
    const after = JSON.parse(all())
    GUARDRAIL_RULES.forEach((r, i) => {
      for (let c = 0; c < 3; c++) {
        if (r.type === 'opinion' && c === 1) expect(after[i][c].every((x) => x === false)).toBe(true)
        else expect(after[i][c]).toEqual(before[i][c])
      }
    })
    click(byLabel('Send to agent: all rules shown'))
    GUARDRAIL_RULES.filter((r) => r.type === 'opinion').forEach((r) => r.reports.forEach((l) => expect(lv(r.id, l, 'send')).toBe(true)))
  })

  it('SRS-24 AC-16: with the Opinion filter the Show me header is live and a click turns every reported level on', () => {
    render(<Guardrails />)
    click(filterBtn('Opinion · 19'))
    const h = byLabel('Show me: all rules shown')
    expect(checked(h)).toBe('mixed')
    expect(h.getAttribute('aria-disabled')).toBeNull()
    click(h)
    GUARDRAIL_RULES.filter((r) => r.type === 'opinion').forEach((r) => r.reports.forEach((l) => expect(lv(r.id, l, 'show')).toBe(true)))
  })

  it('SRS-24 AC-16: Show me can be switched for every Opinion rule, and has no lock title', () => {
    render(<Guardrails />)
    expandAll()
    const opinions = GUARDRAIL_RULES.filter((r) => r.type === 'opinion')
    expect(opinions).toHaveLength(19)
    for (const r of opinions) {
      const ctls = view.isMultiLevel(r)
        ? [byLabel(`Show me ${r.name}, all levels`), ...r.reports.map((l) => byLabel(view.levelSwitchLabel('show', r.name, l)))]
        : [byLabel(view.levelSwitchLabel('show', r.name, r.reports[0]))]
      expect(ctls.every(Boolean)).toBe(true)
      expect(ctls).toHaveLength(view.isMultiLevel(r) ? 3 : 1)
      for (const el of ctls) {
        expect(el.getAttribute('aria-disabled')).toBeNull()
        expect(el.getAttribute('title')).toBeNull()
      }
      const first = ctls[ctls.length - 1]
      const was = lv(r.id, r.reports[r.reports.length - 1], 'show')
      click(first)
      expect(lv(r.id, r.reports[r.reports.length - 1], 'show')).toBe(!was)
    }
  })

  it('SRS-24 AC-16: the confirmed Warning of B-5, B-7, B-8 and B-10 is a child row with the note, and every switch of it is live', () => {
    render(<Guardrails />)
    for (const id of ['B-5', 'B-7', 'B-8', 'B-10']) {
      const r = ruleById(id)
      expand(id)
      const warn = childRows(id).find((tr) => tr.getAttribute('data-level') === 'warning')
      expect(warn.textContent).toContain('Only when an opinion confirms the hint')
      for (const c of ['show', 'send', 'end']) {
        const el = byLabel(view.levelSwitchLabel(c, r.name, 'warning'))
        expect(el.getAttribute('aria-disabled')).toBeNull()
        expect(el.getAttribute('title')).toBeNull()
      }
      const hint = childRows(id).find((tr) => tr.getAttribute('data-level') === 'hint')
      expect(hint.textContent).not.toContain('Only when an opinion')
    }
    const b5 = ruleById('B-5')
    const showWarn = byLabel(view.levelSwitchLabel('show', b5.name, 'warning'))
    expect(lv('B-5', 'warning', 'show')).toBe(true)
    click(showWarn)
    expect(lv('B-5', 'warning', 'show')).toBe(false)
    expect(V().rules['B-5'].warning.show).toBe(false)
  })

  it('SRS-20 AC-3 FR-3.7: rows start collapsed; expand shows one child row per reported level, in the order Issue, Warning, Hint', () => {
    render(<Guardrails />)
    expect(document.querySelectorAll('tr[data-level]')).toHaveLength(0)
    const levels = (id) => childRows(id).map((tr) => tr.getAttribute('data-level'))
    const btn = (id) => byLabel(`${ruleById(id).name} levels`)
    expect(btn('B-6').getAttribute('aria-expanded')).toBe('false')
    expand('B-6')
    expect(levels('B-6')).toEqual(['warning', 'hint'])
    expect(btn('B-6').getAttribute('aria-expanded')).toBe('true')
    expand('J:overlap')
    expect(levels('J:overlap')).toEqual(['issue', 'hint'])
    expand('J:structure')
    expect(levels('J:structure')).toEqual(['warning', 'hint'])
    expect(childRows('B-6').map((tr) => tr.querySelector('th').textContent)).toEqual(['Warning', 'Hint'])
    expand('B-6')
    expect(levels('B-6')).toEqual([])
    expect(btn('B-6').getAttribute('aria-expanded')).toBe('false')
  })

  it('SRS-20 AC-3 FR-4.4: no unreported level has a row or a switch, and no text reads "Not reported"', () => {
    render(<Guardrails />)
    expandAll()
    const multi = GUARDRAIL_RULES.filter(view.isMultiLevel)
    expect(multi).toHaveLength(31)
    const childCount = multi.reduce((n, r) => n + r.reports.length, 0)
    expect(document.querySelectorAll('tr[data-level]')).toHaveLength(childCount)
    for (const r of multi) {
      expect(childRows(r.id).map((tr) => tr.getAttribute('data-level'))).toEqual(r.reports)
    }
    expect(container.querySelectorAll('table [role="switch"]')).toHaveLength(28 * 3 + childCount * 3)
    expect(tabText()).not.toMatch(/Not reported/i)
  })

  it('SRS-20 AC-3 FR-3.7: a level switch has the FR-3.7 label and saves at once', () => {
    render(<Guardrails />)
    expand('B-6')
    const el = byLabel('Show me Grouping Hint')
    expect(checked(el)).toBe('true')
    click(el)
    expect(lv('B-6', 'hint', 'show')).toBe(false)
    expect(checked(byLabel('Show me Grouping Hint'))).toBe('false')
    expect(checked(byLabel('Show me Grouping, all levels'))).toBe('mixed')
  })

  it('SRS-20 AC-3 NFR-3: level switches are role switch, rule and header controls are role checkbox, disabled controls are aria-disabled and focusable, every control has a unique accessible name', () => {
    render(<Guardrails />)
    expandAll()
    expect(container.querySelectorAll('thead [role="checkbox"]')).toHaveLength(3)
    expect(container.querySelectorAll('tbody [role="checkbox"]')).toHaveLength(31 * 3)
    expect(container.querySelector('[disabled]')).toBeNull()
    const named = [...container.querySelectorAll('button, a')]
    const labels = named.map((el) => el.getAttribute('aria-label') ?? el.textContent.trim())
    expect(labels.every(Boolean)).toBe(true)
    expect(new Set(labels).size).toBe(labels.length)
    for (const el of container.querySelectorAll('[aria-disabled="true"]')) expect(el.tabIndex).not.toBe(-1)
    for (const el of container.querySelectorAll('[role="switch"]')) expect(['true', 'false']).toContain(checked(el))
  })

  it('SRS-20 AC-3 NFR-3, FR-3.9: every control is a button or a link in reading order, with no positive tabindex', () => {
    render(<Guardrails />)
    for (const el of container.querySelectorAll('[tabindex]')) expect(Number(el.getAttribute('tabindex'))).toBeLessThanOrEqual(0)
    const ctl = [...container.querySelectorAll('button, a, input, select, textarea')]
    expect(ctl.every((el) => el.tagName === 'BUTTON' || el.tagName === 'A')).toBe(true)
    const table = container.querySelector('table')
    const inTable = ctl.filter((el) => table.contains(el))
    const names = inTable.map((el) => el.getAttribute('aria-label'))
    expect(names.slice(0, 3)).toEqual(['Show me: all rules shown', 'Send to agent: all rules shown', 'End of turn: all rules shown'])
    expect(ctl.indexOf(filterBtn('All · 59'))).toBeLessThan(ctl.indexOf(inTable[0]))
    const order = [...table.querySelectorAll('button, a')].filter((el) => !el.closest('thead'))
    const b6 = order.findIndex((el) => el.getAttribute('aria-label') === 'Grouping levels')
    expect(order.slice(b6, b6 + 5).map((el) => el.getAttribute('aria-label'))).toEqual([
      'Grouping levels', 'About Grouping: opens the rule page in a new tab',
      'Show me Grouping, all levels', 'Send to agent Grouping, all levels', 'End of turn Grouping, all levels',
    ])
  })

  it('SRS-20 AC-3 FR-3.10: there is no Save button and every change is in guardrails.v2 at once', () => {
    render(<Guardrails />)
    expect([...container.querySelectorAll('button')].some((b) => /save/i.test(b.textContent))).toBe(false)
    expect(JSON.parse(stored()).rules).toEqual({})
    click(byLabel('Send Off centre Warning to agent'))
    expect(JSON.parse(stored()).rules['B-1'].warning.send).toBe(false)
  })
})

describe('SRS-24 AC-30 describing what is seen', () => {
  it('SRS-24 AC-30 FR-9.14: the Opinion card has the switch, on by default; a click stores it and leaves the rules alone', () => {
    render(<Guardrails />)
    const el = () => byLabel('Describe what the reviewer sees')
    expect(el().closest('[data-type]').getAttribute('data-type')).toBe('opinion')
    expect(checked(el())).toBe('true')
    const before = JSON.stringify(V())
    click(el())
    expect(checked(el())).toBe('false')
    expect(localStorage['guardrails.describe']).toBe('false')
    expect(JSON.stringify(V())).toBe(before)
    expect(document.getElementById(el().getAttribute('aria-describedby')).textContent)
      .toBe('Adds what is seen and what seems to be missing. Off makes the first request of a run about two thirds smaller.')
    click(byLabel('Opinion rules on'))
    expect(el()).not.toBeNull() // also while the type is off
    click(el())
    expect(checked(el())).toBe('true')
  })
})

describe('SRS-20 AC-13 the info link', () => {
  it('SRS-20 AC-13 FR-12.1: each of the 59 rules has an info link with target, rel, accessible name and the summary as title', () => {
    render(<Guardrails />)
    for (const r of GUARDRAIL_RULES) {
      const a = rowOf(r.id).querySelector('a')
      expect(a.getAttribute('target')).toBe('_blank')
      expect(a.getAttribute('rel')).toBe('noopener noreferrer')
      expect(a.getAttribute('aria-label')).toBe(`About ${r.name}: opens the rule page in a new tab`)
      expect(a.getAttribute('title')).toBe(r.summary)
      expect(a.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
      const focusables = [...rowOf(r.id).querySelectorAll('button, a')]
      const idx = focusables.indexOf(a)
      expect(idx).toBe(view.isMultiLevel(r) ? 1 : 0)
    }
  })

  it('SRS-20 AC-13 FR-12.1, FR-13.7: the link opens ruleLinkUrl(id): the rule\'s topic on the index until its page is published', () => {
    render(<Guardrails />)
    for (const r of GUARDRAIL_RULES) {
      const a = rowOf(r.id).querySelector('a')
      expect(a.getAttribute('href')).toBe(rules.ruleLinkUrl(r.id))
      if (!rules.PUBLISHED_RULE_SLUGS.includes(r.slug)) expect(a.getAttribute('href')).toBe(`${rules.GUARDRAILS_INDEX_URL}#${r.topic}`)
    }
  })
})
