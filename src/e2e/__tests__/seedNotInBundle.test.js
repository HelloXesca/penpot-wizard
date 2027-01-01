// @vitest-environment node
import { describe, it, expect, afterAll } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { checkStartBundle } from '../../../scripts/checkStartBundle.js'

const SENTINEL = 'sk-test-sentinel-not-a-key'
const OR_SENTINEL = 'or-e2e-sentinel-not-a-key'
// Every variable the seed reads, so no build here can take a real key from an env file.
const E2E_ENV = {
  VITE_E2E_OPENAI_KEY: SENTINEL,
  VITE_E2E_OPENROUTER_KEY: OR_SENTINEL,
  VITE_E2E_PROVIDER: 'openrouter',
  VITE_E2E_MODEL: 'sentinel-shared-model',
  VITE_E2E_OPENAI_MODEL: 'sentinel-model',
  VITE_E2E_OPENROUTER_MODEL: 'sentinel-or-model',
  VITE_E2E_DECISION_MODEL: 'sentinel-decision-model',
  // off, whatever the shell has: only build:e2e:srs23 sets it
  VITE_E2E_SRS23: '',
}
const out = mkdtempSync(join(tmpdir(), 'pw-prod-build-'))

const walk = (d) =>
  readdirSync(d).flatMap((f) => {
    const p = join(d, f)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })

// SRS-23: the measurement harness and its plugin probe exist in e2e builds only
const SRS23_TOKENS = ['E2E_SRS23_', 'E2E-srs23-', 'srs23-signals', 'SIG-control-none', 'run-srs23-', 'e2e-instructions', 'DO THIS NOW', 'SEARCH-glob-read', 'srs23-search',
  // the trial steps that send provider requests (panelTrials.js, checkSteps.js) and the no-seed switch
  'e2e-trial-keep', 'panel-decide', 'panel-rag', 'check-background', 'panel-greeting', 'panel-summary', 'e2e-no-seed', 'panel-fix', 'panel-adjust', 'panel-conversations',
  // SRS-25 section 7.3: the panel's side of the log of a move
  'e2e-move-log', 'ds-move-diag', 'E2E_MOVE_NOW',
  // SRS-36 section 5: the driver of the tries
  'e2e-move-try']
const PLUGIN_TOKENS = ['E2E_SRS23_', 'E2E-srs23-', 'E2E_TRIALS', 'e2e-trials-record', 'E2E_MOVE_LOG', 'ds-move-log', 'ds-move-state', 'ds-move-kick', 'ds-move-save']

// SRS-34 FR-1.4: the recording of the speed runs exists in e2e builds only
// codeChars: a key of the script times. Function names are renamed by the minifier, so none is looked for
const SRS34_TOKENS = ['E2E_TRIALS', 'E2E_SRS34_', 'e2e_speed_runs', 'speed-summary', 'Nova Bank', 'codeChars']

const temps = [out]
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'pw-srs23-build-'))
  temps.push(dir)
  return dir
}
const textOf = (d) => walk(d).filter((f) => /\.(js|css|html|json|map)$/.test(f)).map((f) => readFileSync(f, 'utf8'))

const buildPlugin = (args = [], extraEnv = {}) => {
  const dir = tempDir()
  execFileSync('npx', ['vite', 'build', '-c', 'vite.config.plugin.js', ...args], {
    stdio: 'pipe',
    // as `npm run build` does: without vitest's NODE_ENV, so the output is comparable
    env: { ...process.env, ...E2E_ENV, NODE_ENV: '', VITEST: '', PLUGIN_OUT_DIR: dir, ...extraEnv },
  })
  return join(dir, 'plugin.js')
}
let production
const productionPlugin = () => { production ??= buildPlugin(); return production }

afterAll(() => { for (const dir of temps) rmSync(dir, { recursive: true, force: true }) })

