// SRS-39 6.27 S9: the export of the test build reaches the tester as base64.
import { describe, it, expect, vi } from 'vitest'
import { sendMessageToPlugin } from '@/utils/pluginUtils.js'
import { runPanelTrial } from '../panelTrials.js'

vi.mock('@/utils/pluginUtils.js', async (original) => ({ ...(await original()), sendMessageToPlugin: vi.fn() }))

describe('SRS-39 AC-2 export trial', () => {
  it('SRS-39 AC-2: panel-export turns the bytes into base64, over more than one chunk', async () => {
    const bytes = new Uint8Array(70000).map((_, i) => i % 251)
    sendMessageToPlugin.mockResolvedValue({ success: true, payload: { bytes } })
    const { payload } = await runPanelTrial({ op: 'panel-export' })
    expect(payload.size).toBe(70000)
    expect(Buffer.from(payload.base64, 'base64').equals(Buffer.from(bytes))).toBe(true)
  })
})
