// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { request } from 'node:http'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const DIR = resolve(__dirname, '../srs-factory')
const SECRET = 'sk-test-0123456789abcdef'
const hasPython = spawnSync('python3', ['--version']).status === 0
let state
const env = () => ({ ...process.env, SRS_FACTORY_STATE: state, SRS_FACTORY_LOGS: join(state, 'logs'), PYTHONDONTWRITEBYTECODE: '1' })
const py = (...args) => execFileSync('python3', args, { cwd: DIR, env: env(), encoding: 'utf8' })
const status = () => JSON.parse(py('status.py', '--json'))

describe.skipIf(!hasPython)('SRS Factory scripts', () => {
  beforeEach(() => {
    state = mkdtempSync(join(tmpdir(), 'srs-factory-'))
    copyFileSync(join(DIR, 'progress.example.json'), join(state, 'progress.json'))
  })
  afterEach(() => rmSync(state, { recursive: true, force: true }))

  it('counts a part as finished only when it is merged, done, switched off or left out', () => {
    py('update.py', '0.1', 'coding', '--note', 'Working')
    expect(status()).toMatchObject({ finished: 0, total: 3, stages: [{ state: 'running' }, { state: 'waiting' }] })
    py('update.py', '0.1', 'merged', '--pr', '12')
    expect(status()).toMatchObject({ finished: 1, stages: [{ state: 'finished', finished: 1 }, { state: 'waiting' }] })
  })

  it('adds up money and lists blocked items', () => {
    py('update.py', '--spend', '0.25')
    py('update.py', '--spend', '0.5')
    py('update.py', '--block', 'No credit')
    expect(status()).toMatchObject({ spent: 0.75, blocked: ['No credit'] })
  })

  it('refuses an unknown part or status and leaves the state as it was', () => {
    const before = readFileSync(join(state, 'progress.json'), 'utf8')
    expect(() => execFileSync('python3', ['update.py', '9.9', 'done'], { cwd: DIR, env: env(), stdio: 'pipe' })).toThrow()
    expect(() => execFileSync('python3', ['update.py', '0.1', 'nearly'], { cwd: DIR, env: env(), stdio: 'pipe' })).toThrow()
    expect(readFileSync(join(state, 'progress.json'), 'utf8')).toBe(before)
  })

  it('keeps what the owner has to decide until it is removed', () => {
    const part = () => status().stages[0].parts[0]
    py('update.py', '0.1', 'switched-off', '--owner', 'Check the labels')
    expect(part()).toMatchObject({ id: '0.1', owner: 'Check the labels' })
    py('update.py', '0.1', '--note', 'Ready')
    expect(part().owner).toBe('Check the labels')
    py('update.py', '0.1', '--owner', '')
    expect(part().owner).toBeUndefined()
    expect(() => execFileSync('python3', ['update.py', '--owner', 'x'], { cwd: DIR, env: env(), stdio: 'pipe' })).toThrow()
  })

  it('shows agent steps without commands, outputs or keys', () => {
    const dir = join(state, 'logs/session/subagents')
    mkdirSync(dir, { recursive: true })
    const at = new Date().toISOString()
    const line = (type, content) => JSON.stringify({ type, timestamp: at, message: { content } })
    writeFileSync(join(dir, 'agent-a1.meta.json'), JSON.stringify({ description: 'Code part 1.1', model: 'sonnet' }))
    writeFileSync(join(dir, 'agent-a1.jsonl'), [
      line('assistant', [{ type: 'text', text: `Using ${SECRET} now` }]),
      line('assistant', [{ type: 'tool_use', name: 'Bash', input: { command: 'cat private-file' } }]),
      line('user', [{ type: 'tool_result', content: 'private output' }]),
      line('assistant', [{ type: 'tool_use', name: 'Bash', input: { command: 'cat private-file' } }]),
    ].join('\n') + '\n')
    const out = py('-c', 'import json,logs;print(json.dumps(logs.collect()))')
    expect(out).not.toMatch(/private|0123456789/)
    expect(JSON.parse(out).agents).toMatchObject([{ name: 'Code part 1.1', active: true }])
    expect(JSON.parse(out).events.map((e) => e.x)).toEqual(expect.arrayContaining(['Using [key] now', 'Ran 2 commands']))
  })

  it.each(['AIzaSyA1234567890abcdef', 'glpat-abcdef123456', 'xoxb-1234567890-abc', 'OPENAI_API_KEY=abcdef123456', 'eyJhbGciOiJI.eyJzdWIiOiIx.c2lnbmF0'])('hides %s', (secret) => {
    expect(py('-c', 'import sys,logs;print(logs.clean(sys.argv[1]))', `a ${secret} b`).trim()).toBe('a [key] b')
  })

  it('leaves normal words alone', () => {
    const words = 'task-breakdown, risk-assessment and token counts'
    expect(py('-c', 'import sys,logs;print(logs.clean(sys.argv[1]))', words).trim()).toBe(words)
  })

  it('keeps other agents when one has a broken description file or a half-written line', () => {
    const dir = join(state, 'logs/session/subagents')
    mkdirSync(dir, { recursive: true })
    const ok = JSON.stringify({ type: 'assistant', timestamp: new Date().toISOString(), message: { content: [null, { type: 'text', text: null }, { type: 'text', text: 'Hello' }] } })
    writeFileSync(join(dir, 'agent-a1.meta.json'), '{broken')
    writeFileSync(join(dir, 'agent-a1.jsonl'), ok + '\n')
    writeFileSync(join(dir, 'agent-a2.meta.json'), '{"description":"Plan"}')
    writeFileSync(join(dir, 'agent-a2.jsonl'), ok + '\n{"type":"assis')
    const out = JSON.parse(py('-c', 'import json,logs;print(json.dumps(logs.collect()))'))
    expect(out.agents.map((a) => a.name).sort()).toEqual(['Agent', 'Plan'])
    expect(out.events).toHaveLength(2)
  })

  it('stops the clock when every part is finished, and accepts a stage without parts', () => {
    const file = join(state, 'progress.json')
    const j = JSON.parse(readFileSync(file, 'utf8'))
    j.stages.push({ id: '9', name: 'Empty', hours: 1 })
    writeFileSync(file, JSON.stringify(j))
    expect(status().stages[2]).toMatchObject({ state: 'waiting', total: 0 })
    j.stages.pop()
    j.parts.forEach((p) => Object.assign(p, { status: 'done', started: '2026-01-31T09:00', updated: '2026-01-31T11:00', finished: '2026-01-31T11:00' }))
    writeFileSync(file, JSON.stringify(j))
    expect(status()).toMatchObject({ running: '2 h 00 min', eta_ms: new Date('2026-01-31T11:00').getTime() })
  })

  it('refuses a spend that is not a number, and keeps the total when many update at once', async () => {
    expect(() => execFileSync('python3', ['update.py', '--spend', 'nan'], { cwd: DIR, env: env(), stdio: 'pipe' })).toThrow()
    await Promise.all(Array.from({ length: 10 }, () => new Promise((done) => spawn('python3', ['update.py', '--spend', '0.5'], { cwd: DIR, env: env() }).on('close', done))))
    expect(status().spent).toBe(5)
  })

  it('serves the page only on this computer and only under its own address', async () => {
    const port = 20000 + (process.pid % 20000)
    const server = spawn('python3', ['server.py'], { cwd: DIR, env: { ...env(), SRS_FACTORY_PORT: String(port) } })
    const get = (path, host) => new Promise((ok, no) => request({ host: '127.0.0.1', port, path, headers: { Host: host } }, (r) => { r.resume(); ok(r.statusCode) }).on('error', no).end())
    try {
      await expect.poll(() => get('/', `localhost:${port}`).catch(() => 0), { timeout: 4000 }).toBe(200)
      expect(await get('/data', `localhost:${port}`)).toBe(200)
      expect(await get('/logs', `localhost:${port}`)).toBe(200)
      expect(await get('/off', `localhost:${port}`)).toBe(200)
      expect(await get('/off-data', `localhost:${port}`)).toBe(200)
      expect(await get('/done', `localhost:${port}`)).toBe(200)
      expect(await get('/done-data', `localhost:${port}`)).toBe(200)
      expect(await get('/off-data', 'evil.example')).toBe(403)
      expect(await get('/shots/../progress.json', `localhost:${port}`)).toBe(404)
      expect(await get('/progress.json', `localhost:${port}`)).toBe(404)
      expect(await get('/logs', 'evil.example')).toBe(403)
      expect(readFileSync(join(DIR, 'server.py'), 'utf8')).toContain("('127.0.0.1',PORT)")
    } finally {
      server.kill()
    }
  })

  it('lists every part that is off, with its explanation if there is one', () => {
    py('update.py', '0.1', 'switched-off', '--note', 'Known fault')
    const list = () => JSON.parse(py('-c', 'import json,off;print(json.dumps(off.collect()))'))
    expect(list()).toMatchObject([{ id: '0.1', status: 'switched-off', note: 'Known fault' }])
    writeFileSync(join(state, 'off.json'), JSON.stringify({ 0.1: { title: 'Faster', status: 'merged' }, 9.9: { title: 'Unknown' } }))
    expect(list()).toMatchObject([{ id: '0.1', title: 'Faster', status: 'switched-off' }])
    py('update.py', '0.1', 'merged')
    expect(list()).toEqual([])
  })

  it('tells the page for parts that are off whether the repair worked', () => {
    const list = () => JSON.parse(py('-c', 'import json,off;print(json.dumps(off.collect()))'))
    py('update.py', '0.1', 'switched-off')
    py('update.py', '0.1', '--repair', '1.1')
    expect(list()).toMatchObject([{ id: '0.1', result: { ok: false, note: 'Repair in 1.1' } }])
    py('update.py', '1.1', 'merged')
    expect(list()).toMatchObject([{ id: '0.1', result: { ok: true, label: 'Repaired in 1.1' } }])
  })

  it('links a part that is off to its repair part', () => {
    py('update.py', '0.1', 'switched-off')
    const other = JSON.parse(readFileSync(join(state, 'progress.json'), 'utf8')).parts[1].id
    for (const wrong of ['0.1', '9.9']) expect(spawnSync('python3', ['update.py', '0.1', '--repair', wrong], { cwd: DIR, env: env() }).status).not.toBe(0)
    py('update.py', '0.1', '--repair', other)
    expect(JSON.parse(py('-c', 'import json,off;print(json.dumps(off.collect()))'))).toMatchObject([{ id: '0.1', repair: other }])
    expect(status().stages[0].parts[0]).toMatchObject({ status: 'switched-off', repair: other })
  })

  it('shows a part that is off as finished but not working, until its repair works', () => {
    py('update.py', '0.1', 'switched-off', '--pr', '7')
    py('update.py', '0.1', '--repair', '1.1')
    const results = () => status().stages.flatMap((s) => s.parts.map((p) => p.result))
    const before = status()
    expect(before).toMatchObject({ finished: 1, successful: 0, not_working: 1, stages: [{ finished: 1, not_working: 1 }, { not_working: 0 }] })
    expect(results()).toEqual([{ ok: false, label: 'Not working', note: 'Repair in 1.1' }, null, null])
    const text = py('status.py')
    expect(text).toContain('Finished 1 of 3 parts: 0 successful, 1 not working.')
    expect(text).toContain('| 1 of 1 (1 not working) |')
    expect(text).toContain('**1 of 3 (1 not working)**')
    expect(text).toContain('0.1 Prepare the test build: not working (switched off, repair in 1.1)')
    py('update.py', '1.1', 'coding')
    expect(py('status.py')).toContain('1.1 SRS-1 step 1: coding')
    py('update.py', '1.1', 'merged')
    expect(results()[0]).toEqual({ ok: true, label: 'Repaired in 1.1', note: '' })
    expect(status()).toMatchObject({ finished: 2, successful: 2, not_working: 0, stages: [{ finished: 1, not_working: 0 }, { not_working: 0 }] })
    expect(py('status.py')).toContain('Finished 2 of 3 parts, all successful.')
    expect(py('status.py')).toContain('0.1 Prepare the test build: repaired in 1.1')
  })

  it('follows a chain of repairs, and stops at a cycle or an unknown part', () => {
    const file = join(state, 'progress.json')
    const run = (...parts) => {
      const j = JSON.parse(readFileSync(join(DIR, 'progress.example.json'), 'utf8'))
      j.parts.forEach((p, i) => Object.assign(p, { updated: '2026-01-31T10:00' }, parts[i]))
      writeFileSync(file, JSON.stringify(j))
      return status().stages[0].parts[0].result
    }
    const off = (repair) => ({ status: 'switched-off', repair })
    expect(run(off('1.1'), off('1.2'), { status: 'done' })).toMatchObject({ ok: true, label: 'Repaired in 1.2' })
    expect(run(off('1.1'), off('1.2'), { status: 'review' })).toMatchObject({ ok: false, note: 'Repair in 1.2' })
    expect(run(off('1.1'), { status: 'left-out' })).toMatchObject({ ok: false, note: 'Repair 1.1 is not working either' })
    expect(run(off('1.1'), off('0.1'))).toMatchObject({ ok: false, note: 'Repair 1.1 is not working either' })
    expect(run(off('9.9'))).toEqual({ ok: false, label: 'Not working', note: '' })
    expect(py('status.py')).toContain('0.1 Prepare the test build: not working (switched off)')
  })

  it('counts nothing as successful or not working before a part is finished', () => {
    expect(status()).toMatchObject({ finished: 0, successful: 0, not_working: 0 })
    expect(py('status.py')).toContain('Finished 0 of 3 parts.')
  })

  const progress = () => JSON.parse(readFileSync(join(state, 'progress.json'), 'utf8'))
  const rounds = (id = '0.1') => progress().parts.find((p) => p.id === id).rounds

  it('adds a repair round only when a part goes back to coding from review, checks or the Penpot test', () => {
    py('update.py', '0.1', 'planning')
    expect(rounds()).toBe(0)
    py('update.py', '0.1', 'coding')
    py('update.py', '0.1', 'coding')
    py('update.py', '0.1', '--note', 'Still coding')
    expect(rounds()).toBe(0)
    for (const [i, from] of ['review', 'checks', 'penpot-test'].entries()) {
      py('update.py', '0.1', from)
      py('update.py', '0.1', 'coding')
      expect(rounds()).toBe(i + 1)
    }
  })

  it('does not guess the repair rounds of a part that nobody counted', () => {
    py('update.py', '0.1', 'merged')
    py('update.py', '1.1', '--note', 'Later')
    expect([rounds('0.1'), rounds('1.1')]).toEqual([undefined, undefined])
    const j = progress()
    Object.assign(j.parts[1], { status: 'review', started: '2026-01-31T09:00', updated: '2026-01-31T09:00' })
    writeFileSync(join(state, 'progress.json'), JSON.stringify(j))
    py('update.py', '1.1', 'coding')
    py('update.py', '1.1', 'waiting')
    py('update.py', '1.1', 'coding')
    expect(rounds('1.1')).toBeUndefined()
    expect(status().stages[1].parts[0].rounds).toBeNull()
  })

  it('treats rounds that are null like rounds that are missing', () => {
    const file = join(state, 'progress.json')
    const j = progress()
    Object.assign(j.parts[0], { status: 'review', started: '2026-01-31T09:00', updated: '2026-01-31T09:00', rounds: null })
    j.parts[1].rounds = null
    writeFileSync(file, JSON.stringify(j))
    py('update.py', '0.1', 'coding')
    py('update.py', '1.1', 'planning')
    expect([rounds('0.1'), rounds('1.1')]).toEqual([null, 0])
    expect(progress().parts[0].status).toBe('coding')
  })

  it('marks 3 repair rounds as above the limit, and not 2', () => {
    py('update.py', '0.1', 'review', '--rounds', '2')
    py('update.py', '1.1', 'review', '--rounds', '3')
    const text = py('status.py')
    expect(text).toContain('0.1 Prepare the test build: review, 2 repair rounds |')
    expect(text).toContain('1.1 SRS-1 step 1: review, 3 repair rounds (limit 2)')
    expect(text).toContain('More than 2 repair rounds: 1.1 (3)\n')
  })

  it('sets the repair rounds by hand, and counts on from there', () => {
    py('update.py', '0.1', '--rounds', '4')
    expect(rounds()).toBe(4)
    py('update.py', '0.1', 'review')
    py('update.py', '0.1', 'coding', '--rounds', '1')
    expect(rounds()).toBe(1)
    py('update.py', '0.1', 'checks')
    py('update.py', '0.1', 'coding')
    expect(rounds()).toBe(2)
    const before = readFileSync(join(state, 'progress.json'), 'utf8')
    const refused = (...args) => spawnSync('python3', ['update.py', ...args], { cwd: DIR, env: env(), encoding: 'utf8' })
    for (const wrong of ['-1', '1.5', 'two']) expect(refused('0.1', '--rounds', wrong).stderr).toMatch(/rounds/)
    expect(refused('--rounds', '1').stderr).toContain('need a part')
    expect(readFileSync(join(state, 'progress.json'), 'utf8')).toBe(before)
  })

  it('shows the repair rounds, and names the parts above the limit', () => {
    expect(py('status.py')).toContain('More than 2 repair rounds: none')
    py('update.py', '0.1', 'coding', '--rounds', '1')
    py('update.py', '1.1', 'review', '--rounds', '6')
    const text = py('status.py')
    expect(text).toContain('0.1 Prepare the test build: coding, 1 repair round |')
    expect(text).toContain('1.1 SRS-1 step 1: review, 6 repair rounds (limit 2)')
    expect(text).toContain('More than 2 repair rounds: 1.1 (6)\n')
    expect(status()).toMatchObject({ rounds_limit: 2, stages: [{ parts: [{ rounds: 1 }] }, { parts: [{ rounds: 6 }, { rounds: null }] }] })
    py('update.py', '0.1', 'switched-off')
    expect(py('status.py')).toContain('not working (switched off), 1 repair round |')
  })

  it('loses no repair round when many parts are updated at once', async () => {
    const ids = ['0.1', '1.1', '1.2']
    for (const id of ids) py('update.py', id, 'review')
    const later = (...args) => new Promise((done) => spawn('python3', ['update.py', ...args], { cwd: DIR, env: env() }).on('close', done))
    await Promise.all([later('0.1', 'coding'), later('1.1', 'coding'), later('1.2', '--rounds', '5'), later('--spend', '0.5')])
    expect(ids.map((id) => rounds(id))).toEqual([1, 1, 5])
    expect(status().spent).toBe(0.5)
  })

  it('lists every finished part, with its text if there is one', () => {
    const list = () => JSON.parse(py('-c', 'import json,off;print(json.dumps(off.finished()))'))
    expect(list()).toMatchObject({ groups: [], parts: [] })
    py('update.py', '0.1', 'merged', '--note', 'Ready')
    writeFileSync(join(state, 'done.json'), JSON.stringify({ groups: [{ id: 'new' }], parts: { 0.1: { title: 'Search', group: 'new' }, 9.9: { title: 'Unknown' } } }))
    expect(list()).toMatchObject({ groups: [{ id: 'new' }], parts: [{ id: '0.1', title: 'Search', group: 'new', note: 'Ready' }] })
    py('update.py', '0.1', 'switched-off')
    expect(list().parts).toEqual([])
  })

  it('names finished parts without a text, until a valid text is saved', () => {
    const file = join(state, 'text.json')
    const save = (text) => {
      writeFileSync(file, JSON.stringify(text))
      return spawnSync('python3', ['update.py', '0.1', '--text', file], { cwd: DIR, env: env(), encoding: 'utf8' })
    }
    writeFileSync(join(state, 'done.json'), JSON.stringify({ groups: [{ id: 'new' }], parts: { 9.9: { title: 'Other' } } }))
    const text = { title: 'Search', group: 'new', result: 'Finds things' }
    expect(save(text).stderr).toContain('not finished')
    expect(py('update.py', '0.1', 'merged')).toContain('Not described yet: 0.1')
    expect(py('status.py')).toContain('not described on /done or /off: 0.1')
    const before = readFileSync(join(state, 'done.json'), 'utf8')
    for (const wrong of [{ ...text, result: '' }, { ...text, group: 'x' }, { ...text, pictures: [{ image: 'none.png' }] }, []]) expect(save(wrong).status).not.toBe(0)
    expect(readFileSync(join(state, 'done.json'), 'utf8')).toBe(before)
    expect(save(text).stdout).not.toContain('Not described')
    expect(JSON.parse(readFileSync(join(state, 'done.json'), 'utf8')).parts).toEqual({ 9.9: { title: 'Other' }, 0.1: text })
    expect(py('update.py', '0.1', 'switched-off')).toContain('Not described yet: 0.1')
    expect(save({ title: 'Search', why: 'Slow' }).stdout).not.toContain('Not described')
  })

  it('serves only pictures that an explanation names, from the picture folder', () => {
    mkdirSync(join(state, 'shots'))
    for (const n of ['shots/a.png', 'shots/b.png', 'secret.png', 'shots/c.txt']) writeFileSync(join(state, n), n)
    writeFileSync(join(state, 'off.json'), JSON.stringify({ 0.1: { pictures: [{ before: 'a.png' }, { image: '../secret.png' }, { image: 'c.txt' }] } }))
    const get = (n) => spawnSync('python3', ['-c', 'import sys,off;print(off.picture(sys.argv[1]).decode())', n], { cwd: DIR, env: env(), encoding: 'utf8' })
    expect(get('a.png').stdout.trim()).toBe('shots/a.png')
    writeFileSync(join(state, 'done.json'), JSON.stringify({ parts: { 0.1: { pictures: [{ image: 'd.png' }] } } }))
    writeFileSync(join(state, 'shots/d.png'), 'd')
    expect(get('d.png').stdout.trim()).toBe('d')
    for (const n of ['b.png', '../secret.png', 'c.txt', 'missing.png']) expect(get(n).status).not.toBe(0)
  })

  it.each([['Orchestrate stages 0 and 1', 'orchestrator'], ['Plan part 1.1', 'plan'], ['Code part 1.2', 'code'], ['Fix review findings', 'code'], ['Review the test build', 'review'], ['Trial U-3 in Penpot', 'trial'], ['Test SRS-24 in Penpot', 'test'], ['List open Penpot checks', 'test'], ['Look around', 'other']])('puts "%s" in the %s block', (name, role) => {
    expect(py('-c', 'import sys,logs;print(logs.role(sys.argv[1]))', name).trim()).toBe(role)
  })

  it('counts a quiet orchestrator as active while its agent works, and not after it finished', () => {
    const dir = join(state, 'logs/session/subagents')
    mkdirSync(dir, { recursive: true })
    const j = JSON.parse(readFileSync(join(state, 'progress.json'), 'utf8'))
    j.started = '2026-01-01T09:00'
    writeFileSync(join(state, 'progress.json'), JSON.stringify(j))
    const line = (ms, content) => JSON.stringify({ type: 'assistant', timestamp: new Date(Date.now() - ms).toISOString(), message: { content } }) + '\n'
    const say = [{ type: 'text', text: 'Hi' }]
    writeFileSync(join(dir, 'agent-o.meta.json'), '{"description":"Orchestrate stage 1"}')
    writeFileSync(join(dir, 'agent-o.jsonl'), line(3600e3, say))
    writeFileSync(join(dir, 'agent-c.meta.json'), '{"description":"Code part 1","parentAgentId":"o"}')
    writeFileSync(join(dir, 'agent-c.jsonl'), line(1000, say))
    const active = () => Object.fromEntries(JSON.parse(py('-c', 'import json,logs;print(json.dumps(logs.collect()))')).agents.map((a) => [a.id, a.active]))
    expect(active()).toEqual({ o: true, c: true })
    writeFileSync(join(dir, 'agent-c.jsonl'), line(1000, [{ type: 'tool_use', name: 'SubagentHandback', input: {} }]))
    expect(active()).toEqual({ o: false, c: false })
  })

  it('brings the estimated finish forward when a part finishes, and pushes it back when the run is slow', () => {
    const at = (h) => new Date(Date.now() - h * 3600e3 - new Date().getTimezoneOffset() * 60e3).toISOString().slice(0, 16)
    const run = (hoursAgo, done) => {
      const j = JSON.parse(readFileSync(join(DIR, 'progress.example.json'), 'utf8'))
      j.started = at(hoursAgo)
      j.parts.forEach((p, i) => { if (i < done) Object.assign(p, { status: 'done', started: at(hoursAgo), updated: at(0), finished: at(0) }) })
      writeFileSync(join(state, 'progress.json'), JSON.stringify(j))
      return status()
    }
    const [none, one, slow] = [run(1, 0), run(1, 1), run(6, 1)]
    expect(one.eta_ms).toBeLessThan(none.eta_ms)
    expect(one.pace).toBeCloseTo(1, 1)
    expect(slow.pace).toBeGreaterThan(2)
    expect(slow.eta_ms).toBeGreaterThan(one.eta_ms)
  })
})
