// @vitest-environment node
import { describe, it, expect, afterAll } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const SENTINEL = 'sk-test-sentinel-not-a-key'
const out = mkdtempSync(join(tmpdir(), 'pw-prod-build-'))

const walk = (d) =>
  readdirSync(d).flatMap((f) => {
    const p = join(d, f)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })

afterAll(() => rmSync(out, { recursive: true, force: true }))

describe('production UI build', () => {
  it('contains neither the E2E seed module, the E2E key nor the E2E test panel', () => {
    execFileSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir'], {
      stdio: 'pipe',
      env: { ...process.env, VITE_E2E_OPENAI_KEY: SENTINEL, VITE_E2E_OPENAI_MODEL: 'sentinel-model' },
    })
    const files = walk(out).filter((f) => /\.(js|css|html|json|map)$/.test(f))
    expect(files.length).toBeGreaterThan(0)
    for (const f of files) {
      const text = readFileSync(f, 'utf8')
      expect(text.includes(SENTINEL), f).toBe(false)
      expect(text.includes('sentinel-model'), f).toBe(false)
      expect(text.includes('seedE2E'), f).toBe(false)
      expect(text.includes('E2E seed applied'), f).toBe(false)
      // the in-Penpot harness panel (E2EPanel, suite, suiteDefs, mountPanel)
      for (const token of ['E2EPanel', 'e2e-results', 'e2e-panel-root', 'mountE2EPanel', 'Clean up created shapes', 'E2E harness', 'PERF-ui-loop', 'AC13-', 'E2E-ac1', '__e2e/command', '__e2e/results']) {
        expect(text.includes(token), `${f} contains ${token}`).toBe(false)
      }
    }
  }, 300000)
})
