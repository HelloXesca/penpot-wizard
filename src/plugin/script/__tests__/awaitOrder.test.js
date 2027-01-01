// SRS-37 U-8, the spike (FR-10.2): the order of raw shapes drawn after an api call that was not awaited.
import { describe, it, expect, afterEach, vi } from 'vitest'
import { z } from 'zod'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { createScriptRunner } from '../scriptRunner'
import { prepareScript } from '@/codeMode/prepareScript'
import { scriptableTools } from '@/assets/tools/scriptableTools'
import { resetTurnState } from '@/plugin/api10/turnState'

// as in the plugin bundle: a tool's message is handled in the same realm
vi.mock('@/utils/pluginUtils', () => import('@/plugin/inRealmPluginUtils'))
afterEach(() => { delete globalThis.penpot })

// the ids of the stand-in are not UUIDs
const tools = scriptableTools.map((t) => (t.id === 'create-rectangle' ? { ...t, inputSchema: t.inputSchema.extend({ parentId: z.string() }) } : t))

const raw = (name) => `{ const s = penpot.createEllipse(); s.name = '${name}'; board.appendChild(s); }`
const script = (wait) => `
  const board = penpot.createBoard(); board.name = 'Card';
  ${raw('first')}
  const made = api.createRectangle({ name: 'back', parentId: board.id, x: 0, y: 0, width: 10, height: 10 });
  ${wait ? 'await made;' : ''}
  ${raw('second')}
  ${raw('third')}
  await made;
  ${raw('after')}
`

/** The board's layers, bottom first. */
async function order(code) {
  const fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
  const runner = createScriptRunner({ tools, caps: { evaluator: 'function' } })
  const reply = await runner.handleScriptRun({ runId: 'r', source: prepareScript(code).source })
  expect(reply.payload.error).toBeUndefined()
  fake.penpot.flags.naturalChildOrdering = true
  const board = fake.penpot.currentPage.root.children.find((s) => s.name === 'Card')
  return board.children.map((s) => s.name)
}

describe('SRS-37 U-8: a call without await, then raw shapes', () => {
  it('with await the shapes are stacked in the order they were made', async () => {
    expect(await order(script(true))).toEqual(['first', 'back', 'second', 'third', 'after'])
  })

  // the api facade holds flags.naturalChildOrdering false until the call ends: a raw appendChild that ran
  // meanwhile put its shape at the back ('third', 'second', 'first', 'back', 'after' before the repair)
  it('without await the order is the same', async () => {
    expect(await order(script(false))).toEqual(['first', 'back', 'second', 'third', 'after'])
  })
})
