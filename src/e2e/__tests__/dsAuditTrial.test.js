// SRS-25 T-5: the audit trial of the test build.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { sendMessageToPlugin } from '@/utils/pluginUtils.js'
import { runPanelTrial } from '../panelTrials.js'

vi.mock('@/utils/pluginUtils.js', async (original) => ({ ...await original(), sendMessageToPlugin: vi.fn() }))
afterEach(() => vi.mocked(sendMessageToPlugin).mockReset())

describe('panel-ds-audit', () => {
  it('SRS-25 T-5: refuses a file that is not an E2E one, after one read of its name', async () => {
    vi.mocked(sendMessageToPlugin).mockResolvedValue({ success: true, payload: { file: { id: 'f', name: 'My design', revn: 1 } } })
    expect(await runPanelTrial({ op: 'panel-ds-audit' })).toEqual({ error: 'only on a file whose name starts with "E2E"' })
    expect(sendMessageToPlugin).toHaveBeenCalledTimes(1)
  })
})
