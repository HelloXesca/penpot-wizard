import { describe, it, expect, vi } from 'vitest'
import { createCommandChannel } from '../commandChannel.js'

const mkRes = (obj) => (obj === null ? { status: 204, text: async () => '' } : { status: 200, text: async () => JSON.stringify(obj) })

function setup(commands, handlerOver = {}) {
  const queue = [...commands]
  const posts = []
  const fetchFn = vi.fn(async (url, opts) => {
    if (url === '/__e2e/command') return mkRes(queue.length ? queue.shift() : null)
    posts.push(JSON.parse(opts.body))
    return { status: 200 }
  })
  const rows = []
  const handlers = {
    runGroups: vi.fn(async (label, groups, { onRow }) => {
      for (let i = 0; i < 12; i++) {
        const r = { id: `r${i}`, ac: 'AC-1', name: 'n', status: 'PASS', ms: 1, detail: '' }
        rows.push(r)
        onRow(r, rows)
      }
      return rows
    }),
    listCorpus: () => ({ adversarial: ['a'], escape: [{ name: 'e', category: 'globals', hazard: null, bypass: true }] }),
    checkIdsForName: (n) => (n === 'whileTrue' ? ['AC13-whileTrue'] : []),
    cleanup: vi.fn(async () => ({ removed: 2, viaMessages: 0, left: 0 })),
    adhoc: vi.fn(async () => ({ success: true, result: 3 })),
    snapshot: () => rows,
    summarize: (r) => ({ total: r.length }),
    formatText: (r) => `T${r.length}`,
    ...handlerOver,
  }
  return { ch: createCommandChannel({ handlers, fetchFn }), posts, handlers }
}

describe('E2E command channel', () => {
  it('does nothing on 204', async () => {
    const { ch, posts } = setup([])
    await ch.poll()
    expect(posts).toEqual([])
  })

  it('runs a group command once, posts a partial batch and the final result', async () => {
    const cmd = { id: 'c1', action: 'run-corpus' }
    const { ch, posts, handlers } = setup([cmd, cmd])
    await ch.poll()
    await ch.poll()
    expect(handlers.runGroups).toHaveBeenCalledTimes(1)
    expect(handlers.runGroups.mock.calls[0][1]).toEqual(['corpus'])
    expect(posts[0].partial).toBe(true)
    expect(posts[0].rows).toHaveLength(10)
    const last = posts[posts.length - 1]
    expect(last).toMatchObject({ commandId: 'c1', summary: { total: 12 }, text: 'T12' })
    expect(last.rows).toHaveLength(12)
    expect(Object.keys(last.rows[0]).sort()).toEqual(['ac', 'detail', 'id', 'ms', 'name', 'status'])
  })

  it('handles cleanup, adhoc and ping', async () => {
    const { ch, posts, handlers } = setup([
      { id: 1, action: 'cleanup' },
      { id: 2, action: 'adhoc', args: { code: 'return 3', engine: 'quickjs', onError: 'rollback' } },
      { id: 3, action: 'ping' },
    ])
    await ch.poll(); await ch.poll(); await ch.poll()
    expect(posts[0]).toEqual({ commandId: 1, cleanup: { removed: 2, viaMessages: 0, left: 0 } })
    expect(handlers.adhoc).toHaveBeenCalledWith({ code: 'return 3', engine: 'quickjs', onError: 'rollback' })
    expect(posts[1]).toEqual({ commandId: 2, adhoc: { success: true, result: 3 } })
    expect(posts[2]).toMatchObject({ commandId: 3, text: 'T0' })
  })

  it('lists the corpus and runs one script with a pre-flight progress message', async () => {
    const { ch, posts, handlers } = setup([{ id: 'l', action: 'list-corpus' }, { id: 'o', action: 'run-one', args: { name: 'whileTrue' } }, { id: 'n', action: 'run-one', args: { name: 'zzz' } }], {
      runGroups: vi.fn(async (label, groups, { onRow, only }) => {
        const row = { id: only[0], ac: 'AC-13', name: 'x', status: 'RUN', ms: 0, detail: '' }
        await onRow(row, [row])
        const done = { ...row, status: 'PASS', ms: 5 }
        await onRow(done, [done])
        return [done]
      }),
    })
    await ch.poll(); await ch.poll(); await ch.poll()
    expect(posts[0]).toMatchObject({ commandId: 'l', corpus: { adversarial: ['a'] } })
    expect(posts[1]).toEqual({ commandId: 'o', progress: { id: 'AC13-whileTrue' } })
    expect(handlers.runGroups.mock.calls[0][2].only).toEqual(['AC13-whileTrue'])
    expect(posts[2]).toMatchObject({ commandId: 'o', summary: { total: 1 } })
    expect(posts[3]).toEqual({ commandId: 'n', error: { message: 'no corpus script named zzz' } })
  })

  it('reports unknown actions and busy handlers as errors', async () => {
    const { ch, posts } = setup([{ id: 'a', action: 'nope' }, { id: 'b', action: 'cleanup' }], { cleanup: async () => null })
    await ch.poll(); await ch.poll()
    expect(posts[0]).toEqual({ commandId: 'a', error: { message: 'unknown action nope' } })
    expect(posts[1]).toEqual({ commandId: 'b', error: { message: 'busy' } })
  })

  it('survives a failing fetch', async () => {
    const ch = createCommandChannel({ handlers: {}, fetchFn: async () => { throw new Error('down') } })
    await expect(ch.poll()).resolves.toBeUndefined()
  })
})

