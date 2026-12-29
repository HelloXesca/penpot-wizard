// @covers SRS-21 AC-8 (FR-7.2 to FR-7.4).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { contrast, parseColour, luminance } from '@/plugin/colourMath'

const read = (p) => readFileSync(resolve(process.cwd(), p), 'utf8')
const panelCss = read('src/components/FileTreePanel/FileTreePanel.module.css')
const brandCss = read('src/index.css')
const penpotCss = read('node_modules/@penpot/plugin-styles/styles.css')

const customProps = (text) => {
  const out = {}
  for (const m of text.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;}]+?)\s*(?:;|$|\})/gi)) out[m[1]] = m[2].trim()
  return out
}
const esc = (s) => s.replace(/[.[\]'()$^*+?{}|\\]/g, '\\$&')
const block = (css, selector) => {
  // a rule that starts its own line, so grouped selectors (".chevron,\n.typeIcon") do not match
  const m = css.match(new RegExp('(?:^|[}/])\\s*' + esc(selector) + '\\s*\\{([^}]*)\\}'))
  return m ? m[1] : ''
}
const themeEnv = (theme) => {
  const palette = customProps(penpotCss.replace(/\[data-theme=(light|dark)\]\{color-scheme[^}]*\}/g, ''))
  Object.assign(palette, customProps(block(brandCss, ':root:root')))
  const m = penpotCss.match(new RegExp('\\[data-theme=' + theme + '\\]\\{color-scheme:' + theme + ';([^}]*)\\}'))
  return { ...palette, ...customProps(m[1]) }
}
const resolveVar = (value, env, depth = 0) => {
  const m = value.match(/^var\(\s*(--[a-z0-9-]+)\s*(?:,\s*(.+))?\)$/i)
  if (!m) return value.toLowerCase()
  if (depth > 10) throw new Error('cycle ' + value)
  const target = env[m[1]]
  return target !== undefined ? resolveVar(target, env, depth + 1) : resolveVar(m[2], env, depth + 1)
}
const baseBlock = block(panelCss, '.themeWrapper')
const darkBlock = block(panelCss, ".themeWrapper[data-theme='dark']")
const panelVars = (theme) => {
  const env = themeEnv(theme)
  const raw = { ...customProps(baseBlock), ...(theme === 'dark' ? customProps(darkBlock) : {}) }
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, resolveVar(v, env)]))
}
const colour = (hex) => parseColour(hex)
const THEMES = ['light', 'dark']
const ICONS = ['--ft-icon-board', '--ft-icon-neutral', '--ft-icon-shape', '--ft-icon-image', '--ft-icon-component', '--ft-icon-text', '--ft-icon-group']
const CHIPS = ['button', 'card', 'area', 'loose', 'stack']
const COUNTS = ['--ft-icon-text', '--ft-icon-shape', '--ft-icon-group', '--ft-icon-board', '--ft-icon-image', '--ft-icon-neutral']

