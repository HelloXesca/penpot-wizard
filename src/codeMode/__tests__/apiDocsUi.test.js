import { describe, it, expect } from 'vitest'
import { describeApi, buildApiIndex } from '../apiDocs.js'
import { UI_ICONS } from '@/assets/uiIcons.js'
import { createCodeModeTools } from '@/assets/tools/codeModeTools.js'

describe('SRS-34 FR-5.5: describe-api and ui', () => {
  it('SRS-34 AC-9: describe-api names every helper, every option and every icon', async () => {
    const [, describe] = createCodeModeTools({ ui: true })
    for (const query of [{ names: ['ui'] }, { names: ['ui.icon'] }, { group: 'ui' }]) {
      const { payload } = await describe.function(query)
      const text = payload.signatures
      for (const word of ['ui.frame', 'ui.box', 'ui.text', 'ui.icon', 'width', 'height', 'fill', 'radius', 'stroke', 'shadow', 'name', 'tokens', 'layout', 'gap', 'padding', 'size', 'weight', 'color', 'align', ...Object.keys(UI_ICONS)]) {
        expect(text).toContain(word)
      }
      expect(payload.unknown).toBeUndefined()
    }
    expect((await describe.function({})).payload.index).toContain('ui.frame')
  })

  it('SRS-34 AC-9: an agent without ui is not told about it', async () => {
    const [, describe] = createCodeModeTools({})
    expect((await describe.function({ group: 'ui' })).payload.unknown).toEqual(['ui'])
    expect((await describe.function({})).payload.index).not.toContain('ui.frame')
    expect(describeApi([], { names: ['ui'] })).toEqual({ text: '', unknown: ['ui'] })
    expect(buildApiIndex([])).toBe('')
  })
})