describe('SRS-23 T-1: command channel', () => {
  const channel = (action, posts, runGroups) => createCommandChannel({
    handlers: { runGroups, summarize: () => ({}), formatText: () => '' },
    fetchFn: async (url, options) => {
      if (url.endsWith('command')) return { status: 200, text: async () => JSON.stringify({ id: action, action }) }
      posts.push(JSON.parse(options.body))
      return {}
    },
  })

  it('SRS-23 T-1: a waiting check posts its instruction as progress.say', async () => {
    const posts = []
    await channel('run-srs23-signals', posts, async (_label, _groups, { onRow }) => {
      await onRow({ id: 'A', status: 'RUN', detail: '' }, [])
      await onRow({ id: 'A', status: 'RUN', detail: 'press the key' }, [])
      return []
    }).poll()
    expect(posts[0]).toEqual({ commandId: 'run-srs23-signals', progress: { id: 'A' } })
    expect(posts[1]).toEqual({ commandId: 'run-srs23-signals', progress: { id: 'A', say: 'press the key' } })
  })

  it.each(['signals', 'reads', 'person-local', 'person-remote', 'lib-watch', 'lib-writer', 'search'])('SRS-23 T-1: run-srs23-%s runs its one group', async (name) => {
    let groups
    await channel(`run-srs23-${name}`, [], async (_label, g) => { groups = g; return [] }).poll()
    expect(groups).toEqual([`srs23-${name}`])
  })

  it('SRS-34 AC-1: agent-run passes the speed prompt and nothing else from the command', async () => {
    const agentRun = vi.fn(async () => ({ ok: true }))
    const { ch } = setup([{ id: 's', action: 'agent-run', args: { speed: 'A', clean: true, prompt: 'other', agentId: 'planner' } }], { agentRun })
    await ch.poll()
    const sent = agentRun.mock.calls[0][0]
    expect(sent).toMatchObject({ speed: 'A', clean: true })
    expect(sent).not.toHaveProperty('prompt')
    expect(sent).not.toHaveProperty('agentId')
  })

  it('SRS-34 AC-1: speed-summary returns compact JSON with the medians', async () => {
    const speedSummary = () => ({ A: { n: 1, median: { totalMs: 5 } } })
    const { ch, posts } = setup([{ id: 'm', action: 'speed-summary' }, { id: 'c', action: 'speed-clear' }], { speedSummary, speedClear: () => 2 })
    await ch.poll(); await ch.poll()
    expect(posts).toEqual([{ commandId: 'm', speed: { A: { n: 1, median: { totalMs: 5 } } } }, { commandId: 'c', cleared: 2 }])
  })

  it('SRS-34 AC-1: speed-spike runs one free check and returns its reply', async () => {
    const speedSpike = vi.fn(async () => ({ count: 0 }))
    const { ch, posts } = setup([{ id: 'k', action: 'speed-spike', args: { step: 'watch' } }], { speedSpike })
    await ch.poll()
    expect(speedSpike).toHaveBeenCalledWith('watch')
    expect(posts).toEqual([{ commandId: 'k', spike: { count: 0 } }])
  })

  it('SRS-25 T-1: a trial step is passed on, and a command for another file is left alone', async () => {
    const trial = vi.fn(async () => ({ success: true }))
    const fileId = async () => 'mine'
    const cmds = [
      { id: 'a', action: 'trial', file: 'other', args: { op: 'file' } },
      { id: 'b', action: 'trial', file: 'mine', args: { op: 'file' } },
    ]
    const { ch, posts } = setup(cmds, { trial, fileId })
    await ch.poll()
    expect(posts).toEqual([])
    await ch.poll()
    expect(trial).toHaveBeenCalledExactlyOnceWith({ op: 'file' })
    expect(posts).toEqual([{ commandId: 'b', trial: { success: true } }])
  })
})
