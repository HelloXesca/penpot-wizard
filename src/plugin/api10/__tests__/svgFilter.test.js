import { describe, it, expect } from 'vitest'
import { findSvgProblems } from '../svgFilter'

const wrap = (inner, attrs = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"${attrs}>${inner}</svg>`

describe('SVG import filter (FR-6.6, NFR-4)', () => {
  const allowed = {
    'plain shapes': wrap('<rect width="10" height="10" fill="#f00"/>'),
    'local use href': wrap('<defs><path id="p" d="M0 0h1"/></defs><use href="#p"/>'),
    'local xlink:href': wrap('<use xlink:href="#p.1"/>', ' xmlns:xlink="http://www.w3.org/1999/xlink"'),
    'local url() gradient': wrap('<defs><linearGradient id="g"/></defs><rect fill="url(#g)"/>'),
    "quoted local url('#g')": wrap(`<rect style="fill:url('#g')"/>`),
    'text mentioning one': wrap('<text>count one = 1</text>'),
  }
  for (const [name, svg] of Object.entries(allowed)) {
    it(`allows ${name}`, () => expect(findSvgProblems(svg)).toEqual([]))
  }

  const refused = {
    'script element': [wrap('<script>alert(1)</script>'), /<script>/],
    'upper-case script': [wrap('<SCRIPT>x</SCRIPT>'), /<script>/],
    'namespaced script': [wrap('<svg:script>x</svg:script>'), /<script>/],
    'onload attribute': [wrap('<rect/>', ' onload="x()"'), /event attributes \(onload\)/],
    'slash-separated onclick': [`<svg/onclick=x()><rect/></svg>`, /onclick/],
    'onmouseover on a child': [wrap(`<rect onmouseover='x'/>`), /onmouseover/],
    'external href': [wrap('<image href="https://evil.test/a.png"/>'), /href="https:\/\/evil.test\/a.png"/],
    'javascript: href': [wrap('<a href="javascript:alert(1)"><rect/></a>'), /href="javascript:alert\(1\)"/],
    'external xlink:href': [wrap('<use xlink:href="other.svg#a"/>'), /xlink:href="other.svg#a"/],
    'unquoted href': [wrap('<use href=http://x.test/a />'), /href="http:\/\/x.test\/a"/],
    'data URI href': [wrap('<image href="data:image/png;base64,AAAA"/>'), /data:image/],
    'external url()': [wrap('<rect style="fill:url(https://x.test/f.svg#a)"/>'), /url\(https:\/\/x.test/],
    '@import': [wrap('<style>@import "https://x.test/a.css";</style>'), /@import/],
    'entity declaration': [`<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]>${wrap('<text>&x;</text>')}`, /DOCTYPE or ENTITY/],
    '> inside a quoted value before href': [wrap(`<a title=">" href="https://x.test/">x</a>`), /href="https:\/\/x.test\/"/],
    'single-quoted > before onclick': [wrap(`<rect data-x='>' onclick="x"/>`), /onclick/],
    'unclosed last tag': [`<svg><a href="https://x.test/"`, /href="https:\/\/x.test\/"/],
    'foreignObject': [wrap('<foreignObject><div>x</div></foreignObject>'), /foreignObject/],
    'not an svg': ['<html></html>', /no <svg> element/],
  }
  for (const [name, [svg, re]] of Object.entries(refused)) {
    it(`refuses ${name}`, () => {
      const problems = findSvgProblems(svg)
      expect(problems.join(' | ')).toMatch(re)
    })
  }

  it('lists every problem at once', () => {
    const problems = findSvgProblems(wrap('<script/><image href="https://a.test/x.png"/>', ' onload="x"'))
    expect(problems).toHaveLength(3)
  })
})
