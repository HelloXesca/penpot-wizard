// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { build } from 'vite'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { findForbiddenTokens } from '../../../../scripts/checkPluginBundle.js'

const root = resolve(__dirname, '../../../..')

describe('facade plugin bundle', () => {
  it('bundles facade + tools + dispatcher without UI libraries and passes the bundle check', async () => {
    const out = await build({
      root,
      configFile: resolve(root, 'vite.config.plugin.js'),
      logLevel: 'silent',
      build: {
        write: false,
        minify: false,
        lib: {
          entry: resolve(root, 'src/plugin/script/__tests__/fixtures/facadeEntry.js'),
          name: 'FacadeProbe',
          fileName: 'facade',
          formats: ['iife'],
        },
        rollupOptions: { output: { entryFileNames: 'facade.js' } },
      },
    })
    const outputs = Array.isArray(out) ? out.flatMap((o) => o.output) : out.output
    const chunk = outputs.find((o) => o.type === 'chunk')
    const code = chunk.code
    expect(code).toContain('dispatchClientQuery')
    for (const bad of ['nanostores', '@orama', 'react', 'from "@/utils/pluginUtils"']) {
      expect(code.includes(bad), bad).toBe(false)
    }
    // the UI pluginUtils (window.parent bridge) must not be bundled
    expect(code).not.toContain('window.parent')
    expect(findForbiddenTokens(code)).toEqual([])

    const dir = mkdtempSync(join(tmpdir(), 'facade-bundle-'))
    try {
      const file = join(dir, 'plugin.js')
      writeFileSync(file, code)
      // unminified build: unminified build, its own limit (SRS-10). 640 -> 680 KB approved by the product owner, 2027-01-01, for the move code (SRS-36); the shipped, minified bundle keeps its
      // 400 KB limit in check:plugin
      execFileSync('node', [resolve(root, 'scripts/checkPluginBundle.js'), file, '--max-kb=680'], { stdio: 'pipe' })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }, 60000)
})
