// SRS-10 FR-1.10: a new text still has line height 1 when none is given; a text style keeps its own.
import { describe, it, expect, afterEach } from 'vitest'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'
import { dispatchClientQuery } from '../dispatch'
import { ClientQueryType as T } from '@/types/types'

afterEach(() => { delete globalThis.penpot })

const draw = async (params, setup) => {
  const fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  const more = setup?.(fake) ?? {}
  const reply = await dispatchClientQuery(T.DRAW_SHAPE, { shapeType: 'text', params: { characters: 'Hi', ...params, ...more } })
  expect(reply.success, reply.message).toBe(true)
  return fake.penpot.currentPage.getShapeById(reply.payload.shape.id)
}

describe('SRS-10 FR-1.10 the line height of a new text', () => {
  it('is 1 when not given, and the given one otherwise', async () => {
    expect((await draw({})).lineHeight).toBe(1)
    expect((await draw({ lineHeight: 1.5 })).lineHeight).toBe(1.5)
  })

  it('is the one of the text style', async () => {
    const text = await draw({}, (fake) => ({ typographyId: fake.penpot.library.local.createTypography().id }))
    expect(String(text.lineHeight)).toBe('1.2')
  })
})
