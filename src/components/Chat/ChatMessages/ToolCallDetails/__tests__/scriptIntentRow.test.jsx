// SRS-5 FR-7: the run-script row shows what the script does, without expanding it.
import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('@/stores/toolsStore', () => ({ getToolById: () => null }))
vi.mock('@/stores/agentsStore', () => ({ getAgentById: () => null }))

import ToolCallDetails from '../ToolCallDetails.jsx'
import { buildCodeModePrompt } from '@/codeMode/prompt'
import { createCodeModeTools } from '@/assets/tools/codeModeTools'

const row = (input, state = 'started') =>
  renderToStaticMarkup(<ToolCallDetails toolCall={{ toolCallId: 't', toolName: 'run-script', state, input }} />)

describe('run-script row intent', () => {
  it('shows the description in the collapsed row, with the full text as tooltip', () => {
    const html = row({ code: 'return 1', description: 'Build the featured stays section with 3 hotel cards' })
    expect(html).toContain('aria-expanded="false"')
    expect(html).toMatch(/run-script<\/span><span class="[^"]*toolCallIntent[^"]*" title="Build the featured stays section with 3 hotel cards">Build the featured stays/)
  })
  it('falls back to the code comment, then to the line count (marked as fallback)', () => {
    expect(row({ code: '// Add hotel badges\nreturn 1' })).toContain('>Add hotel badges</span>')
    const html = row({ code: 'const a = 1\nreturn a' })
    expect(html).toContain('Script, 2 lines')
    expect(html).toMatch(/toolCallIntentFallback/)
  })
  it('other tools show no intent', () => {
    const html = renderToStaticMarkup(<ToolCallDetails toolCall={{ toolCallId: 'x', toolName: 'check-layout', state: 'started', input: {} }} />)
    expect(html).not.toMatch(/toolCallIntent/)
  })
  it('the agent is told to always describe its scripts', () => {
    expect(buildCodeModePrompt({})).toMatch(/Always pass description: one line/)
    const schema = createCodeModeTools({}).find((t) => t.id === 'run-script').inputSchema
    expect(schema.shape.description.description).toMatch(/^Always set it\./)
    expect(schema.safeParse({ code: 'return 1' }).success).toBe(true) // still optional (SRS-3 FR-1 contract)
  })
})
