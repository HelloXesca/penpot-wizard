// SRS-26 R-5 "Detached by the agent".
import { describe, it, expect } from 'vitest'
import { board } from '../../__tests__/beautyFixtures'
import { card, of, run } from '../../__tests__/beautyParts35'

const note = (id) => ({ id, componentId: 'comp', libraryId: 'acme', libraryName: 'Acme DS', name: 'Button / Primary' })
const detached = [note('a')]

describe('SRS-26 R-5', () => {
  it('AC-9: a layer with a detach note that is no instance is reported once, as a Hint', () => {
    const found = of(run([card('a', 16, 16)], { detached }), 'R-5')
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({
      level: 'hint', message: 'The agent detached this from Button / Primary. It no longer follows the component',
      asset: { type: 'component', id: 'comp', name: 'Button / Primary', libraryName: 'Acme DS' },
      fix: { text: 'Link it back to Button / Primary' },
    })
  })

  it('AC-9: a layer that is an instance again, or is gone, is not', () => {
    expect(of(run([card('a', 16, 16, { extra: { component: 'copy' } })], { detached }), 'R-5')).toEqual([])
    expect(of(run([card('b', 16, 16)], { detached }), 'R-5')).toEqual([])
  })

  it('AC-9 (D-4.4-4): it gets no R-3 beside it', () => {
    const r = run([card('a', 16, 16)], { detached })
    expect(of(r, 'R-3')).toEqual([])
  })

  it('AC-9: without notes (after a reload) there is no R-5, and R-3 reports the look-alike', () => {
    const r = run([card('a', 16, 16)])
    expect(of(r, 'R-5')).toEqual([])
    expect(of(r, 'R-3')).toHaveLength(1)
  })
})

describe('SRS-26 R-5 inside a copy', () => {
  it('AC-9: a noted layer inside a copy of a component is not reported', () => {
    const inCopy = board('outer', 0, 0, 300, 300, [card('a', 16, 16)], { component: 'copy' })
    expect(of(run([inCopy], { detached }), 'R-5')).toEqual([])
  })
})
