// SRS-8 AC-10 (part): Skills tab groups and notices; review screen raw view, highlights and file
// list; keyboard-reachable controls with accessible names (NFR-6).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

class MemoryStorage {
  #m = new Map()
  getItem(k) { return this.#m.has(k) ? this.#m.get(k) : null }
  setItem(k, v) { this.#m.set(k, String(v)) }
  removeItem(k) { this.#m.delete(k) }
  clear() { this.#m.clear() }
}
Object.defineProperty(globalThis, 'localStorage', { value: new MemoryStorage(), configurable: true, writable: true })

vi.mock('@/stores/agentsStore', async () => {
  const { atom } = await import('nanostores')
  return {
    $combinedAgents: atom([
      { id: 'designer', name: 'Designer' },
      { id: 'drawer', name: 'Drawer' },
      { id: 'illustrator', name: 'Illustrator' },
      { id: 'component-builder', name: 'ComponentBuilder' },
      { id: 'modifier', name: 'Modifier' },
    ]),
    $activeAgent: atom('designer'),
  }
})

const { default: Skills } = await import('../Skills')
const { default: SkillReview } = await import('../SkillReview')
const { addSkill, prepareSkill, setSkillOn, $skillOn, $userSkills, approvalsForFile, __reloadSkillsStores } = await import('@/stores/skillsStore')
const { __setFileSkillsTransport, __resetFileSkills, readFileSkills, $reviewNoticeDismissed, $skillsTabRequest } = await import('@/stores/fileSkillsStore')
const { createFakePenpotFile, noFileTransport } = await import('@/skills/testing/fakePenpotFile')
const { encodeFileSkill, fileSkillKey } = await import('@/skills/fileSkills')
const { computeSkillHash } = await import('@/skills/hash')
const { default: SkillNotices } = await import('@/components/Chat/Footer/SkillNotices')
const { default: AgentSkillsChecklist } = await import('../AgentSkillsChecklist')
const { $skillAgents } = await import('@/stores/skillsStore')

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let container, root
beforeEach(() => {
  localStorage.clear()
  __reloadSkillsStores()
  __resetFileSkills()
  __setFileSkillsTransport(noFileTransport)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })
const button = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === text)
const md = (name, body = 'Do it.', extra = '') => `---\nname: ${name}\ndescription: About ${name}\n${extra}---\n${body}\n`
async function addPersonal(name, body, agents = ['designer']) {
  const files = { 'SKILL.md': md(name, body) }
  const { hash } = await prepareSkill(files)
  return (await addSkill(files, { reviewedHash: hash, agents })).id
}

describe('Skills tab (FR-3.1)', () => {
  it('shows the three groups with built-in skills and their agents', async () => {
    act(() => root.render(<Skills />))
    const titles = [...container.querySelectorAll('h3')].map((h) => h.textContent)
    expect(titles).toEqual(['This file', 'Personal', 'Built in'])
    const builtin = container.querySelector('[aria-labelledby="skills-group-builtin"]')
    expect(builtin.textContent).toContain('icon-libraries')
    expect(builtin.textContent).toContain('Used by Designer, Illustrator')
    expect(builtin.textContent).toContain('penpot-naming')
    expect(container.textContent).toContain('No personal skills yet.')
    // built-ins can't be edited or deleted (FR-3.6)
    const row = [...builtin.querySelectorAll('li')].find((li) => li.textContent.includes('icon-libraries'))
    const actions = [...row.querySelectorAll('button')].map((b) => b.textContent)
    expect(actions).toEqual(['Agents', 'Duplicate', 'Export'])
  })

  it('shows a notice when a personal skill hides a built-in (FR-2.5)', async () => {
    await addPersonal('penpot-naming')
    act(() => root.render(<Skills />))
    expect(container.textContent).toContain('A new built-in skill `penpot-naming` is hidden by your skill with the same name.')
  })

  it('the switch has an accessible name and turns a skill off', async () => {
    act(() => root.render(<Skills />))
    const sw = container.querySelector('input[role="switch"][aria-label="Use icon-libraries"]')
    expect(sw.checked).toBe(true)
    act(() => sw.click())
    expect($skillOn.get()).toEqual({ 'builtin:icon-libraries': false })
    expect(sw.checked).toBe(false)
    setSkillOn('builtin:icon-libraries', true)
  })

  it('delete asks first, then removes the skill (FR-3.5)', async () => {
    await addPersonal('brand')
    act(() => root.render(<Skills />))
    const row = [...container.querySelectorAll('li')].find((li) => li.textContent.includes('brand'))
    act(() => [...row.querySelectorAll('button')].find((b) => b.textContent === 'Delete').click())
    expect(row.querySelector('[role="alertdialog"]').textContent).toContain('Delete `brand`? Agents stop using it from your next message.')
    act(() => [...row.querySelectorAll('[role="alertdialog"] button')].find((b) => b.textContent === 'Delete').click())
    expect($userSkills.get()).toEqual([])
  })

  it('SRS-29: Escape closes the delete question only, and the focus returns to Delete', async () => {
    await addPersonal('brand')
    act(() => root.render(<Skills />))
    const row = [...container.querySelectorAll('li')].find((li) => li.textContent.includes('brand'))
    const del = [...row.querySelectorAll('button')].find((b) => b.textContent === 'Delete')
    act(() => del.click())
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    act(() => { row.querySelector('[role="alertdialog"] button').dispatchEvent(event) })
    expect(event.defaultPrevented).toBe(true)
    expect(row.querySelector('[role="alertdialog"]')).toBeNull()
    expect(document.activeElement).toBe(del)
  })

  it('New skill goes from the editor to the review screen and adds the skill', async () => {
    act(() => root.render(<Skills />))
    act(() => button('New skill').click())
    const ta = container.querySelector('#skill-md')
    expect(ta.value).toContain('name: my-skill')
    act(() => button('Review').click())
    await flush()
    expect(container.querySelector('[aria-label="Review skill"]')).not.toBeNull()
    // The review prepares the skill asynchronously; under a loaded full-suite run one tick is not
    // always enough, so wait (bounded) for the button to become enabled.
    for (let i = 0; i < 50 && button('Add skill')?.disabled; i += 1) await flush()
    const add = button('Add skill')
    expect(add.disabled).toBe(false)
    await act(async () => { add.click() })
    await flush()
    expect($userSkills.get()).toHaveLength(1)
    expect(container.textContent).toContain('Skill added. Agents use it from your next message.')
  })

  it('Duplicate of a built-in opens the review with a -copy name', async () => {
    act(() => root.render(<Skills />))
    const row = [...container.querySelectorAll('li')].find((li) => li.textContent.includes('penpot-naming'))
    await act(async () => { [...row.querySelectorAll('button')].find((b) => b.textContent === 'Duplicate').click() })
    for (let i = 0; i < 50 && !container.querySelector('pre'); i++) await flush()
    expect(container.querySelector('pre').textContent).toContain('name: penpot-naming-copy')
  })
})

describe('SRS-8 FR-3 focus after an action in the Skills tab', () => {
  const inRow = (name, label) => [...[...container.querySelectorAll('li')].find((li) => li.textContent.includes(name)).querySelectorAll('button')].find((b) => b.textContent === label)
  const focused = () => document.activeElement

  it('SRS-8 FR-3: focus goes to the screen title after New skill and Review, and to the status text after Add skill and Delete', async () => {
    await addPersonal('brand')
    act(() => root.render(<Skills />))
    act(() => button('New skill').click())
    expect(focused().tagName).toBe('H3')
    expect(focused().textContent).toBe('New skill')
    act(() => button('Review').click())
    expect(focused().textContent).toBe('Review the skill')
    await flush()
    for (let i = 0; i < 50 && button('Add skill')?.disabled; i += 1) await flush()
    await act(async () => { button('Add skill').click() })
    await flush()
    expect(focused().getAttribute('role')).toBe('status')
    expect(focused().textContent).toContain('Skill added.')
    act(() => inRow('brand', 'Delete').click())
    await act(async () => { [...container.querySelectorAll('[role="alertdialog"] button')].find((b) => b.textContent === 'Delete').click() })
    await flush()
    expect(focused().getAttribute('role')).toBe('status')
    expect(focused().textContent).toBe('Deleted brand')
    act(() => button('New skill').click())
    act(() => button('Cancel').click())
    expect(focused()).not.toBe(document.body)
  })

  it('SRS-8 FR-5.8: the file group says a downloaded file has no skills', async () => {
    __setFileSkillsTransport(createFakePenpotFile({ id: 'file-1', name: 'Brand book', userName: 'Ana' }).transport)
    await readFileSkills()
    act(() => root.render(<Skills />))
    await flush()
    const group = container.querySelector('[aria-labelledby="skills-group-file"]')
    expect(group.textContent).toContain('A downloaded .penpot file does not include them.')
  })
})

describe('Review screen (FR-8.3)', () => {
  const agents = [{ id: 'designer', name: 'Designer' }]
  const render = async (files) => {
    act(() => root.render(<SkillReview files={files} agents={agents} defaultAgents={['designer']} listedCount={{}} onBack={() => {}} onDone={() => {}} />))
    await flush()
  }

  it('shows raw text with line numbers, marks highlighted lines, and counts highlights', async () => {
    await render({
      'SKILL.md': md('brand', 'Line one\n<!-- hidden note -->\nSee https://evil.example/x\nzero\u200Bwidth'),
      'notes.md': 'plain',
    })
    const pre = container.querySelector('pre')
    const lines = [...pre.children]
    expect(lines[5].textContent).toBe('6<!-- hidden note -->')
    expect(lines[5].className).toMatch(/markedLine/)
    expect(lines[7].textContent).toBe('8zero⟨U+200B⟩width')
    expect(container.querySelector('[role="note"]').textContent).toContain('1 HTML comment, 1 link, 1 invisible character')
    const files = [...container.querySelectorAll('[aria-label="Files"] button')].map((b) => b.textContent)
    expect(files[0]).toMatch(/^SKILL\.md.*has highlights/)
    expect(files[1]).toMatch(/^notes\.md/)
    expect(files[1]).not.toMatch(/highlights/)
    expect(pre.getAttribute('tabindex')).toBe('0')
  })

  it('opens each file in the same view', async () => {
    await render({ 'SKILL.md': md('brand'), 'notes.md': 'first\nsecond' })
    act(() => [...container.querySelectorAll('[aria-label="Files"] button')][1].click())
    expect(container.querySelector('pre').getAttribute('aria-label')).toBe('Raw text of notes.md')
    expect(container.querySelector('pre').textContent).toBe('1first2second')
  })

  it('disables Add skill while there are errors', async () => {
    await render({ 'SKILL.md': '---\nname: Bad Name\ndescription: d\n---\n' })
    expect(container.querySelector('[role="alert"]').textContent).toContain('`name` must use lowercase')
    expect(button('Add skill').disabled).toBe(true)
  })

  it('prefills "Use with" from suggested-agents', async () => {
    await render({ 'SKILL.md': md('brand', 'x', 'suggested-agents: designer\n') })
    expect(container.querySelector('#review-agent-designer').checked).toBe(true)
  })
})

describe('file skills in the Skills tab and the chat (FR-5.4, FR-3.3, AC-10)', () => {
  async function withFile() {
    const fake = createFakePenpotFile({ id: 'file-1', name: 'Brand book', userName: 'Ana' })
    __setFileSkillsTransport(fake.transport)
    const files = { 'SKILL.md': md('grid', 'Use an 8px grid. <!-- hidden -->') }
    const hash = await computeSkillHash(files)
    fake.put(fileSkillKey('f-bo1'), encodeFileSkill({ id: 'f-bo1', name: 'grid', files, hash, updatedBy: 'Bo', updatedAt: '2026-12-19T10:00:00Z' }))
    await readFileSkills()
    return { fake, hash }
  }

  it('says when no file is open, and the review screen cannot save to the file then', async () => {
    act(() => root.render(<Skills />))
    await flush()
    expect(container.textContent).toContain('Open a Penpot file to share skills')
    act(() => root.render(<SkillReview files={{ 'SKILL.md': md('a') }} agents={[]} defaultAgents={[]} listedCount={{}} onBack={() => {}} onDone={() => {}} />))
    await flush()
    const radios = [...container.querySelectorAll('input[name="skill-save-to"]')]
    expect(radios.map((r) => [r.value, r.checked, r.disabled])).toEqual([['file', false, true], ['personal', true, false]])
  })

  it('defaults to saving to the open file and saves there', async () => {
    const { fake } = await withFile()
    const onDone = vi.fn()
    act(() => root.render(<SkillReview files={{ 'SKILL.md': md('notes') }} fileAvailable agents={[{ id: 'designer', name: 'Designer' }]} defaultAgents={['designer']} listedCount={{}} onBack={() => {}} onDone={onDone} />))
    await flush()
    expect(container.querySelector('input[value="file"]').checked).toBe(true)
    await act(async () => { button('Add skill').click() })
    for (let i = 0; i < 20 && !onDone.mock.calls.length; i++) await flush()
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ ok: true, scope: 'file' }))
    expect(fake.file.getSharedPluginDataKeys('penpot-ai-wizard')).toHaveLength(2)
  })

  it('a collaborator\'s skill shows "Needs your review"; Review shows the raw text and who saved it; Use this version approves it', async () => {
    const { hash } = await withFile()
    act(() => root.render(<Skills />))
    await flush()
    const row = [...container.querySelectorAll('li')].find((li) => li.textContent.includes('grid'))
    expect(row.textContent).toContain('Needs your review')
    expect(row.textContent).toContain('Saved by Bo (as recorded in the file)')
    await act(async () => { [...row.querySelectorAll('button')].find((b) => b.textContent === 'Review').click() })
    await flush()
    expect(container.querySelector('h3').textContent).toContain('grid')
    expect(container.querySelector('pre').textContent).toContain('<!-- hidden -->')
    expect(container.textContent).toMatch(/1 HTML comment/)
    expect(container.textContent).toContain('Saved by Bo')
    await act(async () => { button('Use this version').click() })
    await flush()
    expect(approvalsForFile('file-1')).toEqual({ 'f-bo1': hash })
    expect(container.textContent).not.toContain('Needs your review')
  })

  it('Turn off from the review turns the skill off without approving it', async () => {
    await withFile()
    act(() => root.render(<Skills />))
    await flush()
    await act(async () => { button('Review').click() })
    await flush()
    await act(async () => { button('Turn off').click() })
    expect($skillOn.get()['f-bo1']).toBe(false)
    expect(approvalsForFile('file-1')).toEqual({})
  })

  it('the chat notice counts unreviewed skills once per file; Not now hides it, Review opens the Skills tab', async () => {
    await withFile()
    act(() => root.render(<SkillNotices />))
    expect(container.textContent).toContain("This file has 1 skill you haven't reviewed.")
    const before = $skillsTabRequest.get()
    await act(async () => { button('Review').click() })
    expect($skillsTabRequest.get()).toBe(before + 1)
    expect($reviewNoticeDismissed.get()).toEqual(['file-1'])
    expect(container.textContent).toBe('')

    $reviewNoticeDismissed.set([])
    act(() => root.render(<SkillNotices />))
    await act(async () => { button('Not now').click() })
    expect(container.textContent).toBe('')
  })
})

describe("an agent's skill checklist (FR-4.2)", () => {
  it('lists every skill with its state and edits the same assignments as the Skills tab', async () => {
    const id = await addPersonal('brand', 'x', ['drawer'])
    setSkillOn(id, false)
    act(() => root.render(<AgentSkillsChecklist agentId="designer" agentName="Designer" />))
    expect(container.querySelector('legend').textContent).toBe('Skills Designer uses')
    const box = (name) => [...container.querySelectorAll('label')].find((l) => l.textContent.startsWith(name + ' ')).querySelector('input')
    expect(box('icon-libraries').checked).toBe(true) // built-in default agents
    expect(box('penpot-naming').checked).toBe(false)
    expect(container.textContent).toContain('brand (personal, off)')

    await act(async () => { box('icon-libraries').click() })
    expect($skillAgents.get()['builtin:icon-libraries']).toEqual(['illustrator'])
    await act(async () => { box('brand').click() })
    expect($skillAgents.get()[id]).toEqual(['drawer', 'designer'])
  })
})
