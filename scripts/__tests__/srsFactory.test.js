// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { request } from 'node:http'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { JSDOM } from 'jsdom'

const DIR = resolve(__dirname, '../srs-factory')
const SECRET = 'sk-test-0123456789abcdef'
const hasPython = spawnSync('python3', ['--version']).status === 0
let state
const env = () => ({ ...process.env, SRS_FACTORY_STATE: state, SRS_FACTORY_LOGS: join(state, 'logs'), SRS_FACTORY_POSTS: join(state, 'posts'), PYTHONDONTWRITEBYTECODE: '1' })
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
    py('update.py', '0.1', 'switched-off', '--pr', '7', '--spike', '1.2')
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

  const set = (id, ...args) => py('update.py', id, ...args, '--by', 'reviewer')
  const part = (id = '0.1') => status().stages.flatMap((s) => s.parts).find((p) => p.id === id)

  it('marks more than 3 big repairs as over the limit, not 3, and never small ones', () => {
    set('0.1', 'review', '--rounds', '12', '--small', '9', '--big', '3')
    set('1.1', 'review', '--rounds', '4', '--big', '4')
    const text = py('status.py')
    expect(text).toContain('0.1 Prepare the test build: review, 12 repairs (9 small, 3 big) |')
    expect(text).toContain('1.1 SRS-1 step 1: review, 4 repairs (4 big, over the limit of 3)')
    expect(text).toContain('More than 3 big repairs: 1.1 (4)\n')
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
    expect(py('status.py')).toContain('More than 3 big repairs: none')
    py('update.py', '0.1', 'coding', '--rounds', '1')
    py('update.py', '1.1', 'review', '--rounds', '6')
    const text = py('status.py')
    expect(text).toContain('0.1 Prepare the test build: coding, 1 repair (kind not recorded) |')
    expect(text).toContain('1.1 SRS-1 step 1: review, 6 repairs (kind not recorded)')
    expect(text).toContain('More than 3 big repairs: none\n')
    expect(text).toContain('Running parts with a repair of a kind not recorded: 0.1 (1), 1.1 (6)\n')
    expect(status()).toMatchObject({ big_limit: 3, stages: [{ parts: [{ rounds: 1, small: 0, big: 0, no_kind: 1 }] }, { parts: [{ rounds: 6, no_kind: 6 }, { rounds: null, no_kind: null }] }] })
    expect(status()).not.toHaveProperty('rounds_limit')
    py('update.py', '0.1', 'switched-off', '--spike', '1.2')
    expect(py('status.py')).toContain('not working (switched off), 1 repair (kind not recorded) |')
    expect(py('status.py')).toContain('not recorded: 1.1 (6)\n')
  })

  it('loses no repair round when many parts are updated at once', async () => {
    const ids = ['0.1', '1.1', '1.2']
    for (const id of ids) py('update.py', id, 'review')
    const later = (...args) => new Promise((done) => spawn('python3', ['update.py', ...args], { cwd: DIR, env: env() }).on('close', done))
    await Promise.all([later('0.1', 'coding'), later('1.1', 'coding'), later('1.2', '--rounds', '5'), later('--spend', '0.5')])
    expect(ids.map((id) => rounds(id))).toEqual([1, 1, 5])
    expect(status().spent).toBe(0.5)
  })

  const run = (...args) => spawnSync('python3', ['update.py', ...args], { cwd: DIR, env: env(), encoding: 'utf8' })
  const saved = () => readFileSync(join(state, 'progress.json'), 'utf8')
  const back = (id, ...args) => {
    py('update.py', id, 'review')
    return py('update.py', id, 'coding', ...args)
  }
  const patch = (id, fields) => {
    const j = progress()
    Object.assign(j.parts.find((p) => p.id === id), fields)
    writeFileSync(join(state, 'progress.json'), JSON.stringify(j))
  }

  it('counts a repair and its kind together when the part goes back to coding', () => {
    py('update.py', '0.1', 'coding')
    expect(back('0.1', '--kind', 'small', '--by', 'reviewer')).toContain('0.1: small repair 1 recorded (small repairs have no limit).')
    expect(back('0.1', '--kind', 'big', '--by', 'tester')).toContain('0.1: big repair 1 of 3 recorded.')
    expect(part()).toMatchObject({ rounds: 2, small: 1, big: 1, no_kind: 0 })
  })

  it('takes the kind of a repair only from the reviewer or the tester, and changes nothing otherwise', () => {
    py('update.py', '0.1', 'coding')
    py('update.py', '0.1', 'review')
    const before = saved()
    const refused = (...args) => {
      const r = run('0.1', 'coding', ...args)
      expect(r.status).not.toBe(0)
      expect(saved()).toBe(before)
      return r.stderr
    }
    expect(refused('--kind', 'big')).toContain('need --by reviewer or --by tester')
    expect(refused('--big', '1')).toContain('need --by reviewer or --by tester')
    expect(refused('--kind', 'big', '--by', 'coder')).toContain('The coder never decides the kind of a repair.')
    expect(refused('--kind', 'big', '--by', 'me')).toContain('--by must be reviewer or tester')
    expect(refused('--by', 'tester')).toContain('--by needs --kind')
    expect(refused('--kind', 'huge', '--by', 'tester')).toContain('invalid choice')
    expect(refused('--kind', 'big', '--rounds', '2', '--by', 'tester')).toContain('counts one repair')
    expect(refused('--small', '-1', '--by', 'tester')).toContain('0 or more')
    expect(run('--kind', 'big', '--by', 'tester').stderr).toContain('need a part')
  })

  it('gives a kind to a repair that was counted without one', () => {
    py('update.py', '0.1', 'coding')
    const out = back('0.1')
    expect(out).toContain('0.1: repair counted, kind not recorded.')
    expect(out).toContain('update.py 0.1 --kind small|big --by reviewer|tester')
    expect(part().no_kind).toBe(1)
    set('0.1', '--kind', 'small')
    expect(part()).toMatchObject({ rounds: 1, small: 1, big: 0, no_kind: 0 })
    const before = saved()
    expect(run('0.1', '--kind', 'big', '--by', 'tester').stderr).toContain('has no repair without a kind')
    expect(saved()).toBe(before)
  })

  it('records the kind on a part that nobody counted, without guessing its total', () => {
    patch('0.1', { status: 'review', started: '2026-01-31T09:00', updated: '2026-01-31T09:00' })
    expect(py('update.py', '0.1', 'coding')).toContain('0.1: this repair is not counted, because nobody counted this part.')
    set('0.1', '--kind', 'big')
    expect(rounds()).toBeUndefined()
    expect(part()).toMatchObject({ big: 1, no_kind: null })
    expect(py('status.py')).toContain(', 1 big recorded, earlier repairs not counted')
  })

  it('refuses a kind for a part that has had no repair', () => {
    const refused = (why, ...args) => {
      const before = saved()
      expect(run(...args, '--kind', 'big', '--by', 'tester').stderr).toContain(why)
      expect(saved()).toBe(before)
    }
    refused('is waiting: it has no repair yet', '0.1')
    refused('has no repair without a kind', '0.1', 'coding')
    py('update.py', '0.1', 'planning')
    refused('has no repair without a kind', '0.1', 'coding')
    expect(progress().parts[0].status).toBe('planning')
  })

  it('keeps the total at least as high as small plus big', () => {
    py('update.py', '0.1', 'coding', '--rounds', '1')
    const before = saved()
    expect(run('0.1', '--big', '2', '--by', 'tester').stderr).toContain('do not add up')
    expect(saved()).toBe(before)
    set('0.1', '--rounds', '3', '--small', '1', '--big', '2')
    expect(part()).toMatchObject({ rounds: 3, small: 1, big: 2, no_kind: 0 })
    expect(run('0.1', '--rounds', '2').stderr).toContain('do not add up')
    patch('0.1', { rounds: 1 })
    expect(part().no_kind).toBe(0)
    py('update.py', '0.1', '--note', 'Still editable')
    expect(part().note).toBe('Still editable')
  })

  it('warns at the third big repair, and shows a fourth as over the limit', () => {
    py('update.py', '0.1', 'coding')
    const big = () => back('0.1', '--kind', 'big', '--by', 'reviewer')
    big()
    expect(big()).toContain('big repair 2 of 3 recorded.')
    expect(big()).toContain('This is the last big repair.')
    expect(py('status.py')).toContain('More than 3 big repairs: none')
    expect(big()).toContain('big repair 4 recorded. That is over the limit of 3')
    expect(part().big).toBe(4)
    expect(py('status.py')).toContain('More than 3 big repairs: 0.1 (4)')
  })

  it('plans no second spike for a repair part at the limit', () => {
    py('update.py', '0.1', 'switched-off', '--repair', '1.1', '--spike', '1.2')
    py('update.py', '1.1', 'coding')
    const big = () => back('1.1', '--kind', 'big', '--by', 'reviewer')
    big()
    big()
    for (const out of [big(), big()]) {
      expect(out).toContain('This problem already has its spike, so add no second one: the product owner decides (update.py PART --owner TEXT).')
      expect(out).not.toContain('adds a spike')
    }
  })

  it('counts the move too when a number is set on the way back to coding', () => {
    py('update.py', '0.1', 'coding')
    back('0.1', '--big', '2', '--small', '0', '--by', 'reviewer', '--rounds', '2')
    back('0.1', '--big', '2', '--by', 'reviewer')
    expect(part()).toMatchObject({ rounds: 3, big: 2 })
  })

  it('loses no kind when many repairs are recorded at once', async () => {
    py('update.py', '0.1', 'coding', '--rounds', '6')
    const later = (kind) => new Promise((done) => spawn('python3', ['update.py', '0.1', '--kind', kind, '--by', 'tester'], { cwd: DIR, env: env() }).on('close', done))
    await Promise.all(['small', 'big', 'small', 'big', 'small', 'small'].map(later))
    expect(part()).toMatchObject({ rounds: 6, small: 4, big: 2, no_kind: 0 })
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

  it('sends a named video with its type, whole or in the part that is asked for', async () => {
    const port = 20000 + ((process.pid + 1) % 20000)
    mkdirSync(join(state, 'shots/done'), { recursive: true })
    for (const n of ['shots/done/v.mp4', 'shots/a.png', 'shots/other.mp4']) writeFileSync(join(state, n), '0123456789')
    writeFileSync(join(state, 'done.json'), JSON.stringify({ parts: { 0.1: { pictures: [{ image: 'done/v.mp4' }, { image: 'a.png' }] } } }))
    const server = spawn('python3', ['server.py'], { cwd: DIR, env: { ...env(), SRS_FACTORY_PORT: String(port) } })
    const get = (path, range) => new Promise((ok, no) => request({ host: '127.0.0.1', port, path, headers: { Host: `localhost:${port}`, ...(range && { Range: range }) } }, (r) => {
      let body = ''
      r.on('data', (d) => { body += d }).on('end', () => ok({ status: r.statusCode, body, type: r.headers['content-type'], range: r.headers['content-range'], headers: r.headers }))
    }).on('error', no).end())
    try {
      await expect.poll(() => get('/').then((r) => r.status, () => 0), { timeout: 4000 }).toBe(200)
      const whole = await get('/shots/done/v.mp4')
      expect(whole).toMatchObject({ status: 200, body: '0123456789', type: 'video/mp4' })
      expect(whole.headers).toMatchObject({ 'accept-ranges': 'bytes', 'content-length': '10' })
      expect(whole.headers['content-security-policy']).toContain("media-src 'self'")
      expect((await get('/shots/a.png')).type).toBe('image/png')
      for (const [range, body, sent] of [['bytes=0-1', '01', '0-1'], ['bytes=7-', '789', '7-9'], ['bytes=-3', '789', '7-9'], ['bytes=8-99', '89', '8-9']]) {
        expect(await get('/shots/done/v.mp4', range)).toMatchObject({ status: 206, body, type: 'video/mp4', range: `bytes ${sent}/10` })
      }
      for (const range of ['bytes=10-', 'bytes=-0']) expect(await get('/shots/done/v.mp4', range)).toMatchObject({ status: 416, body: '', range: 'bytes */10' })
      for (const range of ['bytes=5-2', 'bytes=0-1,3-4', 'bytes=-', `bytes=${'9'.repeat(5000)}-`]) expect(await get('/shots/done/v.mp4', range)).toMatchObject({ status: 200, body: '0123456789' })
      expect((await get('/shots/other.mp4', 'bytes=0-1')).status).toBe(404)
    } finally {
      server.kill()
    }
  })

  it('sends the whole video to a reader that pauses for longer than a request may take', async () => {
    const port = 20000 + ((process.pid + 2) % 20000)
    const size = 32 * 1024 * 1024
    mkdirSync(join(state, 'shots'))
    writeFileSync(join(state, 'shots/big.mp4'), Buffer.alloc(size, 'v'))
    writeFileSync(join(state, 'done.json'), JSON.stringify({ parts: { 0.1: { pictures: [{ image: 'big.mp4' }] } } }))
    const server = spawn('python3', ['server.py'], { cwd: DIR, env: { ...env(), SRS_FACTORY_PORT: String(port) } })
    const get = (path, onResponse) => new Promise((ok, no) => request({ host: '127.0.0.1', port, path, headers: { Host: `localhost:${port}` } }, (r) => onResponse(r, ok, no)).on('error', no).end())
    try {
      await expect.poll(() => get('/', (r, ok) => { r.resume(); ok(r.statusCode) }).catch(() => 0), { timeout: 4000 }).toBe(200)
      const got = await get('/shots/big.mp4', (r, ok, no) => {
        let length = 0
        r.on('data', (d) => { length += d.length }).on('end', () => ok(length)).on('error', no).on('aborted', () => ok(length))
        r.pause()
        setTimeout(() => r.resume(), 12000)
      })
      expect(got).toBe(size)
    } finally {
      server.kill()
    }
  }, 30000)

  it('names finished parts without a text, until a valid text is saved', () => {
    const file = join(state, 'text.json')
    mkdirSync(join(state, 'shots'))
    writeFileSync(join(state, 'shots/v.mp4'), 'v')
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
    for (const wrong of [{ ...text, result: '' }, { ...text, group: 'x' }, { ...text, pictures: [{ image: 'none.png' }] }, { ...text, pictures: [{ image: 'none.mp4' }] }, { ...text, pictures: [{ before: 'v.mp4' }] }, []]) expect(save(wrong).status).not.toBe(0)
    expect(readFileSync(join(state, 'done.json'), 'utf8')).toBe(before)
    expect(save(text).stdout).not.toContain('Not described')
    expect(JSON.parse(readFileSync(join(state, 'done.json'), 'utf8')).parts).toEqual({ 9.9: { title: 'Other' }, 0.1: text })
    expect(save({ ...text, pictures: [{ image: 'v.mp4' }] }).status).toBe(0)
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

  const byId = (id) => progress().parts.find((p) => p.id === id)
  const noSpike = () => status().no_spike

  it('adds a spike for a part that is switched off, in its stage and with more hours for it', () => {
    const hours = () => progress().stages.find((s) => s.id === '1').hours
    patch('1.1', { lane: 'A' })
    const before = hours()
    expect(py('update.py', '1.1', 'switched-off')).toContain('1.1: spike 1.3 created. The orchestrator starts it next.')
    expect(byId('1.3')).toEqual({ id: '1.3', stage: '1', lane: 'A', name: 'Spike: why SRS-1 step 1 is off', status: 'waiting', updated: null, pr: null, note: '', is_spike: true })
    expect(progress().parts.map((p) => p.id)).toEqual(['0.1', '1.1', '1.2', '1.3'])
    expect(byId('1.1').spike).toBe('1.3')
    expect(hours()).toBe(Math.round((before * 3 / 2) * 1e4) / 1e4)
    expect(py('update.py', '0.1', 'left-out')).toContain('0.1: spike 0.2 created.')
    expect(progress().parts.map((p) => p.id)).toEqual(['0.1', '0.2', '1.1', '1.2', '1.3'])
    expect(noSpike()).toEqual([])
    expect(py('status.py')).toContain('Off without a spike: none')
  })

  it('links a spike that is named, and refuses one that is unknown or the part itself', () => {
    const before = saved()
    for (const wrong of ['9.9', '0.1', '']) {
      const r = run('0.1', 'switched-off', '--spike', wrong)
      expect(r.status).not.toBe(0)
      expect(r.stderr).toContain('unknown spike part')
    }
    expect(run('--spike', '1.1').stderr).toContain('need a part')
    expect(saved()).toBe(before)
    expect(py('update.py', '0.1', 'switched-off', '--spike', '1.2')).not.toContain('created')
    expect(byId('0.1').spike).toBe('1.2')
    expect(progress().parts).toHaveLength(3)
  })

  it('adds no second spike for one problem', () => {
    py('update.py', '0.1', 'switched-off', '--repair', '1.1')
    const count = () => progress().parts.length
    expect(count()).toBe(4)
    for (const to of ['switched-off', 'left-out']) py('update.py', '0.1', to)
    py('update.py', '0.1', 'coding')
    py('update.py', '0.1', 'switched-off')
    expect(count()).toBe(4)
    expect(py('update.py', '1.1', 'switched-off')).toContain('1.1: shares spike 0.2 with 0.1 (once per problem).')
    expect([byId('1.1').spike, count()]).toEqual(['0.2', 4])
    expect(py('update.py', '0.2', 'switched-off')).not.toContain('Off without a spike')
    expect([count(), noSpike()]).toEqual([4, []])
  })

  it('links the part that waits for a repair that goes off without a spike', () => {
    patch('0.1', { status: 'switched-off', repair: '1.1', started: '2026-01-31T09:00', updated: '2026-01-31T09:00' })
    expect(noSpike()).toEqual(['0.1'])
    expect(py('status.py')).toContain('Off without a spike: 0.1')
    expect(py('update.py', '--spend', '0')).toContain('Off without a spike: 0.1. Link one with: update.py PART --spike SPIKE_PART')
    py('update.py', '1.1', 'switched-off')
    expect([byId('0.1').spike, byId('1.1').spike, noSpike()]).toEqual(['1.3', '1.3', []])
  })

  it('leaves the file unchanged when the text of a part that goes off is wrong', () => {
    const before = saved()
    writeFileSync(join(state, 'text.json'), '{}')
    expect(run('0.1', 'switched-off', '--text', join(state, 'text.json')).status).not.toBe(0)
    expect(saved()).toBe(before)
  })

  it('gives two parts that are switched off at once their own spikes', async () => {
    const later = (id) => new Promise((done) => spawn('python3', ['update.py', id, 'switched-off'], { cwd: DIR, env: env() }).on('close', done))
    await Promise.all(['1.1', '1.2'].map(later))
    expect([byId('1.1').spike, byId('1.2').spike].sort()).toEqual(['1.3', '1.4'])
  })

  it('says at the limit whether a spike follows or the product owner decides', () => {
    py('update.py', '1.1', 'coding')
    for (let i = 0; i < 2; i++) back('1.1', '--kind', 'big', '--by', 'reviewer')
    expect(back('1.1', '--kind', 'big', '--by', 'reviewer')).toContain('update.py then adds a spike by itself; one repair part follows when the spike finds a solution.')
    py('update.py', '1.1', '--spike', '1.2')
    expect(back('1.1', '--kind', 'big', '--by', 'reviewer')).toContain('This problem already has its spike')
  })

  const offAt = { status: 'switched-off', started: '2026-01-31T09:00', updated: '2026-01-31T09:00' }
  const more = (...ids) => {
    const j = progress()
    for (const id of ids) j.parts.push({ ...j.parts[2], id })
    writeFileSync(join(state, 'progress.json'), JSON.stringify(j))
  }
  const refused = (why, ...args) => {
    const before = saved()
    const r = run(...args)
    expect(r.status).not.toBe(0)
    expect(r.stderr).toContain(why)
    expect(saved()).toBe(before)
  }

  it('refuses a part that is off as a spike, unless it is a spike already', () => {
    patch('1.2', offAt)
    refused('part 1.2 is off, so it cannot be the spike', '0.1', 'switched-off', '--spike', '1.2')
    py('update.py', '1.1', 'switched-off')
    py('update.py', '1.3', 'switched-off')
    py('update.py', '0.1', 'switched-off', '--spike', '1.3')
    expect(byId('0.1').spike).toBe('1.3')
  })

  it('gives a spike no spike, so that no links go in a circle', () => {
    py('update.py', '0.1', 'switched-off', '--spike', '1.1')
    refused('part 1.1 is a spike itself', '1.1', '--spike', '0.1')
    py('update.py', '1.2', 'switched-off')
    refused('part 1.3 is a spike itself', '1.3', '--spike', '1.1')
  })

  it('removes a spike that nobody started once no part names it, with its hours', () => {
    const hours = () => progress().stages.find((s) => s.id === '1').hours
    const before = hours()
    py('update.py', '1.1', 'switched-off')
    expect(py('update.py', '1.1', '--spike', '1.2')).toContain('1.1: spike 1.3 removed, no part needs it any more.')
    expect(byId('1.3')).toBeUndefined()
    expect(hours()).toBeCloseTo(before, 3)
  })

  it.each([
    ['another part names it as its spike', () => patch('0.1', { spike: '1.3' })],
    ['another part names it as its repair', () => patch('0.1', { repair: '1.3' })],
    ['it has started', () => patch('1.3', { started: '2026-01-31T09:00' })],
    ['it is not waiting', () => patch('1.3', { status: 'trial', updated: '2026-01-31T09:00' })],
    ['it is not marked as a spike', () => patch('1.3', { is_spike: false })],
  ])('keeps the old spike when %s', (_, change) => {
    py('update.py', '1.1', 'switched-off')
    change()
    expect(py('update.py', '1.1', '--spike', '1.2')).not.toContain('removed')
    expect(byId('1.3')).toBeDefined()
  })

  it('counts all parts that repair links connect as one problem', () => {
    more('1.4', '1.5')
    // 0.1 and 1.2 are both repaired by 1.1, which is repaired by 1.4.
    patch('0.1', { ...offAt, repair: '1.1' })
    patch('1.2', { ...offAt, repair: '1.1' })
    patch('1.1', { repair: '1.4' })
    py('update.py', '1.4', 'switched-off')
    const spike = byId('1.4').spike
    expect([byId('0.1').spike, byId('1.2').spike]).toEqual([spike, spike])
    expect(py('update.py', '1.1', 'switched-off')).toContain(`1.1: shares spike ${spike} with`)
    expect(progress().parts.filter((p) => p.is_spike)).toHaveLength(1)
    expect(status().stages.flatMap((s) => s.parts).filter((p) => p.had_spike).map((p) => p.id)).toEqual(['0.1', '1.1', '1.2', '1.4', spike])
  })

  it('finds the parts of a problem past cycles and unknown ids', () => {
    const code = 'import json,off;f=[{"id":"a","repair":"b"},{"id":"b","repair":"a"},{"id":"c","repair":"b"},{"id":"d","repair":"z"}];print(json.dumps([sorted(off.problem(p,f)) for p in f]))'
    expect(JSON.parse(py('-c', code))).toEqual([['a', 'b', 'c'], ['a', 'b', 'c'], ['a', 'b', 'c'], ['d']])
  })

  it('adds no spike for a part that goes off after its repair is merged', () => {
    py('update.py', '1.1', 'merged')
    expect(py('update.py', '0.1', 'switched-off', '--repair', '1.1')).not.toContain('created')
    expect(progress().parts).toHaveLength(3)
    expect(noSpike()).toEqual([])
  })

  it('counts a part that is on with known faults apart: finished, not off, with no spike, card or post to write', async () => {
    py('update.py', '0.1', 'switched-off')
    const spike = status().stages[0].parts.find((p) => p.id === '0.1').spike
    const out = py('update.py', '0.1', 'on-with-faults', '--pr', '12', '--note', 'Small fault')
    expect(out).not.toMatch(/Off without a spike|changelog post yet/)
    expect(out).toContain('Not described yet: 0.1')
    py('update.py', '1.1', 'on-with-faults')
    py('update.py', '1.2', 'merged')
    const now = status()
    expect(now).toMatchObject({ successful: 1, not_working: 0, with_faults: 2, no_spike: [] })
    expect(now.stages[0].parts[0]).toMatchObject({ status: 'on-with-faults', spike, pr: '12', result: { faults: true, label: 'On in develop, known faults' } })
    // 1.1 was never off, so it got no spike.
    expect(now.stages.flatMap((s) => s.parts).find((p) => p.id === '1.1').spike).toBeUndefined()
    const text = py('status.py')
    expect(text).toContain('1 successful, 2 on in develop with known faults.')
    expect(text).toContain('Finished but without a changelog post: 1.2\n')
    expect(text).toContain('Off or left out, but with a post: none')
    expect(text).toContain('not described on /done or /off: 0.1, 1.1, 1.2')
    expect(text).toContain('| 1 of 2 (1 on with known faults) |')
    expect(now.stages[0]).toMatchObject({ with_faults: 1 })
  })

  it('keeps the faults of a part that is on readable on /off, under their own heading', async () => {
    writeFileSync(join(state, 'off.json'), JSON.stringify({ '0.1': { title: 'Moves', why: 'Slow', happened: 'A copy moved' } }))
    py('update.py', '0.1', 'on-with-faults')
    // A part without a text: its note is not a fault.
    py('update.py', '1.1', 'on-with-faults', '--note', 'Switched on today')
    const data = JSON.parse(py('-c', 'import json,off;print(json.dumps(off.collect()))'))
    const dom = new JSDOM(readFileSync(join(DIR, 'off.html'), 'utf8'), {
      url: 'http://localhost/off',
      runScripts: 'dangerously',
      beforeParse(window) {
        window.fetch = async () => ({ ok: true, json: async () => data })
      },
    })
    const doc = dom.window.document
    await vi.waitFor(() => expect(doc.querySelector('#on')).not.toBeNull())
    expect(doc.querySelector('#on').textContent).toBe('On in develop, known faults')
    expect([...doc.querySelectorAll('#p0\\.1 dt')].map((d) => d.textContent)).toContain('Known faults')
    expect(doc.querySelector('#list').textContent).toContain('A copy moved')
    expect(doc.querySelector('#p1\\.1').textContent).toContain('No explanation has been written yet.')
    expect(doc.querySelector('#p1\\.1').textContent).not.toContain('Switched on today')
    expect(doc.querySelector('#list').textContent).toContain('No part is off or left out.')
    dom.window.close()
  })

  it('shows /done when a picture entry has only before and after', async () => {
    py('update.py', '0.1', 'merged')
    writeFileSync(join(state, 'done.json'), JSON.stringify({ groups: [{ id: 'new', title: 'New' }], parts: { 0.1: { title: 'Search', group: 'new', result: 'Finds', pictures: [{ before: 'a.png', after: 'b.png' }, { text: 'Clip', image: 'v.mp4' }] } } }))
    const data = JSON.parse(py('-c', 'import json,off;print(json.dumps(off.finished()))'))
    const dom = new JSDOM(readFileSync(join(DIR, 'done.html'), 'utf8'), {
      url: 'http://localhost/done',
      runScripts: 'dangerously',
      beforeParse(window) {
        window.fetch = async () => ({ ok: true, json: async () => data })
      },
    })
    await vi.waitFor(() => expect(dom.window.document.querySelector('video')?.getAttribute('aria-label')).toBe('Video: Clip'))
    dom.window.close()
  })

  describe('SRS Factory page', () => {
    let dom, intervals, activity, mine
    const $ = (selector) => dom.window.document.querySelector(selector)
    const all = (selector) => [...dom.window.document.querySelectorAll(selector)]
    const focused = () => dom.window.document.activeElement
    const refresh = async () => {
      mine = status()
      await dom.window.load()
      await dom.window.logs()
    }
    const open = async () => {
      mine = status()
      intervals = []
      dom = new JSDOM(readFileSync(join(DIR, 'index.html'), 'utf8'), {
        url: 'http://localhost/',
        runScripts: 'dangerously',
        beforeParse(window) {
          window.setInterval = (run) => intervals.push(run)
          const now = Date.now()
          window.Date.now = () => now
          window.Date.prototype.toLocaleTimeString = () => '12:00'
          window.Element.prototype.scrollIntoView = () => {}
          window.fetch = async (url) => ({ ok: true, json: async () => structuredClone(url === '/data' ? mine : activity) })
        },
      })
      await vi.waitFor(() => expect($('#stages').children.length).toBeGreaterThan(0))
      await vi.waitFor(() => expect($('#log').children.length).toBeGreaterThan(0))
    }
    const stage = (id) => $(`#stages details[data-k="${id}"]`)
    const row = (id) => dom.window.document.getElementById('r' + id)
    const edit = (change) => {
      const j = progress()
      change(j)
      writeFileSync(join(state, 'progress.json'), JSON.stringify(j))
    }
    const block = (name) => all('#dia g[data-k]').find((g) => g.getAttribute('data-k').endsWith(':' + name))
    const items = (name) => [...block(name).querySelectorAll('li')]

    beforeEach(() => {
      activity = { agents: [{ id: 'a', name: 'Code part 1', active: true, role: 'code' }], events: [{ a: 'a', k: 'say', x: 'first step', t: 1 }] }
    })
    afterEach(() => dom?.window.close())

    it('shows a part that is on with known faults in its own words, with a link to its faults', async () => {
      py('update.py', '0.1', 'on-with-faults')
      await open()
      expect(row('0.1').children[2].textContent).toBe('On in develop, known faultsKnown faults')
      expect(row('0.1').children[2].querySelector('a').getAttribute('href')).toBe('/off#p0.1')
      expect(row('0.1').children[3].textContent).toBe('On in develop, known faults')
      expect($('#res').textContent).toBe('0 successful, 1 on with known faults')
      expect(stage('0').querySelector('summary').textContent).toContain(', 1 on with known faults')
      expect(items('develop').map((l) => l.textContent)).toEqual(['0 parts finished', '1 with known faults'])
      expect(items('Off or left out').map((l) => l.textContent)).toEqual(['0 parts not working'])
      expect(block('develop').querySelector('a').getAttribute('href')).toBe('/off#on')
    })

    it('writes nothing when nothing changed', async () => {
      py('update.py', '0.1', 'coding', '--note', 'Working')
      py('update.py', '1.1', 'switched-off', '--pr', '3')
      await open()
      await refresh()
      const changes = []
      const watch = new dom.window.MutationObserver((list) => changes.push(...list))
      for (const root of ['main', 'aside', '#flow']) watch.observe($(root), { subtree: true, childList: true, characterData: true, attributes: true })
      await dom.window.load()
      await dom.window.logs()
      changes.push(...watch.takeRecords())
      expect(changes.map((c) => [c.type, c.target.nodeName, c.attributeName])).toEqual([])
    })

    it('keeps focus, selection and scroll when the data changes', async () => {
      py('update.py', '0.1', 'coding', '--note', 'Working')
      py('update.py', '1.1', 'switched-off')
      await open()
      const link = $('#r1\\.1 a[href="/off#p1.1"]')
      const cell = row('0.1').children[1]
      stage('1').open = true
      link.focus()
      dom.window.getSelection().selectAllChildren(cell)
      const wrap = stage('0').querySelector('.wrap')
      wrap.scrollLeft = 120
      $('#flow').scrollTop = 40
      layout()
      $('#log').scrollTop = 20
      py('update.py', '0.1', '--note', 'Changed')
      py('update.py', '1.1', '--note', 'Changed too')
      activity.events.unshift({ a: 'a', k: 'edit', x: 'second step', t: 2 })
      await refresh()
      expect(row('0.1').textContent).toContain('Changed')
      expect($('#log').textContent).toContain('second step')
      expect($('#r1\\.1 a[href="/off#p1.1"]')).toBe(link)
      expect(focused()).toBe(link)
      expect(dom.window.getSelection().toString()).toBe('Prepare the test build')
      expect(cell.contains(dom.window.getSelection().anchorNode)).toBe(true)
      expect(stage('0').querySelector('.wrap')).toBe(wrap)
      expect([wrap.scrollLeft, $('#flow').scrollTop, $('#log').scrollTop]).toEqual([120, 40, 70])
    })

    it('leaves stages as the user set them, and opens one only when it starts', async () => {
      py('update.py', '0.1', 'coding')
      await open()
      expect([stage('0').open, stage('1').open]).toEqual([true, false])
      stage('0').querySelector('summary').click()
      stage('1').querySelector('summary').click()
      py('update.py', '0.1', '--note', 'Changed')
      await refresh()
      expect([stage('0').open, stage('1').open]).toEqual([false, true])
      py('update.py', '1.1', 'merged')
      py('update.py', '1.2', 'merged')
      await refresh()
      expect(stage('1').className).toBe('finished')
      expect(stage('1').open).toBe(true)
    })

    it('opens an untouched stage when it starts, and leaves it open when it finishes', async () => {
      await open()
      expect(stage('1').open).toBe(false)
      py('update.py', '1.1', 'coding')
      await refresh()
      expect(stage('1').open).toBe(true)
      py('update.py', '1.1', 'merged')
      py('update.py', '1.2', 'merged')
      await refresh()
      expect(stage('1').open).toBe(true)
    })

    it('keeps the other rows when one comes or goes, and moves focus to what is left', async () => {
      py('update.py', '1.1', 'switched-off')
      py('update.py', '1.2', 'coding')
      await open()
      const [first, last] = [row('1.1'), row('1.2')]
      edit((j) => j.parts.splice(2, 0, { ...j.parts[2], id: '1.15', name: 'Between' }))
      await refresh()
      expect([row('1.1'), row('1.15').previousElementSibling, row('1.2')]).toEqual([first, first, last])

      row('1.1').querySelector('a[href="/off#p1.1"]').focus()
      py('update.py', '1.1', 'coding')
      await refresh()
      expect(focused()).toBe(first)

      row('1.15').focus()
      edit((j) => j.parts.splice(2, 1))
      await refresh()
      expect(row('1.2')).toBe(last)
      expect(focused()).toBe(stage('1').querySelector('summary'))
    })

    it('follows the plan link to the part that repairs now, not the one of an earlier refresh', async () => {
      py('update.py', '0.1', 'switched-off', '--repair', '1.1')
      await open()
      py('update.py', '0.1', '--repair', '1.2')
      await refresh()
      stage('1').open = false
      row('0.1').querySelector('a[href^="#r"]').click()
      expect(focused()).toBe(row('1.2'))
      expect(stage('1').open).toBe(true)
    })

    // jsdom has no layout: each log entry is 50 px high, one under the other.
    const layout = () => {
      const { window } = dom
      window.Element.prototype.getBoundingClientRect = function () {
        const entry = this.parentNode?.id === 'log'
        const top = entry ? [...this.parentNode.children].indexOf(this) * 50 - this.parentNode.scrollTop : 0
        return { top, bottom: top + (entry ? 50 : 300) }
      }
    }
    const entries = (from, to) => Array.from({ length: to - from }, (_, i) => ({ a: 'a', k: 'say', x: 'step ' + (to - 1 - i), t: to - 1 - i }))

    it('holds the reading position in a full activity log', async () => {
      activity.events = entries(0, 300)
      await open()
      layout()
      const log = $('#log')
      expect(log.children).toHaveLength(250)
      log.scrollTop = 1020
      const reading = log.children[20]
      activity.events = entries(0, 303)
      await dom.window.logs()
      expect(log.children).toHaveLength(250)
      expect(log.children[23]).toBe(reading)
      expect(log.scrollTop).toBe(1170)
      log.scrollTop = 8
      activity.events = entries(0, 306)
      await dom.window.logs()
      expect(log.scrollTop).toBe(8)
      expect(all('style').map((s) => s.textContent).join('')).toContain('#log{overflow-anchor:none;')
    })

    it('leaves an open agent list alone, and brings it up to date when it opens or closes', async () => {
      await open()
      const who = $('#who')
      who.value = 'a'
      who.focus()
      const options = [...who.options]
      activity.agents.push({ id: 'b', name: 'Plan part 1', active: false, role: 'plan' })
      await refresh()
      expect([...who.options]).toEqual(options)
      expect(who.options).toHaveLength(2)
      const event = (name, init) => who.dispatchEvent(new dom.window[init ? 'KeyboardEvent' : 'Event'](name, init))
      const more = async (id) => {
        activity.agents.push({ id, name: 'Agent ' + id, active: false, role: 'plan' })
        await dom.window.logs()
      }
      event('pointerdown')
      expect(who.options).toHaveLength(3)
      expect(who.options[1]).toBe(options[1])
      expect(who.value).toBe('a')
      await more('c')
      event('keydown', { key: 'Tab' })
      expect(who.options).toHaveLength(3)
      for (const [i, key] of [' ', 'Enter', 'ArrowDown'].entries()) {
        event('keydown', { key })
        expect(who.options).toHaveLength(4 + i)
        await more('k' + i)
      }
      event('change')
      expect(who.options).toHaveLength(7)
      await more('d')
      expect(who.options).toHaveLength(7)
      who.blur()
      expect(who.options).toHaveLength(8)
      expect(who.value).toBe('a')
      who.focus()
      activity.agents.shift()
      await dom.window.logs()
      expect(who.value).toBe('')
      event('pointerdown')
      expect([...who.options].map((o) => o.value)).not.toContain('a')
    })

    it('names every part in a block with its repair round, and marks only one over the limit', async () => {
      for (const id of ['0.1', '1.1', '1.2']) py('update.py', id, 'coding')
      set('0.1', '--rounds', '5', '--small', '1', '--big', '4')
      py('update.py', '1.1', '--rounds', '6')
      await open()
      const list = items('Code')
      expect(list.map((l) => l.querySelector('b').textContent)).toEqual(['0.1', '1.1', '1.2'])
      expect(list.map((l) => l.textContent)).toEqual([expect.stringContaining('repair round 5'), expect.stringContaining('repair round 6'), expect.stringContaining('no repair yet')])
      expect(list[0].querySelector('.ov svg')).not.toBeNull()
      expect(list[0].querySelector('.ov').textContent).toBe('Over the limit: 4 big repairs, limit 3')
      expect(list[1].querySelector('.ov')).toBeNull()
      expect(list.map((l) => l.className)).toEqual(['over', '', ''])
      expect(all('style').map((s) => s.textContent).join('')).toContain('#dia .bx li.over{color:var(--bad)}')
      expect(list[2].title).toBe('SRS-2 step 1')
      expect(Number($('#dia').getAttribute('viewBox').split(' ')[3])).toBeGreaterThan(750)
      expect($('#dia').classList.contains('tall')).toBe(true)
      expect(new Set(all('#dia [data-row="0"]').map((o) => o.getAttribute('height'))).size).toBe(1)
      const node = list[1]
      py('update.py', '0.1', '--note', 'Changed')
      await refresh()
      expect(items('Code')[1]).toBe(node)
    })

    it('shows the recorded kinds of a part whose earlier repairs nobody counted', async () => {
      edit((j) => {
        Object.assign(j.parts[0], { status: 'coding', started: '2026-01-31T09:00', updated: '2026-01-31T09:00', small: 1, big: 1 })
        Object.assign(j.parts[1], { status: 'coding', started: '2026-01-31T09:00', updated: '2026-01-31T09:00' })
      })
      await open()
      expect(items('Code').map((l) => l.textContent)).toEqual([expect.stringContaining('· repair round 2+'), expect.stringContaining('· repairs not counted')])
    })

    it('counts the parts that are not working, and those with a repair part', async () => {
      await open()
      expect(block('Off or left out').querySelector('a')).toBeNull()
      py('update.py', '0.1', 'switched-off')
      py('update.py', '1.1', 'left-out')
      await refresh()
      const lines = () => items('Off or left out').map((l) => l.textContent)
      expect(lines()).toEqual(['2 parts not working', '0 of 2 have a repair part'])
      const link = block('Off or left out').querySelector('a')
      link.focus()
      py('update.py', '0.1', '--repair', '1.2')
      await refresh()
      expect(lines()).toEqual(['2 parts not working', '1 of 2 has a repair part'])
      expect(block('Off or left out').querySelector('a')).toBe(link)
      expect(link.getAttribute('href')).toBe('/off')
      py('update.py', '1.1', '--repair', '1.2')
      py('update.py', '1.2', 'merged')
      await refresh()
      expect(lines()).toEqual(['0 parts not working', '2 parts repaired'])
      expect(block('Off or left out').querySelector('a')).toBe(link)
    })

    const spikeBlock = () => block('Spike: find out why')
    const spikeLines = () => items('Spike: find out why').map((l) => l.textContent)

    it('lists the spikes in their own block, and counts the parts that have one', async () => {
      await open()
      expect(spikeLines()).toEqual(['No part is off'])
      expect(spikeBlock().getAttribute('class')).toBe('')
      py('update.py', '0.1', 'switched-off')
      await refresh()
      expect(spikeLines()).toEqual(['0.2 · Waiting · for 0.1', '1 of 1 part that is off has a spike'])
      expect(items('Spike: find out why')[0].title).toBe('Spike: why Prepare the test build is off')
      expect(spikeBlock().querySelector('[data-row]').getAttribute('data-row')).toBe('3')
      const node = items('Spike: find out why')[0]
      py('update.py', '0.2', 'trial')
      await refresh()
      expect(items('Spike: find out why')[0]).toBe(node)
      expect(node.textContent).toBe('0.2 · Trial · for 0.1')
      expect(spikeBlock().getAttribute('class')).toBe('on')
      expect($('#dia .mv')).not.toBeNull()
      py('update.py', '0.2', 'done')
      py('update.py', '0.1', 'merged')
      await refresh()
      expect(spikeLines()).toEqual(['0.2 · Done · for 0.1', 'No part is off'])
    })

    it('lists a spike once for all the parts that share it', async () => {
      py('update.py', '0.1', 'switched-off')
      py('update.py', '1.1', 'switched-off', '--spike', '0.2')
      await open()
      expect(spikeLines()).toEqual(['0.2 · Waiting · for 0.1, 1.1', '2 of 2 parts that are off have a spike'])
      for (const id of ['0.1', '1.1']) expect(row(id).children[4].textContent).toContain('Spike: part 0.2, waiting')
    })

    it('does not say that no part is off when only a spike or a repaired part is', async () => {
      py('update.py', '0.1', 'switched-off')
      py('update.py', '0.2', 'switched-off')
      py('update.py', '0.1', 'merged')
      await open()
      expect(spikeLines()).toEqual(['0.2 · Switched off · for 0.1', 'No part needs a spike'])
    })

    it('warns about a part that is off without a spike, and links the spike in the table', async () => {
      patch('1.1', { status: 'switched-off', started: '2026-01-31T09:00', updated: '2026-01-31T09:00' })
      py('update.py', '0.1', 'switched-off')
      await open()
      expect(spikeLines()).toEqual(['0.2 · Waiting · for 0.1', '1 of 2 parts that are off has a spike', 'No spike yet: 1.1'])
      expect(spikeBlock().querySelector('.ov svg')).not.toBeNull()
      expect(row('1.1').children[4].querySelector('.s-bad').textContent).toBe('No spike yet')
      const link = row('0.1').children[4].querySelector('a')
      expect([link.getAttribute('href'), link.getAttribute('aria-label')]).toEqual(['#r0.2', 'Go to part 0.2: Spike: why Prepare the test build is off'])
      expect(row('0.1').children[4].textContent).toContain('Spike: part 0.2, waiting')
      link.focus()
      py('update.py', '0.1', '--note', 'Changed')
      await refresh()
      expect(focused()).toBe(link)
      py('update.py', '0.1', '--repair', '1.2')
      await refresh()
      expect(row('0.1').querySelector('a[href^="#r"]').getAttribute('href')).toBe('#r1.2')
      expect(focused()).toBe(link)
    })

    it('shows the repairs of each part in the table, with the limit of 3 big ones', async () => {
      edit((j) => {
        for (const id of ['2', '3', '4', '5', '6']) j.parts.push({ ...j.parts[2], id: '1.' + (Number(id) + 1) })
      })
      const fields = { status: 'coding', started: '2026-01-31T09:00', updated: '2026-01-31T09:00' }
      const given = {
        1.1: { ...fields },
        1.2: { ...fields, rounds: 0 },
        1.3: { ...fields, rounds: 9, small: 2, big: 3 },
        1.4: { ...fields, rounds: 4, big: 4 },
        1.5: { ...fields, rounds: 2 },
        1.6: { ...fields, big: 1 },
        1.7: { ...fields, status: 'merged', rounds: 3, big: 3 },
      }
      Object.assign(given, {
        1.1: { ...fields },
        0.1: { repair: '1.8', spike: '1.2' },
        1.8: { ...fields, rounds: 3, big: 3 },
      })
      edit((j) => {
        for (const [id, status] of [['1.8'], ['1.9', 'switched-off'], ['1.10', 'left-out'], ['1.11', 'done']]) {
          j.parts.push({ ...j.parts[2], id })
          if (status) given[id] = { ...fields, status, rounds: 3, big: 3 }
        }
        j.parts.forEach((p) => Object.assign(p, given[p.id]))
      })
      await open()
      const cell = (id) => [...row(id).children[5].childNodes].map((n) => n.textContent)
      const spare = 'If it still fails: off or left out, then a spike part and one repair part'
      expect(cell('0.1')).toEqual(['–'])
      expect(cell('1.8')).toEqual(['3', '3 big, limit 3', 'If it still fails: it stays off and you decide'])
      for (const id of ['1.9', '1.10', '1.11']) expect(cell(id)).toEqual(['3', '3 big, limit 3'])
      expect(cell('1.1')).toEqual(['Not counted'])
      expect(cell('1.2')).toEqual(['0'])
      expect(cell('1.3')).toEqual(['9', '2 small', '3 big, limit 3', '4 with kind not recorded', spare])
      expect(cell('1.4')).toEqual(['4', '4 big, over the limit of 3', spare])
      expect(row('1.4').children[5].querySelector('.s-bad svg')).not.toBeNull()
      expect(cell('1.5')).toEqual(['2', 'Kind not recorded'])
      expect(cell('1.6')).toEqual(['1 big, limit 3', 'Earlier repairs not counted'])
      expect(cell('1.7')).toEqual(['3', '3 big, limit 3'])
      expect(dom.window.document.documentElement.outerHTML).not.toMatch(/at most 2|limit 2\b|2 rounds/)
    })
  })

  // The examples of specs/lean/srs35/Srs35/Coverage.lean (SRS-35 FR-6, AC-8, AC-9).
  describe('changelog posts', () => {
    const file = () => join(state, 'progress.json')
    const run = (...args) => spawnSync('python3', ['update.py', ...args], { cwd: DIR, env: env(), encoding: 'utf8' })
    const write = (slugs, files = slugs) => {
      mkdirSync(join(state, 'posts'), { recursive: true })
      writeFileSync(join(state, 'posts/index.json'), JSON.stringify(slugs))
      for (const slug of files) writeFileSync(join(state, `posts/${slug}.json`), '{}')
    }
    const named = () => {
      const line = py('status.py').match(/^Finished but without a changelog post: (.*)$/m)[1]
      const said = run('--spend', '0').stdout.match(/^No changelog post yet: (.*?)\. Write/m)?.[1] ?? 'none'
      expect(said).toBe(line)
      return line
    }
    beforeEach(() => {
      const j = JSON.parse(readFileSync(file(), 'utf8'))
      const parts = [['1', 'merged', 'seven'], ['2', 'done'], ['3', 'switched-off'], ['4', 'coding']]
      j.parts = parts.map(([id, status, post]) => ({ ...j.parts[0], id, status, post, updated: '2026-01-31T10:00' }))
      writeFileSync(file(), JSON.stringify(j))
    })

    it('names exactly the finished parts without a post that exists', () => {
      expect(named()).toBe('1, 2')
      write(['seven', 'eight'])
      expect(named()).toBe('2')
      rmSync(join(state, 'posts'), { recursive: true })
      write(['eight'])
      expect(named()).toBe('1, 2')
    })

    it('records a post, and then names no part', () => {
      write(['seven', 'eight'])
      expect(run('2', '--post', 'eight').status).toBe(0)
      expect(named()).toBe('none')
      expect(JSON.parse(readFileSync(file(), 'utf8')).parts[1].post).toBe('eight')
    })

    it('refuses a post for a part that is not finished, a post that does not exist, and a post of another part', () => {
      write(['seven', 'eight', 'ten'], ['seven', 'eight'])
      const before = readFileSync(file(), 'utf8')
      for (const [part, slug] of [['3', 'eight'], ['4', 'eight'], ['2', 'nine'], ['2', 'seven'], ['2', 'ten']]) {
        expect(run(part, '--post', slug).status, `${part} ${slug}`).not.toBe(0)
        expect(readFileSync(file(), 'utf8')).toBe(before)
      }
    })

    it('records the post in the same call that merges the part', () => {
      write(['seven', 'eight'])
      expect(run('4', 'merged', '--post', 'eight').status).toBe(0)
      expect(JSON.parse(readFileSync(file(), 'utf8')).parts[3]).toMatchObject({ status: 'merged', post: 'eight' })
    })

    it('names a part that is off but still has a post', () => {
      const line = () => py('status.py').match(/^Off or left out, but with a post: (.*)$/m)[1]
      expect(line()).toBe('none')
      write(['seven', 'eight'])
      py('update.py', '1', 'switched-off')
      expect(line()).toBe('1')
    })

    it('refuses a post without a part', () => {
      write(['eight'])
      expect(run('--post', 'eight').status).not.toBe(0)
    })
  })
})
