// SRS-34 FR-8.9: the chat shows each screen's progress under its name.
// @covers SRS-34 FR-8.9
import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('@/stores/toolsStore', () => ({ getToolById: () => null }))
vi.mock('@/stores/agentsStore', () => ({ getAgentById: () => null }))

import BuildScreensProgress from '../BuildScreensProgress.jsx'
import ToolCallDetails from '../ToolCallDetails.jsx'

const screen = (name, state, payload, toolCalls) => ({
  toolCallId: `b:${name}`, toolName: 'build-screen', state, input: { screen: name },
  ...(payload && { output: { success: state === 'success', payload } }), ...(toolCalls && { toolCalls }),
})
const call = (toolCalls) => ({ toolCallId: 'b', toolName: 'build-screens', state: 'started', input: {}, toolCalls })
const html = (...children) => renderToStaticMarkup(<BuildScreensProgress toolCall={call(children)} />)

describe('FR-8.9: the list of screens', () => {
  it('each state has its word', () => {
    const out = html(
      screen('a', 'pending'), screen('b', 'started'),
      screen('c', 'success', { status: 'done', layout: { errors: 0, warnings: 0 } }),
      screen('d', 'error', { status: 'failed', reason: 'Nothing was drawn inside its board.' }),
      screen('e', 'error', { status: 'stopped' }),
    )
    for (const word of ['Waiting', 'Drawing', 'Done', 'Failed', 'Stopped']) expect(out).toContain(`>${word}</span>`)
    expect(out).toContain('Layout check: no errors')
    expect(out).toContain('Nothing was drawn inside its board.')
  })

  it('says the errors and warnings, singular too, or that there was no check', () => {
    expect(html(screen('a', 'success', { status: 'done', layout: { errors: 1, warnings: 2 } }))).toContain('Layout check: 1 error, 2 warnings')
    expect(html(screen('a', 'success', { status: 'done', layout: null }))).toContain('No layout check')
    expect(html(screen('a', 'success', { status: 'done' }))).not.toContain('layout check')
  })

  it('shows the newest step of a drawing screen', () => {
    const steps = [
      { toolName: 'check-layout', input: {} },
      { toolName: 'run-script', input: { code: 'return 1', description: 'Build the grouped list' } },
    ]
    const running = screen('a', 'started', undefined, steps)
    running.output = 'the report as it streams'
    expect(html(running)).toContain('Build the grouped list')
    expect(html(screen('a', 'started', undefined, steps.slice(0, 1)))).toContain('check-layout')
  })

  it('counts the done ones in a polite live region, with no control in the list and the full name in title', () => {
    const long = 'x'.repeat(80)
    const out = html(screen(long, 'success', { status: 'done' }), screen('b', 'started'))
    expect(out).toContain('aria-live="polite" aria-atomic="true">1 of 2 done<')
    expect(out.match(/aria-live/g)).toHaveLength(1)
    expect(out).toContain('aria-label="Screens"')
    expect(out).toContain(`title="${long}"`)
    expect(out).not.toMatch(/<button|tabindex|role="button"/)
  })

  it('a child whose stream failed says why', () => {
    const broken = screen('a', 'error')
    broken.output = { success: false, error: 'Rate limit reached' }
    expect(html(broken)).toContain('Rate limit reached')
  })

  it('the row of a stopped screen says "Stopped" once, and never "Failed"', () => {
    const stopped = { ...screen('1 Home', 'error', { status: 'stopped' }), output: { success: false, message: 'Stopped', payload: { status: 'stopped' } } }
    const out = renderToStaticMarkup(<ToolCallDetails toolCall={stopped} />)
    expect(out).toContain('title="Stopped"')
    expect(out).not.toContain('Failed')
    expect(out).not.toContain(': Stopped')
    const failed = screen('1 Home', 'error', { status: 'failed' })
    expect(renderToStaticMarkup(<ToolCallDetails toolCall={failed} />)).toContain('title="Failed"')
  })

  it('the row shows the list only for build-screens, and the name beside build-screen', () => {
    const list = renderToStaticMarkup(<ToolCallDetails toolCall={call([screen('1 Home', 'pending')])} />)
    expect(list).toContain('aria-label="Screens"')
    const other = renderToStaticMarkup(<ToolCallDetails toolCall={{ ...call([screen('1 Home', 'pending')]), toolName: 'send-query-to-agent' }} />)
    expect(other).not.toContain('aria-label="Screens"')
    const row = renderToStaticMarkup(<ToolCallDetails toolCall={screen('1 Home', 'started')} />)
    expect(row).toMatch(/title="1 Home">1 Home<\/span>/)
    expect(row).not.toContain('>build-screen<')
  })
})
