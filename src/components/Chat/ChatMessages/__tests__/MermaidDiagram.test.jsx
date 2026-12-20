// SRS-18: Mermaid diagrams in chat bubbles.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

const initialize = vi.fn()
const render = vi.fn()
vi.mock('mermaid', () => ({ default: { initialize, render } }))

import SafeMarkdown from '../SafeMarkdown'
import { $penpotTheme } from '@/stores/penpotStore'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let roots = []
function mount(el) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  act(() => root.render(el))
  roots.push([root, container])
  return { container, root }
}
async function flush() {
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
}
const FLOW = '```mermaid\nflowchart TD\nA-->B\n```'
let warn

beforeEach(() => {
  initialize.mockReset()
  render.mockReset()
  render.mockImplementation(async (id) => ({
    svg: `<svg id="${id}"><g><text>ok</text></g></svg>`,
    bindFunctions: vi.fn(),
  }))
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  for (const [root, c] of roots) { act(() => root.unmount()); c.remove() }
  roots = []
  document.body.innerHTML = ''
  $penpotTheme.set('light')
  warn.mockRestore()
})

describe('SRS-18 MermaidDiagram', () => {
  it('SRS-18 AC-18.1: a final mermaid block renders the SVG in role=img with aria-label "Diagram: flowchart" and a Show source details', async () => {
    const { container } = mount(<SafeMarkdown>{FLOW}</SafeMarkdown>)
    await flush()
    const img = container.querySelector('[role="img"]')
    expect(img.getAttribute('aria-label')).toBe('Diagram: flowchart')
    expect(img.querySelector('svg text').textContent).toBe('ok')
    const details = container.querySelector('details')
    expect(details.querySelector('summary').textContent).toBe('Show source')
    expect(details.querySelector('pre code').textContent).toBe('flowchart TD\nA-->B\n')
    expect(render).toHaveBeenCalledWith(expect.stringMatching(/^mermaid-\d+$/), 'flowchart TD\nA-->B')
  })

  it('SRS-18 AC-18.2: js, no-language and inline code render the default markup and never call mermaid', async () => {
    const md = '```js\nconst a = 1\n```\n\n```\nplain\n```\n\nuse `mermaid` inline'
    const { container } = mount(<SafeMarkdown>{md}</SafeMarkdown>)
    const { container: streamed } = mount(<SafeMarkdown streaming>{md}</SafeMarkdown>)
    await flush()
    expect(container.innerHTML).toBe(streamed.innerHTML)
    expect(container.innerHTML).toBe(
      '<pre><code class="language-js">const a = 1\n</code></pre>\n<pre><code>plain\n</code></pre>\n<p>use <code>mermaid</code> inline</p>',
    )
    expect(render).not.toHaveBeenCalled()
  })

  it('SRS-18 AC-18.3: while streaming a closed mermaid block stays a code block; switching to final renders it', async () => {
    const { container, root } = mount(<SafeMarkdown streaming>{FLOW}</SafeMarkdown>)
    await flush()
    expect(container.querySelector('pre code.language-mermaid')).not.toBeNull()
    expect(container.querySelector('[role="img"]')).toBeNull()
    expect(render).not.toHaveBeenCalled()
    act(() => root.render(<SafeMarkdown>{FLOW}</SafeMarkdown>))
    await flush()
    expect(container.querySelector('[role="img"] svg')).not.toBeNull()
  })

  it('SRS-18 AC-18.4: hostile SVG from render is inserted without script, on* attributes or javascript: URLs, and bindFunctions is not called', async () => {
    const bindFunctions = vi.fn()
    render.mockResolvedValue({
      svg: '<svg id="mermaid-x" onload="x()"><script>alert(1)</script><g onclick="x()"><a href="javascript:alert(1)"><text>A</text></a></g></svg>',
      bindFunctions,
    })
    const { container } = mount(<SafeMarkdown>{FLOW}</SafeMarkdown>)
    await flush()
    const html = container.querySelector('[role="img"]').innerHTML
    expect(html).toContain('<text>A</text>')
    expect(html).not.toMatch(/<script|onload|onclick|javascript:/i)
    expect(bindFunctions).not.toHaveBeenCalled()
  })

  it('SRS-18 AC-18.4: click and script payloads in the source never produce script in the DOM', async () => {
    const source = 'flowchart TD\nA["<script>alert(1)</script><img src=x onerror=alert(1)>"]\nclick A "javascript:alert(1)"'
    render.mockImplementation(async (id, src) => ({
      svg: `<svg id="${id}"><a href="javascript:alert(1)"><text>${src}</text></a></svg>`,
    }))
    const scriptsBefore = document.querySelectorAll('script').length
    const { container } = mount(<SafeMarkdown>{'```mermaid\n' + source + '\n```'}</SafeMarkdown>)
    await flush()
    const diagram = container.querySelector('[role="img"]')
    expect(diagram.querySelector('script, img, a[href]')).toBeNull()
    const attrs = [diagram, ...diagram.querySelectorAll('*')].flatMap((el) => [...el.attributes])
    expect(attrs.filter((a) => /^on/i.test(a.name) || /javascript:/i.test(a.value))).toEqual([])
    expect(container.querySelector('details code').textContent).toContain('<script>alert(1)</script>')
    expect(document.querySelectorAll('script').length).toBe(scriptsBefore)
  })

  it('SRS-18 AC-18.5: a failed render shows the code block and the error line, warns, and leaves no temp nodes', async () => {
    render.mockImplementation(async (id) => {
      document.body.insertAdjacentHTML('beforeend', `<div id="d${id}"><svg id="${id}"></svg></div><iframe id="i${id}"></iframe>`)
      throw new Error('Parse error')
    })
    const { container } = mount(<SafeMarkdown>{'before\n\n' + FLOW + '\n\nafter'}</SafeMarkdown>)
    await flush()
    expect(container.querySelector('pre code').textContent).toBe('flowchart TD\nA-->B\n')
    expect(container.querySelector('[role="note"]').textContent).toBe(
      "Couldn't draw this diagram because its Mermaid code has an error. The code is shown above. Ask the agent to fix it.",
    )
    expect(container.querySelector('[role="img"]')).toBeNull()
    expect(container.textContent).toContain('before')
    expect(container.textContent).toContain('after')
    expect(warn).toHaveBeenCalled()
    expect(document.querySelector('body > div[id^="dmermaid"], body > iframe, body > svg')).toBeNull()
    expect(document.querySelector('iframe')).toBeNull()
  })

  it('SRS-18 AC-18.5: unmount mid-render ignores the late result and removes temp nodes', async () => {
    let finish
    render.mockImplementation((id) => {
      document.body.insertAdjacentHTML('beforeend', `<div id="d${id}"></div>`)
      return new Promise((resolve) => { finish = () => resolve({ svg: `<svg id="${id}"></svg>` }) })
    })
    const { container, root } = mount(<SafeMarkdown>{FLOW}</SafeMarkdown>)
    await flush()
    expect(document.querySelector('[id^="dmermaid"]')).not.toBeNull()
    act(() => root.unmount())
    roots = roots.filter(([r]) => r !== root)
    expect(document.querySelector('[id^="dmermaid"]')).toBeNull()
    await act(async () => { finish(); await new Promise((r) => setTimeout(r, 0)) })
    expect(container.innerHTML).toBe('')
    expect(warn).not.toHaveBeenCalled()
  })

  it('SRS-18 AC-18.5: a successful render leaves no temp nodes in body but keeps the shown SVG', async () => {
    render.mockImplementation(async (id) => {
      document.body.insertAdjacentHTML('beforeend', `<div id="d${id}"></div>`)
      return { svg: `<svg id="${id}"><text>ok</text></svg>` }
    })
    const { container } = mount(<SafeMarkdown>{FLOW}</SafeMarkdown>)
    await flush()
    expect(document.querySelector('[id^="dmermaid"]')).toBeNull()
    expect(container.querySelector('[data-mermaid-diagram] svg')).not.toBeNull()
  })

  it('SRS-18 AC-18.7: two diagrams in one message get different ids, and a theme change re-renders with a new id', async () => {
    mount(<SafeMarkdown>{FLOW + '\n\n```mermaid\nsequenceDiagram\nA->>B: hi\n```'}</SafeMarkdown>)
    await flush()
    const ids = render.mock.calls.map((c) => c[0])
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
    await act(async () => { $penpotTheme.set('dark') })
    await flush()
    const all = render.mock.calls.map((c) => c[0])
    expect(all).toHaveLength(4)
    expect(new Set(all).size).toBe(4)
    expect(initialize.mock.calls.at(-1)[0].theme).toBe('dark')
  })

  it('SRS-18 AC-18.7: the same source and theme do not render again on a parent re-render', async () => {
    const { root } = mount(<SafeMarkdown>{FLOW}</SafeMarkdown>)
    await flush()
    expect(render).toHaveBeenCalledTimes(1)
    act(() => root.render(<SafeMarkdown>{FLOW}</SafeMarkdown>))
    await flush()
    expect(render).toHaveBeenCalledTimes(1)
  })
})
