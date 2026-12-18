import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { dispatchClientQuery } from '../dispatch'

describe('dispatchClientQuery', () => {
  it('returns the unknown-command response for unknown types', async () => {
    expect(await dispatchClientQuery('NOPE', {})).toEqual({
      success: false,
      message: 'unknown command: NOPE',
      payload: { error: 'Unknown command: NOPE' },
    })
  })

  it('does not handle SCRIPT_CAPS (answered by plugin.js)', async () => {
    const r = await dispatchClientQuery('SCRIPT_CAPS', {})
    expect(r.success).toBe(false)
  })

  it('has no imports from script/ or codeMode/', () => {
    const text = readFileSync(resolve(process.cwd(), 'src/plugin/dispatch.js'), 'utf8')
    const specs = [...text.matchAll(/(?:from\s+|import\s+)['"]([^'"]+)['"]/g)].map((m) => m[1])
    expect(specs.length).toBeGreaterThan(0)
    for (const s of specs) {
      expect(s).not.toMatch(/script\//)
      expect(s).not.toMatch(/codeMode/)
    }
  })
})