describe('SRS-21 AC-8 colour tokens', () => {
  it('SRS-21 AC-8 the tints are defined once', () => {
    expect(Object.keys(customProps(baseBlock)).sort()).toEqual([
      '--ft-bg', '--ft-chip-area-bg', '--ft-chip-area-text', '--ft-chip-button-bg', '--ft-chip-button-text',
      '--ft-chip-card-bg', '--ft-chip-card-text', '--ft-chip-loose-bg', '--ft-chip-loose-text', '--ft-chip-stack-bg',
      '--ft-chip-stack-text', '--ft-flag', '--ft-guide', '--ft-guide-strong', '--ft-icon-board', '--ft-icon-component',
      '--ft-icon-group', '--ft-icon-image', '--ft-icon-neutral', '--ft-icon-shape', '--ft-icon-text', '--ft-muted',
      '--ft-separator', '--ft-text',
    ])
    expect(Object.keys(customProps(darkBlock)).sort()).toEqual([
      '--ft-chip-area-bg', '--ft-chip-area-text', '--ft-chip-button-bg', '--ft-chip-button-text', '--ft-chip-card-bg',
      '--ft-chip-card-text', '--ft-chip-loose-bg', '--ft-chip-loose-text', '--ft-chip-stack-bg', '--ft-chip-stack-text',
      '--ft-guide', '--ft-guide-strong', '--ft-icon-component', '--ft-icon-group', '--ft-icon-image', '--ft-icon-shape',
      '--ft-icon-text',
    ])
    expect((panelCss.match(/--ft-[a-z-]+\s*:/g) ?? []).length).toBe(41)
    const outside = panelCss.replace(baseBlock, '').replace(darkBlock, '')
    expect(outside.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([])
    const uses = {
      '.panel': '--ft-bg', '.typeIcon': '--ft-icon-neutral', ".typeIcon[data-kind='board']": '--ft-icon-board',
      ".typeIcon[data-kind='shape']": '--ft-icon-shape', ".typeIcon[data-kind='image']": '--ft-icon-image',
      ".typeIcon[data-kind='component']": '--ft-icon-component', ".typeIcon[data-kind='text']": '--ft-icon-text', ".typeIcon[data-kind='group']": '--ft-icon-group',
      ".chip[data-role='button']": '--ft-chip-button-text', ".chip[data-role='card']": '--ft-chip-card-text',
      ".chip[data-role='area']": '--ft-chip-area-text', ".chip[data-tag='not-grouped']": '--ft-chip-loose-text',
      ".chip[data-tag='stacked']": '--ft-chip-stack-text', ".count[data-kind='text']": '--ft-icon-text',
      ".count[data-kind='shape']": '--ft-icon-shape', ".count[data-kind='group']": '--ft-icon-group',
      ".count[data-kind='board']": '--ft-icon-board', ".count[data-kind='image']": '--ft-icon-image',
      '.muted': '--ft-muted', '.summary': '--ft-muted', '.flagDot': '--ft-flag',
      '.item[data-block]:not(:first-child)': '--ft-separator',
    }
    for (const [sel, name] of Object.entries(uses)) expect(block(panelCss, sel), sel).toContain(`var(${name})`)
  })

  it('SRS-21 AC-8 every value resolves to a hex in both themes, from the real Penpot and brand tokens', () => {
    const light = panelVars('light')
    const dark = panelVars('dark')
    for (const vars of [light, dark]) for (const [k, v] of Object.entries(vars)) expect(v, k).toMatch(/^#[0-9a-f]{6}$/)
    expect(luminance(colour(light['--ft-bg']))).toBeGreaterThan(0.5)
    expect(luminance(colour(dark['--ft-bg']))).toBeLessThan(0.5)
    for (const k of ['--ft-bg', '--ft-text', '--ft-muted', '--ft-icon-board']) expect(light[k], k).not.toBe(dark[k])
    for (const [k, v] of Object.entries(customProps(baseBlock))) {
      const fb = v.match(/^var\([^,]+,\s*(.+)\)$/)
      if (fb) expect(fb[1].toLowerCase(), k).toBe(light[k])
    }
  })

  it.each(THEMES)('SRS-21 AC-8 icon tints and the flag dot are at least 3:1 on the panel background in %s', (theme) => {
    const v = panelVars(theme)
    for (const k of [...ICONS, '--ft-flag']) expect(contrast(colour(v[k]), colour(v['--ft-bg'])), k).toBeGreaterThanOrEqual(3)
  })

  it.each(THEMES)('SRS-21 AC-8 names and muted labels are at least 4.5:1 in %s', (theme) => {
    const v = panelVars(theme)
    for (const k of ['--ft-text', '--ft-muted']) expect(contrast(colour(v[k]), colour(v['--ft-bg'])), k).toBeGreaterThanOrEqual(4.5)
  })

  it.each(THEMES)('SRS-21 AC-8 chip text is at least 4.5:1 on its chip background in %s', (theme) => {
    const v = panelVars(theme)
    for (const c of CHIPS) {
      expect(contrast(colour(v[`--ft-chip-${c}-text`]), colour(v[`--ft-chip-${c}-bg`])), c).toBeGreaterThanOrEqual(4.5)
    }
  })

  it.each(THEMES)('SRS-21 AC-8 counts are at least 4.5:1 on the panel background in %s', (theme) => {
    const v = panelVars(theme)
    for (const k of COUNTS) expect(contrast(colour(v[k]), colour(v['--ft-bg'])), k).toBeGreaterThanOrEqual(4.5)
  })

  it.each(THEMES)('SRS-21 AC-8 guides and the separator stay visible but quieter than text in %s', (theme) => {
    const v = panelVars(theme)
    const on = (k) => contrast(colour(v[k]), colour(v['--ft-bg']))
    expect(on('--ft-guide')).toBeGreaterThanOrEqual(1.2)
    expect(on('--ft-guide-strong')).toBeGreaterThan(on('--ft-guide'))
    expect(on('--ft-guide-strong')).toBeLessThan(on('--ft-muted'))
    expect(on('--ft-separator')).toBeGreaterThan(1.1)
    expect(on('--ft-separator')).toBeLessThan(on('--ft-guide'))
  })

  it.each(THEMES)('SRS-21 AC-8 the checked segmented option and the pressed Flags only button are at least 4.5:1 in %s', (theme) => {
    const env = themeEnv(theme)
    const at = (name) => colour(resolveVar(`var(${name})`, env))
    // checked option: .segmented [aria-checked='true'] is --foreground-primary on --background-tertiary
    expect(contrast(at('--foreground-primary'), at('--background-tertiary'))).toBeGreaterThanOrEqual(4.5)
    // idle option text (--ft-muted) on the panel background; pressed toggle is --foreground-primary on --background-primary
    expect(contrast(at('--foreground-secondary'), at('--background-primary'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(at('--foreground-primary'), at('--background-primary'))).toBeGreaterThanOrEqual(4.5)
  })

  it('SRS-21 AC-8 the check can fail', () => {
    const black = colour('#000000')
    const white = colour('#ffffff')
    expect(Math.abs(contrast(black, white) - 21)).toBeLessThan(0.01)
    expect(contrast(colour('#777777'), white)).toBeLessThan(4.5)
    expect(contrast(colour('#767676'), white)).toBeGreaterThanOrEqual(4.5)
    const light = panelVars('light')
    const dark = panelVars('dark')
    for (const k of ['--ft-icon-shape', '--ft-icon-image', '--ft-icon-component']) {
      expect(contrast(colour(dark[k]), colour(light['--ft-bg'])), k).toBeLessThan(3)
    }
    expect(contrast(colour(light['--ft-icon-component']), colour(dark['--ft-bg']))).toBeLessThan(3)
  })

  it("SRS-21 AC-8 the component purple is Penpot's", () => {
    const raw = customProps(penpotCss)
    expect(raw['--la-primary'].toLowerCase()).toBe('#6911d4')
    expect(raw['--da-secondary'].toLowerCase()).toBe('#bb97d8')
    expect(customProps(baseBlock)['--ft-icon-component']).toBe(raw['--la-primary'])
    expect(customProps(darkBlock)['--ft-icon-component']).toBe(raw['--da-secondary'])
  })
})
