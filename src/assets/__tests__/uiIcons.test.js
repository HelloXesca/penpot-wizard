// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { ICON_NAMES, uiIconsSource } from '../../../scripts/buildUiIcons.js'
import { UI_ICONS } from '../uiIcons.js'

describe('SRS-34 AC-9: the icons of ui.icon', () => {
  it('SRS-34 AC-9: 40 icons, each with paths, names in kebab-case, the file matches the script\'s output', () => {
    expect(Object.keys(UI_ICONS)).toEqual(ICON_NAMES)
    expect(ICON_NAMES).toHaveLength(40)
    for (const [name, paths] of Object.entries(UI_ICONS)) {
      expect(name).toMatch(/^[a-z]+(-[a-z0-9]+)*$/)
      expect(paths.length).toBeGreaterThan(0)
      for (const d of paths) expect(d).toMatch(/^[mM]/)
    }
    expect(readFileSync(new URL('../uiIcons.js', import.meta.url), 'utf8')).toBe(uiIconsSource())
  })
})
