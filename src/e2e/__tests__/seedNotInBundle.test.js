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
  it('contains neither the E2E seed module nor the E2E key', () => {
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
    }
  }, 300000)
})
