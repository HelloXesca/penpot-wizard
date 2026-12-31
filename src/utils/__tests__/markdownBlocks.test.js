// SRS-34 NFR-2: how a streaming answer is cut into blocks.
// @covers SRS-34 FR-4.1 NFR-2
import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { splitSettled } from '../markdownBlocks.js'

function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const PARTS = [
  'A paragraph.', 'Two lines\nof text.', '# Title', 'Setext\n---', '- one\n- two', '- one\n\n- two', '1. a\n\n2. b',
  '- item\n\n  more of the item', '2026 was a year.', '-5 degrees', '**bold** start', '| a | b |\n|---|---|\n| 1 | 2 |',
  '> quoted\n> more', '```js\nconst a = 1\n\nconst b = 2\n```', '~~~\n```\n\nstill code\n~~~', '````\n```\n\ninner\n````',
  '- item\n\n  ```\n  code\n\n  more\n  ```', '- ```\n  x\n  ```', '  ```\n\nx\n  ```', '    indented code\n\n    second part',
  '<!--\n\nhidden\n-->', '<pre>\n\nraw\n</pre>', '***', '[link](https://example.com) first', 'Text with ``` inside',
  '``` not`a fence', '```\nunclosed\n\nText after', '  ```', '```',
]
const GAPS = ['\n\n', '\n\n\n', '\n', '\r\n\r\n', '\n  \n']

const text = (r) => Array.from({ length: 1 + Math.floor(r() * 6) },
  () => PARTS[Math.floor(r() * PARTS.length)] + GAPS[Math.floor(r() * GAPS.length)]).join('')

const html = (md) => renderToStaticMarkup(createElement(ReactMarkdown, { remarkPlugins: [remarkGfm] }, md))
// line breaks between elements show nothing (the chat does not keep white space there)
const tidy = (h) => h.replace(/>\n+/g, '>').replace(/\n+</g, '<').replace(/^\n+|\n+$/g, '')

describe('SRS-34 NFR-2: splitSettled', () => {
  it('on 300 seeded texts cut at every length: loses nothing, and a block once cut stays as it is', () => {
    const r = rng(34)
    for (let n = 0; n < 300; n += 1) {
      const whole = text(r)
      let before = []
      for (let end = 0; end <= whole.length; end += 1) {
        const prefix = whole.slice(0, end)
        const { settled, tail } = splitSettled(prefix)
        expect(settled.join('') + tail).toBe(prefix)
        expect(settled.slice(0, before.length)).toEqual(before)
        before = settled
      }
    }
  })

  it('on 600 seeded texts: the blocks formatted one by one look like the whole formatted at once', () => {
    const r = rng(35)
    let cuts = 0
    for (let n = 0; n < 600; n += 1) {
      const whole = text(r)
      const { settled, tail } = splitSettled(whole)
      cuts += settled.length
      expect(tidy([...settled, tail].map((b) => tidy(html(b))).join('')), JSON.stringify(whole)).toBe(tidy(html(whole)))
    }
    expect(cuts).toBeGreaterThan(300)
  })

  it('cuts paragraphs, headings, fences and tables that are finished', () => {
    expect(splitSettled('# T\n\nOne.\n\n```\na\n\nb\n```\n\n| a |\n|---|\n\nEnd').settled)
      .toEqual(['# T\n\n', 'One.\n\n', '```\na\n\nb\n```\n\n| a |\n|---|\n\n'])
    expect(splitSettled('| a |\n|---|\n\nEnd').settled).toEqual(['| a |\n|---|\n\n'])
  })

  it.each([
    ['a code fence with blank lines', '```\nfirst\n\nsecond\n\nthird'],
    ['a loose list', '1. a\n\n2. b\n\n3. c'],
    ['a list item with a second paragraph', '- a\n\n  more'],
    ['a table still being written', '| a | b |\n|---|---|\n| 1 | 2 |\n'],
    ['a text with no blank line', 'one\ntwo\nthree'],
    ['a link definition', 'See [x].\n\n[x]: https://example.com'],
    ['the rest after a fence in a list', '- ```\n  a\n  ```\n\nText\n\nMore'],
  ])('does not cut %s', (name, md) => {
    expect(splitSettled(md).settled).toEqual([])
  })

  it('waits for a line that could still turn out to be a list item', () => {
    for (const start of ['-', '1', '1.', '*']) expect(splitSettled(`One.\n\n${start}`).settled).toEqual([])
    expect(splitSettled('One.\n\n*Two*').settled).toEqual(['One.\n\n'])
  })
})
