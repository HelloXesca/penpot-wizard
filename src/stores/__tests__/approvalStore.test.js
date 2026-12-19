// PYA VULN-004: destructive tools run only after the user approves them in the chat.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { $pendingApprovals, respondToApproval, withApproval, declineAllApprovals, summarizeToolCall } from '../approvalStore'
import { APPROVAL_TOOL_IDS } from '@/assets/tools/approvalTools'
import { scriptableTools } from '@/assets/tools/scriptableTools'

beforeEach(() => declineAllApprovals())

describe('PYA VULN-004: approval of destructive tools', () => {
  it('leaves other tools unchanged', () => {
    const run = vi.fn()
    expect(withApproval('create-rectangle', run)).toBe(run)
  })

  it('runs the tool only after the user allows it', async () => {
    const run = vi.fn(async () => ({ success: true }))
    const pending = withApproval('delete-page', run)({ pageId: 'p2' }, {})
    await Promise.resolve()
    const [request] = $pendingApprovals.get()
    expect(request.summary).toBe('Delete page "p2" and everything on it.')
    expect(run).not.toHaveBeenCalled()
    respondToApproval(request.id, true)
    expect(await pending).toEqual({ success: true })
    expect(run).toHaveBeenCalledWith({ pageId: 'p2' }, {})
    expect($pendingApprovals.get()).toEqual([])
  })

  it('reports a declined call to the agent and does not run it', async () => {
    const run = vi.fn()
    const pending = withApproval('restore-version', run)({ label: 'v1', createdAt: '2026-01-01' }, {})
    await Promise.resolve()
    respondToApproval($pendingApprovals.get()[0].id, false)
    const r = await pending
    expect(r.success).toBe(false)
    expect(r.payload).toEqual({ declined: true })
    expect(run).not.toHaveBeenCalled()
  })

  it('declines when the turn is stopped', async () => {
    const run = vi.fn()
    const controller = new AbortController()
    const pending = withApproval('delete-comment', run)({ seqNumber: 3 }, { abortSignal: controller.signal })
    await Promise.resolve()
    expect($pendingApprovals.get()).toHaveLength(1)
    controller.abort()
    expect((await pending).success).toBe(false)
    expect($pendingApprovals.get()).toEqual([])
    expect(run).not.toHaveBeenCalled()
  })

  it('keeps every approval tool out of scripts (api.*)', () => {
    const ids = new Set(scriptableTools.map((t) => t.id))
    for (const id of APPROVAL_TOOL_IDS) expect(ids.has(id)).toBe(false)
  })

  it('names the target of each approval tool', () => {
    expect(summarizeToolCall('delete-component', { componentId: 'c1' })).toMatch(/"c1"/)
    expect(summarizeToolCall('remove-tokens-set', { setId: 's1' })).toMatch(/"s1"/)
    expect(summarizeToolCall('delete-token-theme', { themeId: 't1' })).toMatch(/"t1"/)
  })
})
