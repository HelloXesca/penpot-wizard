// SRS-31: a swatch before each hex code of a final assistant message.
import { describe, it, expect, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import SafeMarkdown from '../SafeMarkdown'
import StreamingMessageView from '../StreamingMessageView'
import styles from '../SafeMarkdown.module.css'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let roots = []
function render(el) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  act(() => root.render(el))
  roots.push([root, container])
  return { container, rerender: (next) => act(() => root.render(next)) }
}
afterEach(() => {
  for (const [root, c] of roots) { act(() => root.unmount()); c.remove() }
  roots = []
})

const md = (text) => render(<SafeMarkdown>{text}</SafeMarkdown>).container
const swatches = (container) => [...container.querySelectorAll(`.${styles.swatch}`)]
const colours = (container) => swatches(container).map((s) => s.style.getPropertyValue('--swatch'))

const palettes = `Warm Gel: #FFB3C7, #FFD59A, #FFF3D6, #BFE7FF, #6B6B6B
Candy Volume: #FF7AD9, #8A7CFF, #6BE3FF, #FFE58F, #1F1F1F
Soft Clay: #EAC7B2, #F5E8D8, #C7D3C2, #A7C4E0, #3B3B3B`

const rich = `## Palette #FFB3C7

**Bold #fff** and ~~old #000000~~, inline \`#333\` and #123.

- item #f0a8, then more text
- [link #FFB3C7](https://help.penpot.app/)

| name | code |
| --- | --- |
| Pink | #FFB3C780 |

\`\`\`css
color: #FFB3C7;
\`\`\`
`

describe('SRS-31: swatches in SafeMarkdown', () => {
  it('SRS-31 AC-31.1: shows 15 swatches, each before its code and in its colour', () => {
    const container = md(palettes)
    const expected = palettes.match(/#[0-9A-F]{6}/g)
    expect(expected).toHaveLength(15)
    expect(colours(container)).toEqual(expected)
    expect(swatches(container).map((s) => s.nextSibling.textContent)).toEqual(expected)
    for (const swatch of swatches(container)) {
      expect(swatch.parentElement.className).toBe(styles.hexColour)
    }
  })

  it.each(['#fff', '#f0a8', '#000000', '#FFB3C780'])('SRS-31 AC-31.2: %s gets a swatch in every place', (code) => {
    for (const text of [
      `(${code})`, `[${code}]`, `a, ${code}, b`, `Use ${code}.`, `**${code}**`, `*${code}*`,
      `- ${code}`, `| a |\n| --- |\n| ${code} |`, `\`${code}\``, `## ${code}`,
    ]) {
      expect(colours(md(text)), text).toEqual([code])
    }
  })

  it('SRS-31 AC-31.2: a digits-only code gets a swatch in inline code', () => {
    expect(colours(md('`#333`'))).toEqual(['#333'])
  })

  it.each([
    '#123', '#12345678', '#4021', '#FFB3C', '#FFB3C7A', '#ggg', '#add-button', 'page#abc',
    '```\n#FFB3C7\n```', '```css\ncolor: #FFB3C7;\n```', '    color: #FFB3C7',
    '[#FFB3C7](https://help.penpot.app/)', '[**#FFB3C7**](https://help.penpot.app/)',
    '```mermaid\ngraph TD\n  A[#FFB3C7] --> B\n```',
  ])('SRS-31 AC-31.3: %j gets no swatch', (text) => {
    expect(swatches(md(text))).toHaveLength(0)
  })

  it.each([
    '**#FFB**3C7', '**page**#abc', '#abc**def**', '**a #abc**def', '*a **b***#abc', '#abc~~x~~',
  ])('SRS-31 AC-31.3: %j is read across bold, italics and strikethrough', (text) => {
    expect(swatches(md(text))).toHaveLength(0)
  })

  it('SRS-31 FR-31.1.2: asterisks that Markdown keeps as text do not block a code', () => {
    const container = md('page**#abc**')
    expect(container.querySelector('strong')).toBeNull()
    expect(colours(container)).toEqual(['#abc'])
  })

  it('SRS-31 FR-31.1.2: inline code, table cells and line breaks end the text around a code', () => {
    expect(colours(md('x`#fff`y'))).toEqual(['#fff'])
    expect(colours(md('| a | b |\n| --- | --- |\n| page | #abc |'))).toEqual(['#abc'])
    expect(colours(md('page  \n#abc'))).toEqual(['#abc'])
  })

  it('SRS-31 AC-31.4: the text content is the same with and without swatches', () => {
    const plain = render(<SafeMarkdown streaming>{rich}</SafeMarkdown>).container
    const swatched = md(rich)
    expect(colours(swatched)).toEqual(['#FFB3C7', '#fff', '#000000', '#333', '#f0a8', '#FFB3C780'])
    expect(swatched.textContent).toBe(plain.textContent)
    const plainPalettes = render(<SafeMarkdown streaming>{palettes}</SafeMarkdown>).container
    expect(md(palettes).textContent).toBe(plainPalettes.textContent)
  })

  it('SRS-31 FR-31.2.3: the same colour twice gets two swatches', () => {
    expect(colours(md('#fff and #fff'))).toEqual(['#fff', '#fff'])
  })

  it('SRS-31 AC-31.5: no swatches while streaming, swatches once it ends', () => {
    const { container, rerender } = render(<SafeMarkdown streaming>{palettes}</SafeMarkdown>)
    expect(swatches(container)).toHaveLength(0)
    rerender(<SafeMarkdown>{palettes}</SafeMarkdown>)
    expect(swatches(container)).toHaveLength(15)
  })

  it('SRS-31 AC-31.5: the streaming message view shows no swatches', () => {
    const { container } = render(<StreamingMessageView message={{ role: 'assistant', content: palettes, isStreaming: true }} />)
    expect(container.textContent).toContain('#FFB3C7')
    expect(swatches(container)).toHaveLength(0)
  })

  it('SRS-31 AC-31.6: the swatch is hidden from screen readers and cannot take focus', () => {
    const [swatch] = swatches(md('#FFB3C7'))
    expect(swatch.getAttribute('aria-hidden')).toBe('true')
    expect(swatch.hasAttribute('tabindex')).toBe(false)
    expect(swatch.textContent).toBe('')
    swatch.focus()
    expect(document.activeElement).not.toBe(swatch)
  })

  it('SRS-31 AC-31.7: only the colour reaches the style', () => {
    const container = md('#FFB3C7;background:url(https://evil.example) #FFB3C7"><img src=x>')
    expect(swatches(container).map((s) => s.getAttribute('style').replace(/\s|;$/g, ''))).toEqual(['--swatch:#FFB3C7', '--swatch:#FFB3C7'])
    expect(container.querySelector('img')).toBeNull()
    for (const el of container.querySelectorAll('[style]')) {
      expect(el.getAttribute('style')).not.toContain('evil')
    }
  })

  it('SRS-31 AC-31.7: raw HTML gets no swatch and creates no element', () => {
    const container = md('<div style="color:#FFB3C7">#FFB3C7</div>')
    expect(container.querySelector('div[style]')).toBeNull()
    expect(swatches(container)).toHaveLength(0)
  })
})
