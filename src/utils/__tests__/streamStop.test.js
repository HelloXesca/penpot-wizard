// A turn stopped while a card waits: the stored error says so, not "invalid input" (SRS-23 FR-2.12).
import { describe, it, expect, vi, afterEach } from 'vitest'

const updates = []
let stopped = false
vi.mock('@/stores/streamingMessageStore', () => ({
  updateStreamingContent: vi.fn(),
  $isStreaming: { get: () => false, listen: () => {} },
  addToolCall: vi.fn(),
  setStreamingError: vi.fn(),
  updateToolCall: (id, change) => updates.push({ id, ...change }),
  isUserStopRequested: () => stopped,
  getToolCallById: () => null,
  $streamingMessage: { get: () => ({ id: 'm1' }) },
}))

const { StreamHandler, STOPPED_BEFORE_CREATING, STOPPED_BEFORE_RESULT } = await import('../streamingMessageUtils')
const { requestApproval, respondToApproval, $pendingApprovals } = await import('@/stores/approvalStore')

async function* calls(...ids) {
  for (const toolCallId of ids) yield { type: 'tool-call', toolCallId, toolName: 'create-component', input: {} }
}

afterEach(() => {
  updates.length = 0
  stopped = false
  vi.restoreAllMocks()
})

describe('SRS-23 FR-2.12: Stop while a card waits', () => {
  it('SRS-23 FR-2.12 says that the user stopped, and nothing was created only for the waiting call', async () => {
    const stop = new AbortController()
    requestApproval({ toolId: 'create-component', toolCallId: 'waiting', signal: stop.signal })
    requestApproval({ toolId: 'create-component', toolCallId: 'answered', signal: stop.signal })
    respondToApproval($pendingApprovals.get()[1].id, true)
    stop.abort()
    stopped = true
    const error = vi.spyOn(console, 'error')
    await new StreamHandler(calls('waiting', 'answered')).handleStream()
    expect(updates.map((u) => u.error)).toEqual([STOPPED_BEFORE_CREATING, STOPPED_BEFORE_RESULT])
    expect(error).not.toHaveBeenCalled()
  })

  it('SRS-23 FR-2.12 without a Stop the message about the input stays', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await new StreamHandler(calls('x')).handleStream()
    expect(updates[0].error).toContain('invalid input parameters')
  })
})
