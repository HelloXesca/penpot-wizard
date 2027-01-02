// SRS-37 FR-5.3: plugin.js runs only in Penpot, so its wiring is checked as text.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const text = readFileSync(resolve(process.cwd(), 'src/plugin/plugin.js'), 'utf8')

describe('SRS-37 FR-5.3: wiring', () => {
  it('SRS-37 FR-5.3: plugin.js gives the mark a store and a key of this tab and file', () => {
    expect(text).toMatch(/markStore = penpot\.localStorage;/)
    expect(text).toMatch(/^ {2}store: markStore,$/m)
    expect(text).toContain("key: () => 'cut/' + penpot.currentFile?.id + '/' + (penpot.currentUser?.sessionId ?? ''),")
  })

  it('SRS-37 FR-5.3: plugin.js tells the panel the wait in its address', () => {
    expect(text).toContain('`?theme=${penpot.theme}&cut=${cutRunWait()}`')
  })
})
