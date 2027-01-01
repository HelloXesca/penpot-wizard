// SRS-37 U-8, the spike (FR-10.2): the order of raw shapes drawn after an api call that was not awaited.
import { describe, it, expect, afterEach, vi } from 'vitest'
import { z } from 'zod'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { createScriptRunner } from '../scriptRunner'
import { prepareScript } from '@/codeMode/prepareScript'
import { scriptableTools } from '@/assets/tools/scriptableTools'
import { resetTurnState } from '@/plugin/api10/turnState'
import { createGuardedPenpot, createLedger } from '../guardedPenpot'

// as in the plugin bundle: a tool's message is handled in the same realm
// eslint-disable-next-line no-restricted-syntax -- a test, never in the bundle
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

const rect = (name) => `api.createRectangle({ name: '${name}', parentId: board.id, x: 0, y: 0, width: 10, height: 10 })`
const overlapping = {
  'calls awaited together': [`
    ${raw('r0')}
    await Promise.all([${rect('a')}, ${rect('b')}, ${rect('c')}]);
    ${raw('r1')}
    ${raw('r2')}
  `, ['r0', 'a', 'b', 'c', 'r1', 'r2']],
  'two calls open at once': [`
    ${raw('r0')}
    const p = ${rect('a')};
    ${raw('r1')}
    const q = ${rect('b')};
    ${raw('r2')}
    await p;
    ${raw('r3')}
    await q;
    ${raw('r4')}
  `, ['r0', 'a', 'r1', 'b', 'r2', 'r3', 'r4']],
  'a call that fails while another is open': [`
    ${raw('r0')}
    const p = ${rect('a')};
    const q = api.createRectangle({ width: 'x' }).catch(() => 0);
    ${raw('r1')}
    await q;
    ${raw('r2')}
    await p;
    ${raw('r3')}
    await ${rect('c')};
    ${raw('r4')}
  `, ['r0', 'a', 'r1', 'r2', 'r3', 'c', 'r4']],
}

describe('SRS-37 U-8: calls that overlap', () => {
  it.each(Object.keys(overlapping))('%s: the order is that of the code', async (name) => {
    const [body, expected] = overlapping[name]
    expect(await order(`const board = penpot.createBoard(); board.name = 'Card';${body}`)).toEqual(expected)
  })
})

describe('SRS-37 U-8: writing children, also while a call holds the order flag false', () => {
  /**
   * As measured in Penpot (3 of 3 each, 2027-01-01, no call running): `children` is read in the order of the flag,
   * bottom first in a script, and written top first. `kids` holds the layers bottom first.
   */
  function board(callRunning) {
    let kids = ['a', 'b', 'c'].map((name) => ({ name }))
    const flags = { naturalChildOrdering: !callRunning }
    const real = {
      get children() { return flags.naturalChildOrdering ? [...kids] : [...kids].reverse() },
      set children(v) { kids = [...v].reverse() },
    }
    const guard = { checkNow() {}, state: () => ({}) }
    const guarded = createGuardedPenpot({ flags, board: real }, { guard, ledger: createLedger() })
    return { guarded, names: () => kids.map((k) => k.name) }
  }

  // a call that is not awaited must not change what a script's write does, whatever Penpot does with it
  it.each([['no call running', false], ['a call running', true]])('with %s, writing back what was read reverses the layers', (_w, running) => {
    const { guarded, names } = board(running)
    // eslint-disable-next-line no-self-assign -- the setter is what is tested
    guarded.board.children = guarded.board.children
    expect(names()).toEqual(['c', 'b', 'a'])
  })

  it.each([['no call running', false], ['a call running', true]])('with %s, writing children.reverse() changes nothing', (_w, running) => {
    const { guarded, names } = board(running)
    guarded.board.children = guarded.board.children.reverse()
    expect(names()).toEqual(['a', 'b', 'c'])
  })
})
