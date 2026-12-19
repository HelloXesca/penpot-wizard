// @vitest-environment node
// SRS-13 FR-16.3 / AC-4: scripts/checkReadme.js passes on the real repo and fails on each broken fixture.
import { describe, it, expect } from 'vitest'
import { check, loadRepo, run, slug, linkTargets, headings, SECTIONS, DENY } from '../checkReadme.js'

const real = loadRepo()

/** The real repo with one change applied. */
function broken(change) {
  const repo = { ...real, files: { ...real.files }, scripts: { ...real.scripts }, assets: [...real.assets] }
  change(repo)
  return check(repo)
}
const readme = (repo, fn) => { repo.files['README.md'] = fn(repo.files['README.md']) }

describe('checkReadme helpers', () => {
  it('slugs headings like GitHub', () => {
    expect(slug('Privacy and security')).toBe('privacy-and-security')
    expect(slug('Made with AI Wizard for Penpot')).toBe('made-with-ai-wizard-for-penpot')
    expect(slug('FAQ')).toBe('faq')
  })

  it('finds Markdown and HTML targets, but not inside code fences', () => {
    const text = '[a](x.md) <img src="y.png"> <source srcset="z.svg 2x">\n```\n[b](no.md)\n```'
    expect(linkTargets(text)).toEqual(['x.md', 'y.png', 'z.svg'])
  })

  it('ignores headings inside code fences', () => {
    expect(headings('## A\n```\n## B\n```\n## C')).toEqual(['A', 'C'])
  })
})

describe('checkReadme on the real repo', () => {
  it('passes', () => {
    expect(run()).toEqual([])
  })

  it('has the sections of FR-3.1 in order', () => {
    expect(headings(real.files['README.md'])).toEqual(SECTIONS)
  })
})

describe('checkReadme fails on broken fixtures (FR-16.1)', () => {
  it('a dead relative link', () => {
    const p = broken((r) => readme(r, (t) => t + '\nSee [the guide](docs/ARCHITECTURE.md).\n'))
    expect(p.join()).toMatch(/docs\/ARCHITECTURE\.md does not exist/)
  })

  it('a dead image in HTML', () => {
    const p = broken((r) => readme(r, (t) => t.replace('og-card.png', 'demo.gif')))
    expect(p.join()).toMatch(/demo\.gif does not exist/)
  })

  it('a dead link in CONTRIBUTING.md', () => {
    const p = broken((r) => { r.files['CONTRIBUTING.md'] += '\n[x](docs/DEVELOPMENT.md)\n' })
    expect(p.join()).toMatch(/CONTRIBUTING\.md: link or image docs\/DEVELOPMENT\.md/)
  })

  it('an anchor with no heading', () => {
    const p = broken((r) => readme(r, (t) => t.replace('href="#install"', 'href="#getting-started"')))
    expect(p.join()).toMatch(/anchor #getting-started has no heading/)
  })

  it('an npm script that does not exist', () => {
    const p = broken((r) => { delete r.scripts['dev:penpot'] })
    expect(p.join()).toMatch(/npm run dev:penpot is not a script/)
  })

  it('sections out of order', () => {
    const p = broken((r) => readme(r, (t) => t.replace('## FAQ', '## Questions')))
    expect(p.join()).toMatch(/sections are/)
  })

  it.each(DENY.map(([phrase]) => [phrase]))('the deny-list phrase %s', (phrase) => {
    const p = broken((r) => readme(r, (t) => `${t}\n${phrase}\n`))
    expect(p.some((x) => x.includes(`"${phrase}"`))).toBe(true)
  })

  it('a CI badge with no workflow, and a release badge with no tag', () => {
    const badges = '<img src="https://github.com/HelloXesca/penpot-wizard/actions/workflows/ci.yml/badge.svg">' +
      '<img src="https://img.shields.io/github/v/release/HelloXesca/penpot-wizard">'
    const p = broken((r) => { r.hasWorkflows = false; r.hasTags = false; readme(r, (t) => t + badges) })
    expect(p.join()).toMatch(/CI badge/)
    expect(p.join()).toMatch(/release badge/)
    const ok = broken((r) => { r.hasWorkflows = true; r.hasTags = true; readme(r, (t) => t + badges) })
    expect(ok.join()).not.toMatch(/badge/)
  })

  it('an image over budget, and too much in total', () => {
    const p = broken((r) => r.assets.push({ path: '.github/assets/readme/huge.png', size: 900_000 }))
    expect(p.join()).toMatch(/huge\.png: 900000 bytes, budget 200000/)
    expect(p.join()).toMatch(/static images total/)
  })

  it('a Node version that differs from engines.node', () => {
    const p = broken((r) => { r.engineNode = '>=24.1.0' })
    expect(p.join()).toMatch(/must say "Node\.js 24\.1"/)
    expect(p.join()).toMatch(/says Node\.js 22\.12/)
  })

  it('a README over the line limit', () => {
    const p = broken((r) => readme(r, (t) => t + '\n'.repeat(300)))
    expect(p.join()).toMatch(/lines, at most 220/)
  })
})
