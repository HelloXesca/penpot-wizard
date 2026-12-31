// SRS-34 AC-26: scores the stored answers of the S-6 check set with the built decision (src/utils/fastEdit.js) and
// its limits. No network. `npm run srs34:s6:score`. The labels are those of edits.json: an `owner` field that is a
// label replaces ours, `"no"` counts a carried-out edit as wrong.
import { readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

export const ANSWERS = [
  { file: 'answers-luna-openai.json', model: 'luna', route: 'OpenAI' },
  { file: 'answers-luna-openrouter.json', model: 'luna', route: 'OpenRouter' },
  { file: 'answers-jev-openrouter-v1.json', model: 'jev', route: 'OpenRouter (v1 address)' },
]

export const readJson = (name) => JSON.parse(readFileSync(fileURLToPath(new URL(name, import.meta.url)), 'utf8'))

/** The rows of a screen as fastEdit.js reads them, the selected shape marked. */
export const rowsOf = (screen, sel) => screen.shapes.map((s, i) => ({ ...s, n: i + 1, id: s.name, selected: s.name === sel }))

/** True when the edit is what the label says. */
export function right(label, d) {
  if (label.no || label.op !== d.op || !d.ids.every((id) => label.shape.includes(id))) return false
  if (label.alike !== undefined && label.alike !== null && label.alike !== d.alike) return false
  for (const k of ['goal', 'colour', 'edge']) if (d[k] !== undefined && label[k] !== d[k]) return false
  return d.amount === undefined || (label.amount ?? ['a-little', 'clearly']).includes(d.amount)
}

/** `answers`: [{ no, answers }] of the check set. */
export function score({ edits, screens }, answers, decide) {
  const out = { total: 0, taken: 0, right: 0, wrong: [], left: {} }
  for (const { no, answers: a } of answers) {
    const edit = edits.find((e) => e.no === no)
    const screen = screens.find((s) => s.name === edit.screen)
    const d = decide(a, rowsOf(screen, edit.sel))
    out.total += 1
    if (!d.take) {
      out.left[d.why] = (out.left[d.why] ?? 0) + 1
      continue
    }
    out.taken += 1
    if (edit.owner !== 'no' && right(typeof edit.owner === 'object' && edit.owner ? edit.owner : edit.label, d)) out.right += 1
    else out.wrong.push(no)
  }
  return out
}

async function main() {
  const { createServer } = await import('vite')
  const root = fileURLToPath(new URL('../../../../../', import.meta.url))
  const server = await createServer({ root, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } })
  try {
    const { decisionOf } = await server.ssrLoadModule('/src/utils/fastEdit.js')
    const { EDIT_LIMITS, EDIT_QUESTION_VERSION } = await server.ssrLoadModule('/src/assets/editQuestions.js')
    const data = readJson('edits.json')
    console.log(`questions ${EDIT_QUESTION_VERSION}`)
    for (const { file, model, route } of ANSWERS) {
      const s = score(data, readJson(file), (a, rows) => decisionOf(a, rows, EDIT_LIMITS[model]))
      console.log(`${model} on ${route}: ${s.total} edits, taken ${s.taken}, right ${s.right} (${(100 * s.right / s.taken).toFixed(1)}%), wrong: ${s.wrong.join(', ') || 'none'}; left to the agent by ${JSON.stringify(s.left)}`)
    }
  } finally {
    await server.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main()
