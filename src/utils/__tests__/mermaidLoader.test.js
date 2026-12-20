// SRS-18: loader, sanitiser and block detection for Mermaid diagrams.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const initialize = vi.fn()
const render = vi.fn()
const bindFunctions = vi.fn()
vi.mock('mermaid', () => ({ default: { initialize, render } }))

let loader
beforeEach(async () => {
  initialize.mockReset()
  render.mockReset()
  bindFunctions.mockReset()
  render.mockImplementation(async (id) => ({ svg: `<svg id="${id}"><g><text>ok</text></g></svg>`, bindFunctions }))
  vi.resetModules()
  loader = await import('../mermaidLoader')
})
afterEach(() => {
  document.body.innerHTML = ''
})

const pre = (className, text) => ({
  type: 'element',
  tagName: 'pre',
  children: [{ type: 'element', tagName: 'code', properties: { className }, children: [{ type: 'text', value: text }] }],
})

describe('SRS-18 mermaidLoader', () => {
  it('SRS-18 AC-18.4: initialize runs once per theme with startOnLoad false and securityLevel strict', async () => {
    for (let i = 0; i < 3; i++) await loader.renderMermaidSvg({ id: `mermaid-${i}`, source: 'flowchart TD\nA-->B', theme: 'light' })
    expect(initialize).toHaveBeenCalledTimes(1)
    await loader.renderMermaidSvg({ id: 'mermaid-9', source: 'flowchart TD\nA-->B', theme: 'dark' })
    expect(initialize).toHaveBeenCalledTimes(2)
    expect(initialize.mock.calls.map((c) => c[0].theme)).toEqual(['default', 'dark'])
    for (const [cfg] of initialize.mock.calls) {
      expect(cfg).toMatchObject({ startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true })
    }
  })

  it('SRS-18 AC-18.4: loadMermaid returns the same promise on every call', () => {
    expect(loader.loadMermaid()).toBe(loader.loadMermaid())
  })

  it('SRS-18 AC-18.4: the second sanitise pass removes script, on* attributes and javascript: URLs', async () => {
    const hostile =
      '<svg id="mermaid-1" onload="x()"><style>#mermaid-1 .n{fill:red}</style><script>alert(1)</script><g onclick="x()"><a href="javascript:alert(1)"><text>A</text></a></g><foreignObject><div><img src=x onerror="x()"><script>y()</script></div></foreignObject></svg>'
    render.mockResolvedValue({ svg: hostile, bindFunctions })
    const out = await loader.renderMermaidSvg({ id: 'mermaid-1', source: 'x', theme: 'light' })
    const doc = new DOMParser().parseFromString(out, 'text/html')
    expect(doc.querySelector('script')).toBeNull()
    expect(doc.querySelector('foreignObject, foreignobject')).toBeNull()
    expect(doc.querySelector('a[href]')).toBeNull()
    expect(doc.querySelector('img')).toBeNull()
    expect(/\son\w+=/i.test(out)).toBe(false)
    expect(out).not.toMatch(/javascript:/i)
    expect(out).not.toContain('<style')
    expect(out).toContain('<text>A</text>')
    expect(bindFunctions).not.toHaveBeenCalled()
  })

  it('SRS-18 AC-18.4: remote resources are removed from the SVG', async () => {
    const svg =
      '<svg id="mermaid-1"><defs><marker id="arrow"><path d="M0,0"/></marker></defs><image href="https://evil.example/x.png"/><style>@import url(https://evil.example/a.css); .n{background:url("https://evil.example/?d=1")}</style><path marker-end="url(#arrow)" d="M0,0L1,1"/></svg>'
    render.mockResolvedValue({ svg, bindFunctions })
    const out = await loader.renderMermaidSvg({ id: 'mermaid-1', source: 'x', theme: 'light' })
    expect(out).not.toContain('evil.example')
    expect(out).toContain('url(#arrow)')
  })

  it.each([
    ['escaped @import in style', '<style>@\\69mport "https://e/a.css"; g{fill:red}</style>'],
    ['escaped url in style', '<style>g{background:\\75rl(https://e/1)}</style>'],
    ['image-set in style', '<style>svg{background-image:image-set("https://e/2" 1x)}</style>'],
    ['escaped url in style attribute', '<g style="background:\\75rl(https://e/3)"></g>'],
    ['upper-case URL in attribute', '<g fill="URL(https://e/4)"></g>'],
    ['image-set in attribute', '<g style="background-image:image-set(\'https://e/5\' 1x)"></g>'],
    ['@import in attribute', '<g style="@import \'https://e/6\'"></g>'],
    ['spaced quoted url in attribute', '<g filter="url(  \'https://e/7\' )"></g>'],
    ['-webkit-image-set in attribute', '<g style="background:-webkit-image-set(\'https://e/8\' 1x)"></g>'],
    ['cross-fade in attribute', '<g style="background:cross-fade(\'https://e/9\', red)"></g>'],
    ['src() in attribute', '<g style="fill:src(\'https://e/10\')"></g>'],
  ])('SRS-18 AC-18.4: remote CSS bypass is removed: %s', async (_name, frag) => {
    const svg = `<svg id="mermaid-1" viewBox="0 0 10 10"><defs><marker id="arrow"></marker></defs>${frag}<path marker-end="url(#arrow)" d="M0,0"/></svg>`
    render.mockResolvedValue({ svg, bindFunctions })
    const out = await loader.renderMermaidSvg({ id: 'mermaid-1', source: 'x', theme: 'light' })
    expect(out).not.toContain('e/')
    expect(out).toContain('url(#arrow)')
  })

  it('SRS-18 AC-18.9: a label with a non-breaking space still gets the natural size after sanitising', async () => {
    render.mockResolvedValue({
      svg: '<svg id="mermaid-1" width="100%" viewBox="0 0 1500 400" style="max-width: 1500px;"><text>a\u00a0b</text></svg>',
      bindFunctions,
    })
    const out = await loader.renderMermaidSvg({ id: 'mermaid-1', source: 'x', theme: 'light' })
    expect(out).toContain('width="1500"')
    expect(out).not.toContain('max-width')
  })

  it('SRS-18 AC-18.9: fitToNaturalSize sets width and height from the viewBox and drops max-width', () => {
    const out = loader.fitToNaturalSize('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1500 400" width="100%" style="max-width: 1500px;--x:1"><g/></svg>')
    const root = new DOMParser().parseFromString(out, 'image/svg+xml').documentElement
    expect(root.getAttribute('width')).toBe('1500')
    expect(root.getAttribute('height')).toBe('400')
    expect(root.getAttribute('style') || '').not.toMatch(/max-width/)
    expect(root.getAttribute('style')).toContain('--x:1')
    const noBox = '<svg xmlns="http://www.w3.org/2000/svg" width="100%"><g/></svg>'
    expect(loader.fitToNaturalSize(noBox)).toBe(noBox)
  })

  it('SRS-18 AC-18.2: mermaidSourceOf is null for js, no-language and non-pre shapes', () => {
    expect(loader.mermaidSourceOf(pre(['language-js'], 'a\n'))).toBeNull()
    expect(loader.mermaidSourceOf(pre(undefined, 'a\n'))).toBeNull()
    expect(loader.mermaidSourceOf({ type: 'element', tagName: 'pre', children: [{ type: 'text', value: 'x' }] })).toBeNull()
    expect(loader.mermaidSourceOf(null)).toBeNull()
    const two = pre(['language-mermaid'], 'a\n')
    two.children.push({ type: 'element', tagName: 'span', children: [] })
    expect(loader.mermaidSourceOf(two)).toBeNull()
  })

  it('SRS-18 AC-18.1: mermaidSourceOf strips only the trailing newline; language match is case-insensitive', () => {
    expect(loader.mermaidSourceOf(pre(['language-mermaid'], 'a\n\nb\n\n'))).toBe('a\n\nb\n')
    expect(loader.mermaidSourceOf(pre(['language-Mermaid'], 'graph LR\n'))).toBe('graph LR')
  })

  it.each([
    ['flowchart TD\nA-->B', 'flowchart'],
    ['sequenceDiagram\nA->>B: hi', 'sequenceDiagram'],
    ['%%{init: {}}%%\ngraph LR', 'graph'],
    ['---\ntitle: x\n---\n\nstateDiagram-v2\n', 'stateDiagram-v2'],
    ['', null],
  ])('SRS-18 AC-18.1: diagramType of %j is %j', (src, expected) => {
    expect(loader.diagramType(src)).toBe(expected)
  })

  it('SRS-18 AC-18.5: removeMermaidTempNodes removes #id, #d<id>, #i<id> from body but not an SVG inside [data-mermaid-diagram]', () => {
    document.body.innerHTML =
      '<svg id="mermaid-5"></svg><div id="dmermaid-5"></div><iframe id="imermaid-5"></iframe>' +
      '<div data-mermaid-diagram><svg id="mermaid-5"></svg></div><div id="dmermaid-6"></div>'
    loader.removeMermaidTempNodes('mermaid-5')
    expect(document.querySelector('body > svg#mermaid-5')).toBeNull()
    expect(document.getElementById('dmermaid-5')).toBeNull()
    expect(document.getElementById('imermaid-5')).toBeNull()
    expect(document.querySelector('[data-mermaid-diagram] svg#mermaid-5')).not.toBeNull()
    expect(document.getElementById('dmermaid-6')).not.toBeNull()
  })
})
