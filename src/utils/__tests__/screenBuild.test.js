// SRS-34 FR-8: the pure parts of build-screens.
// @covers SRS-34 FR-8.3 FR-8.6 FR-8.7 FR-8.11
import { describe, it, expect } from 'vitest'
import {
  SKIPPED, createLimiter, drawerQuery, screenResult, summaryOf, BUILD_SCREENS_AGENT_IDS, getsBuildScreens,
} from '../screenBuild'
import { SWITCHES } from '../switches'
import { ruleById } from '../guardrailRules'

// seeded, so a failure repeats
const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
const tick = () => new Promise((r) => setTimeout(r))

describe('createLimiter', () => {
  it('AC-15: never more than max at once, in the order asked', async () => {
    const random = rng(7)
    for (let round = 0; round < 50; round += 1) {
      const max = 1 + Math.floor(random() * 4)
      const limiter = createLimiter(max)
      const started = []
      const running = []
      let peak = 0
      const all = Array.from({ length: 10 }, (_, i) => limiter.run(() => new Promise((end) => {
        started.push(i)
        running.push(end)
        peak = Math.max(peak, limiter.active())
        expect(running.length).toBeLessThanOrEqual(max)
      })))
      while (started.length < 10 || running.length) {
        await tick()
        const k = Math.floor(random() * running.length)
        if (running.length) running.splice(k, 1)[0]()
      }
      await Promise.all(all)
      expect(peak).toBeLessThanOrEqual(max)
      expect(started).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
      expect(limiter.active()).toBe(0)
    }
  })

  it('AC-16: nothing starts after abort, and the waiting ones are skipped', async () => {
    const limiter = createLimiter(1)
    const stop = new AbortController()
    const started = []
    let end
    const first = limiter.run(() => { started.push(1); return new Promise((r) => { end = r }) }, stop.signal)
    const second = limiter.run(() => started.push(2), stop.signal)
    await tick()
    expect(limiter.waiting()).toBe(1)
    stop.abort()
    expect(await second).toBe(SKIPPED)
    expect(limiter.waiting()).toBe(0)
    end('a')
    expect(await first).toBe('a')
    expect(await limiter.run(() => started.push(3), stop.signal)).toBe(SKIPPED)
    expect(started).toEqual([1])
    expect(limiter.active()).toBe(0)
  })

  it('AC-16: a place comes back when fn throws', async () => {
    const limiter = createLimiter(1)
    const bad = limiter.run(async () => { throw new Error('boom') })
    const next = limiter.run(async () => 'next')
    await expect(bad).rejects.toThrow('boom')
    expect(await next).toBe('next')
    expect(limiter.active()).toBe(0)
  })
})

describe('the Drawer message and the result', () => {
  const board = { id: 'b-2', name: '2 Tx', x: 450, y: 0, width: 390, height: 844 }

  it('FR-8.3: the style, its own content, its board id and the other names, not the other contents', () => {
    const q = drawerQuery({
      screen: { name: '2 Tx', width: 390, height: 844, content: 'seven rows' },
      board, style: 'dark, Inter', others: ['1 Home', '3 Send'],
    })
    expect(q.board).toEqual(board)
    expect(q.screen.content).toBe('seven rows')
    expect(q.style).toBe('dark, Inter')
    expect(q.otherScreens).toEqual(['1 Home', '3 Send'])
    expect(q.rules.join(' ')).toMatch(/Do not create another board/)
  })

  describe('SRS-34 AC-28: one review round', () => {
    const rules = drawerQuery({ screen: { name: 'a' }, board, style: '', others: [] }).rules
    const round = [
      'Review in one round only; this replaces the review step of your workflow. Run check-layout on your board, look at it once with render-preview, repair what is wrong in one script, then run check-layout again.',
      'Go on after that only while check-layout reports errors. Do not call beauty-check, look-at or dismiss-suggestion, and leave the suggestions that check-layout lists as they are.',
    ]

    it('FR-8.11: the two rules as measured, then the one exception, directly before the last rule', () => {
      expect(rules.slice(-4, -2)).toEqual(round)
      expect(rules.at(-2)).toMatch(/^One exception: /)
      expect(rules.at(-1)).toMatch(/^Do not ask questions\./)
    })

    it('FR-8.11: no polishing tools, and more work only while the layout check reports errors', () => {
      expect(rules.join(' ')).toContain('Do not call beauty-check, look-at or dismiss-suggestion')
      expect(rules.join(' ')).toContain('only while check-layout reports errors')
    })

    it('FR-8.11: an unlinked library colour is linked, on the own board only', () => {
      // the suggestion reaches a Drawer only while R-1 is sent by default
      expect(ruleById('R-1').defaults.warning.send).toBe(true)
      expect(rules.at(-2)).toContain('not linked to its library colour')
      expect(rules.at(-2)).toContain('api.replaceColor({ scope: { shapeIds: [your board id] }')
      expect(rules.at(-2)).toContain('Never call it without that scope')
    })

    it('FR-8.11: still 2 to 4 scripts for a screen, not one', () => {
      expect(rules.filter((r) => r.includes('2 to 4 for the screen'))).toHaveLength(1)
      expect(rules.join(' ')).not.toContain('one complete script')
    })
  })

  it('FR-8.7: one entry per screen, counted in the message', () => {
    const screens = [
      screenResult({ name: 'a', status: 'done', boardId: '1', layout: { errors: 0, warnings: 2 } }),
      screenResult({ name: 'b', status: 'failed', boardId: '2', reason: 'no' }),
    ]
    expect(summaryOf(screens)).toEqual({
      success: true,
      message: '1 of 2 screens built. 1 failed.',
      payload: { screens, emptyBoardsRemoved: 0 },
    })
    expect(screens[0]).not.toHaveProperty('reason')
    expect(screens[1]).toMatchObject({ layout: null, reason: 'no' })
  })

  it('FR-8.6: after Stop it is not a success, and no screen built at all is not either', () => {
    const done = screenResult({ name: 'a', status: 'done', boardId: '1' })
    const stopped = screenResult({ name: 'b', status: 'stopped' })
    expect(summaryOf([done, stopped], { userStopped: true })).toMatchObject({
      success: false, message: 'Stopped by the user. 1 of 2 screens built.',
    })
    expect(summaryOf([stopped, stopped]).success).toBe(false)
    const left = summaryOf([done], { emptyBoardsLeft: 2 })
    expect(left.payload.emptyBoardsLeft).toBe(2)
    expect(left.message).toBe('1 of 1 screens built. 2 empty boards were left on the page.')
  })

  it('FR-8.1: listed as its switch says; only the listed directors get the tool, never a leaf', () => {
    expect(BUILD_SCREENS_AGENT_IDS).toEqual(SWITCHES.buildScreens ? ['web-projects-director', 'penpot-wizard'] : [])
    const shipped = BUILD_SCREENS_AGENT_IDS.splice(0)
    expect(getsBuildScreens({ id: 'penpot-wizard' })).toBe(false)
    BUILD_SCREENS_AGENT_IDS.push('web-projects-director', 'penpot-wizard')
    try {
      expect(getsBuildScreens({ id: 'penpot-wizard' })).toBe(true)
      expect(getsBuildScreens({ id: 'web-projects-director' })).toBe(true)
      expect(getsBuildScreens({ id: 'drawer' })).toBe(false)
      expect(getsBuildScreens({ id: 'penpot-wizard', delegates: false })).toBe(false)
      expect(getsBuildScreens(undefined)).toBe(false)
    } finally {
      BUILD_SCREENS_AGENT_IDS.splice(0, Infinity, ...shipped)
    }
  })
})
