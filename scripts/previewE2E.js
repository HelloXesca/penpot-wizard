// Serves dist-e2e on the E2E port (see e2eConfig.js). Dev-only: run `npm run build:e2e` first, with the
// same PW_E2E_PORT, so the manifest host matches.
import { spawn } from 'node:child_process'
import { e2ePort } from './e2eConfig.js'

const child = spawn('npx', ['vite', 'preview', '--outDir', 'dist-e2e', '--port', String(e2ePort()), '--strictPort'], { stdio: 'inherit' })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal))
child.on('exit', (code) => process.exit(code ?? 1))
