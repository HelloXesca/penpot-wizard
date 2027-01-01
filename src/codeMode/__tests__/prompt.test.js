import { describe, it, expect } from 'vitest'
import { buildCodeModePrompt, estimatePromptTokens } from '../prompt.js'
import { scriptableTools } from '@/assets/tools/scriptableTools.js'
import { buildFunctionNames } from '../naming.js'

const names = buildFunctionNames(scriptableTools.map((t) => t.id))

describe('FR-8.1 code-mode prompt', () => {
  it('contains the rules, the cheat sheet and two examples', () => {
    const p = buildCodeModePrompt({})
    for (const s of ['utils.yield()', 'createdShapeIds', 'while(true)', 'Date.now()', 'addFlexLayout', 'findShapes', 'getShapeById', 'selection', 'appendChild', 'name="raw"', 'name="facade"']) {
      expect(p).toContain(s)
    }
  })
  it('stays near the planned budget (cheat sheet about 1200 tokens)', () => {
    const t = estimatePromptTokens(buildCodeModePrompt({}))
    expect(t).toBeGreaterThan(800)
    expect(t).toBeLessThan(3200)
  })
  it('lists only in-scope api names', () => {
    const tools = scriptableTools.filter((t) => t.group === 'shapes')
    const p = buildCodeModePrompt({ tools })
    for (const t of tools) expect(p).toContain(names.get(t.id))
    for (const t of scriptableTools.filter((x) => x.group === 'tokens' || x.group === 'flows')) {
      expect(p).not.toContain(names.get(t.id))
    }
  })
  it('surface api omits the raw API; surface penpot omits the api list', () => {
    const api = buildCodeModePrompt({ surface: 'api' })
    expect(api).not.toContain('addFlexLayout')
    expect(api).not.toContain('name="raw"')
    expect(api).toContain('<api_functions>')
    const raw = buildCodeModePrompt({ surface: 'penpot' })
    expect(raw).not.toContain('<api_functions>')
    expect(raw).not.toContain('name="facade"')
    expect(raw).toContain('addFlexLayout')
  })
  it('the quickjs engine forces the api surface', () => {
    expect(buildCodeModePrompt({ engine: 'quickjs' })).not.toContain('addFlexLayout')
  })
})

describe('SRS-10 FR-1.8: raw script rules for tokens and library colours', () => {
  it('SRS-10 FR-1.8: the cheat sheet sends scripts to api.applyTokens and api.createLibraryColors', () => {
    const p = buildCodeModePrompt({})
    expect(p).toContain('use api.applyTokens')
    expect(p).toContain('use api.createLibraryColors')
  })
})

describe('SRS-34 FR-5.5: the ui helpers in the prompt', () => {
  it('SRS-34 AC-9: the ui text is only in the prompt of an agent on the list, after the api list', () => {
    const off = buildCodeModePrompt({})
    const on = buildCodeModePrompt({ ui: true })
    expect(off).not.toContain('<ui_helpers>')
    expect(on).toContain('<ui_helpers>')
    expect(on.indexOf('<ui_helpers>')).toBeGreaterThan(on.indexOf('</api_functions>'))
    expect(buildCodeModePrompt({ surface: 'penpot', ui: true })).not.toContain('<ui_helpers>')
    expect(estimatePromptTokens(on)).toBeLessThan(3200)
    process.stdout.write(`\nprompt tokens: ${estimatePromptTokens(off)} without ui, ${estimatePromptTokens(on)} with ui\n`)
  })
})

describe('SRS-40 AC-4 the guide and the box of a text', () => {
  it('says that resize can stop a text box from growing', () => {
    const text = buildCodeModePrompt({ scriptableTools: [], mode: 'hybrid', engine: 'plugin' })
    expect(text).toContain('New size or words need no resize; resize can stop a box growing, so set growType again after it.')
  })
})
