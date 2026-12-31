// Builds plugin bundle + UI into dist-e2e (mode "e2e") and writes a manifest.json
// pointing at the preview origin. Dev-only: the output may contain VITE_E2E_OPENAI_KEY
// and VITE_E2E_OPENROUTER_KEY.
import { execFileSync } from 'node:child_process'
import { rmSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { e2eOrigin } from './e2eConfig.js'

const OUT = 'dist-e2e'
const ORIGIN = e2eOrigin()
let buildId = new Date().toISOString()
try {
  buildId += ' ' + execFileSync('git', ['rev-parse', '--short', 'HEAD']).toString().trim()
} catch {
  // not a git checkout
}
const run = (cmd, args, env = {}) =>
  execFileSync(cmd, args, { stdio: 'inherit', env: { ...process.env, ...env } })

rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })

run('npx', ['vite', 'build', '-c', 'vite.config.plugin.js', '--mode', 'e2e', '--outDir', OUT], { PLUGIN_OUT_DIR: OUT })
// The test build also holds the probes of the test runs and is never shipped, so it may be larger than the
// 400 KB of the production build (SRS-34: 400.9 KB with the page summary; production 380.3 KB).
run('node', ['scripts/checkPluginBundle.js', `${OUT}/plugin.js`, '--max-kb=420'])
run('npx', ['vite', 'build', '--mode', 'e2e', '--outDir', OUT], { VITE_E2E_BUILD_ID: buildId })
run('node', ['scripts/checkStartBundle.js', OUT])

const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8'))
manifest.host = ORIGIN
writeFileSync(resolve(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log(`E2E build ready in ${OUT} (manifest host ${ORIGIN}). Serve: npm run preview:e2e`)
