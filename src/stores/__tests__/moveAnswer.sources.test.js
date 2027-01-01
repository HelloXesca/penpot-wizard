// SRS-36 FR-3.5: only the buttons of the question answer it.
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const SRC = join(process.cwd(), 'src')
const sources = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name)
  if (name === '__tests__') return []
  if (statSync(path).isDirectory()) return sources(path)
  return /\.(js|jsx|ts|tsx)$/.test(name) ? [path] : []
})

describe('SRS-36 FR-3.5 who can answer', () => {
  it('AC-4: only the message and the button above the message box import an answer', () => {
    const importers = sources(SRC)
      .filter((f) => [...readFileSync(f, 'utf8').matchAll(/import \{([^}]*)\} from '@?[^']*dsMoveStore[^']*'/g)]
        .some(([, names]) => /\b(continueMove|ignoreMove|goBack)\b/.test(names)))
      .map((f) => relative(SRC, f).replaceAll('\\', '/'))
      .sort()
    expect(importers).toEqual(['components/Chat/Footer/MoveNotice.jsx', 'components/FileTreePanel/planTheMove.js'])
  })

  it('AC-4: nobody takes the whole store, which would hide an answer from the line above', () => {
    const whole = /import \* as \w+ from '[^']*dsMoveStore|import\(\s*'[^']*dsMoveStore/
    expect(sources(SRC).filter((f) => whole.test(readFileSync(f, 'utf8'))).map((f) => relative(SRC, f))).toEqual([])
  })
})
