// SRS-23 FR-1.4: the one seam that adds context to a turn.
import { describe, it, expect } from 'vitest'
import { appendTurnContext } from '../turnContext.js'

describe('SRS-23 FR-1.4: appendTurnContext', () => {
  it('SRS-23 FR-1.4: adds the blocks to the newest message only, without changing the input', () => {
    const messages = [{ role: 'user', content: 'first' }, { role: 'user', content: 'second' }]
    const out = appendTurnContext(messages, ['<a/>', '', '<b/>'])
    expect(out).toEqual([{ role: 'user', content: 'first' }, { role: 'user', content: 'second\n\n<a/>\n\n<b/>' }])
    expect(messages[1].content).toBe('second')
  })

  it('SRS-23 FR-1.4: adds a text part to a message with parts', () => {
    const [out] = appendTurnContext([{ role: 'user', content: [{ type: 'text', text: 'x' }] }], ['<a/>'])
    expect(out.content).toEqual([{ type: 'text', text: 'x' }, { type: 'text', text: '<a/>' }])
  })

  it('SRS-23 AC-12: without blocks the messages are returned as they are', () => {
    const messages = [{ role: 'user', content: 'x' }]
    expect(appendTurnContext(messages, [])).toBe(messages)
    expect(appendTurnContext(messages)).toBe(messages)
    expect(appendTurnContext([], ['<a/>'])).toEqual([])
  })
})
