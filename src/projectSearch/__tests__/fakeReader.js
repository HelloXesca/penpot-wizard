// A SourceReader for the index tests. Reads are answered at once, or by finish() when `manual`.
import { assets, colour } from './fixtures.js'

export function fakeReader({ manual = false, name = 'Checkout' } = {}) {
  const waiting = []
  let revn = 1
  let colours = []
  const snapshot = () => ({
    key: 'project', kind: 'file', id: 'f1', name, revn,
    assets: assets({ colors: [...colours] }), unread: [], truncated: [],
  })
  const reader = {
    reads: 0,
    revns: 0,
    listCalls: 0,
    fail: null,
    revnReply: null,
    listsReply: null,
    connected: [],
    notConnected: [],
    /** A write: a new colour and a new revision number. */
    add(colourName) {
      colours.push(colour(`id-${colourName}`, colourName))
      revn += 1
    },
    /** Answers the oldest read with the content as it was when that read began. */
    finish() {
      waiting.shift()?.()
    },
    refs: () => [{ key: 'project', kind: 'file', id: '', name: '' }],
    read() {
      reader.reads += 1
      if (reader.fail) return Promise.reject(new Error(reader.fail))
      const captured = snapshot()
      if (!manual) return Promise.resolve(captured)
      return new Promise((resolve) => waiting.push(() => resolve(captured)))
    },
    revn() {
      reader.revns += 1
      return reader.revnReply ? reader.revnReply() : Promise.resolve(revn)
    },
    lists() {
      reader.listCalls += 1
      return reader.listsReply ? reader.listsReply() : Promise.resolve({ connected: reader.connected, notConnected: reader.notConnected })
    },
  }
  return reader
}
