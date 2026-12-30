// SRS-15 FR-24.7: the look-at row shows the thumbnail only when a picture was made.
import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('@/stores/toolsStore', () => ({ getToolById: () => null }))
vi.mock('@/stores/agentsStore', () => ({ getAgentById: () => null }))

import ToolCallDetails from '../ToolCallDetails.jsx'

const row = (toolName, payload) =>
  renderToStaticMarkup(
    <ToolCallDetails toolCall={{ toolCallId: 'lk', toolName, state: 'success', input: { shapeIds: ['a'] }, output: { success: true, message: 'm', payload } }} />,
  )

describe('SRS-15 AC-23 look-at chat row', () => {
  it('SRS-15 AC-23 a look-at with a picture shows the preview area; a text-only answer (no vision, limit) does not', () => {
    expect(row('look-at', { imageBytes: 1200 })).toMatch(/Preview image not kept after reload/)
    expect(row('look-at', { imageBytes: 0 })).not.toMatch(/Preview image not kept/)
    expect(row('render-preview', {})).toMatch(/Preview image not kept after reload/)
    expect(row('check-layout', { imageBytes: 10 })).not.toMatch(/Preview image not kept/)
  })
})

describe('SRS-23 AC-15 saved file tool rows', () => {
  it('SRS-23 AC-15 a saved call to skill-read still renders, with its name', () => {
    expect(row('skill-read', { path: '/skills/x/SKILL.md' })).toContain('skill-read')
    expect(row('read', { path: '/skills/x/SKILL.md' })).toContain('>read<')
  })
})