describe('production UI build', () => {
  it('contains neither the E2E seed module, the E2E key nor the E2E test panel', () => {
    execFileSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir'], {
      stdio: 'pipe',
      env: { ...process.env, ...E2E_ENV },
    })
    const files = walk(out).filter((f) => /\.(js|css|html|json|map)$/.test(f))
    expect(files.length).toBeGreaterThan(0)
    for (const f of files) {
      const text = readFileSync(f, 'utf8')
      for (const value of [SENTINEL, OR_SENTINEL, 'sentinel-shared-model', 'sentinel-model', 'sentinel-or-model', 'sentinel-decision-model', 'VITE_E2E_']) {
        expect(text.includes(value), `${f} contains ${value}`).toBe(false)
      }
      expect(text.includes('seedE2E'), f).toBe(false)
      expect(text.includes('E2E seed applied'), f).toBe(false)
      // the in-Penpot harness panel (E2EPanel, suite, suiteDefs, mountPanel)
      for (const token of ['E2EPanel', 'e2e-results', 'e2e-panel-root', 'mountE2EPanel', 'Clean up created shapes', 'E2E harness', 'PERF-ui-loop', 'AC13-', 'E2E-ac1', '__e2e/command', '__e2e/results']) {
        expect(text.includes(token), `${f} contains ${token}`).toBe(false)
      }
      for (const token of SRS23_TOKENS) expect(text.includes(token), `${f} contains ${token}`).toBe(false)
      // SRS-34 AC-1: a production build has no recording code
      for (const token of SRS34_TOKENS) expect(text.includes(token), `${f} contains ${token}`).toBe(false)
    }
  }, 300000)

  it('SRS-34 AC-12: the start files hold no knowledge base code', () => {
    // the folder the test above built
    expect(checkStartBundle(out).problems).toEqual([])
  })
})

describe('SRS-23 AC-3: the plugin probe and the harness stay out of production', () => {
  it('SRS-23 AC-3: production plugin build has no SRS-23 probe', () => {
    const text = readFileSync(productionPlugin(), 'utf8')
    for (const token of PLUGIN_TOKENS) expect(text.includes(token), token).toBe(false)
    for (const key of [SENTINEL, OR_SENTINEL]) expect(text.includes(key), key).toBe(false)
  }, 300000)

  it.skipIf(!process.env.PW_PLUGIN_BASELINE_SHA256)('SRS-23 AC-3: production plugin build is byte-identical to the baseline', () => {
    const sha = createHash('sha256').update(readFileSync(productionPlugin())).digest('hex')
    expect(sha).toBe(process.env.PW_PLUGIN_BASELINE_SHA256)
  }, 300000)

  const checkE2EPlugin = (file, { srs23 }) => {
    const text = readFileSync(file, 'utf8')
    for (const token of PLUGIN_TOKENS) expect(text.includes(token), token).toBe(srs23 || !/srs23/i.test(token))
    // build:e2e:srs23 leaves the SRS-34 probe out to make room
    expect(text.includes('E2E_SRS34_')).toBe(!srs23)
    // the plugin never needs a key
    for (const key of [SENTINEL, OR_SENTINEL]) expect(text.includes(key), key).toBe(false)
    execFileSync('node', ['scripts/checkPluginBundle.js', file, '--max-kb=440'], { stdio: 'pipe' })
  }

  it('SRS-23 AC-3: the plain e2e plugin build has no SRS-23 probe and passes the bundle check', () => {
    checkE2EPlugin(buildPlugin(['--mode', 'e2e']), { srs23: false })
  }, 300000)

  it('SRS-23 AC-3: the build:e2e:srs23 plugin build has the probe and passes the bundle check', () => {
    checkE2EPlugin(buildPlugin(['--mode', 'e2e'], { VITE_E2E_SRS23: '1' }), { srs23: true })
  }, 300000)

  it('SRS-23 AC-3: e2e UI build has the harness', () => {
    const dir = tempDir()
    execFileSync('npx', ['vite', 'build', '--mode', 'e2e', '--outDir', dir, '--emptyOutDir'], {
      stdio: 'pipe',
      env: { ...process.env, ...E2E_ENV },
    })
    const text = textOf(dir).join('\n')
    for (const token of [...SRS23_TOKENS, SENTINEL, OR_SENTINEL]) expect(text.includes(token), token).toBe(true)
  }, 300000)
})

describe('SRS-34 FR-1.4: the recording stays out of production', () => {
  it('SRS-34 AC-1: a production build has no recording code', () => {
    // the UI of the production build is searched in the first test of this file
    expect(readFileSync(productionPlugin(), 'utf8').includes('E2E_SRS34_')).toBe(false)
  }, 300000)

  it('SRS-34 AC-1: the e2e build has the recording', () => {
    expect(readFileSync(buildPlugin(['--mode', 'e2e']), 'utf8').includes('E2E_SRS34_')).toBe(true)
    const dir = tempDir()
    execFileSync('npx', ['vite', 'build', '--mode', 'e2e', '--outDir', dir, '--emptyOutDir'], {
      stdio: 'pipe',
      env: { ...process.env, ...E2E_ENV },
    })
    const text = textOf(dir).join('\n')
    for (const token of SRS34_TOKENS) expect(text.includes(token), token).toBe(true)
  }, 300000)
})
