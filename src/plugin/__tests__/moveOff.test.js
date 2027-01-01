// SRS-25 §9.4: the stub of the users' plugin.js answers as the real handlers do while relocation is switched off
import { describe, it, expect, afterEach } from 'vitest'
import * as off from '../moveOff.js'
import { moveHandlers } from '../moveHandlers.js'
import { lockPart } from '../moveLockFile.js'
import { moveFile } from './moveFixtures.js'
import { setRelocationBuilt } from '../../utils/relocationSwitch.js'
import { ClientQueryType as T } from '../../types/types.js'

afterEach(() => { delete globalThis.penpot })

describe('SRS-25 §9.4 the move messages without the move code', () => {
  it('SRS-25 §9.4: the same messages, gates and answers as with the switch off', async () => {
    setRelocationBuilt(false)
    moveFile()
    const ctx = { turn: () => ({ active: false }) }
    expect(Object.keys(off.moveHandlers)).toEqual(Object.keys(moveHandlers))
    for (const [type, { run, gate }] of Object.entries(moveHandlers)) {
      expect(off.moveHandlers[type].gate, type).toEqual(gate)
      const payload = type === T.MOVE_END ? { runId: 'move-1', clear: true } : { runId: 'move-1', id: 'x', units: [] }
      expect(await off.moveHandlers[type].run(payload, ctx), type).toEqual(await run(payload, ctx))
    }
    expect(off.moveRunning()).toBe(false)
    expect(off.lockPart({})).toEqual(lockPart({}))
  })
})
