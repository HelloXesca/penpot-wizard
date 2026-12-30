// The port of the E2E preview server, shared by buildE2E.js (manifest host) and previewE2E.js.
// Set PW_E2E_PORT to change it.
const DEFAULT_PORT = 5176
// used by the owner's own preview server
const RESERVED_PORT = 5175

export function e2ePort(env = process.env) {
  const raw = (env.PW_E2E_PORT ?? '').trim()
  if (!raw) return DEFAULT_PORT
  const port = /^\d+$/.test(raw) ? Number(raw) : NaN
  if (!(port >= 1024 && port <= 65535)) throw new Error('PW_E2E_PORT must be a whole number from 1024 to 65535')
  if (port === RESERVED_PORT) throw new Error(`PW_E2E_PORT must not be ${RESERVED_PORT}: that port is in use for other work`)
  return port
}

export const e2eOrigin = (env = process.env) => `http://localhost:${e2ePort(env)}`
