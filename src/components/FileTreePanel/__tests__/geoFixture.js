// SRS-21 test fixture: one page, one screen with a card (+ a stacked copy), a button, texts, an off-screen layer and a group.
// Children are top-most first. `reply(type, payload)` answers GET_FILE_TREE like the plugin does.
const B = (x, y, width, height) => ({ x, y, width, height })

export function geoFixture() {
  return {
    geometry: true,
    currentPageId: 'p1',
    nodeCount: 10,
    truncated: false,
    caps: { maxNodes: 2000, maxDepth: 12, readBudgetMs: 4000 },
    pages: [{
      id: 'p1', name: 'Page 1', isCurrent: true,
      children: [{
        id: 'S', name: 'Screen', type: 'board', box: B(0, 0, 400, 800),
        children: [
          { id: 'lbl', name: 'Sign in', type: 'text', box: B(30, 60, 60, 20) },
          { id: 'btn', name: 'Button bg', type: 'rectangle', paint: true, box: B(20, 50, 120, 40) },
          { id: 'ttl', name: 'Welcome', type: 'text', box: B(20, 20, 100, 20) },
          { id: 'card', name: 'Card', type: 'rectangle', paint: true, box: B(10, 10, 200, 100) },
          { id: 'copy', name: 'Rectangle 2', type: 'rectangle', paint: true, box: B(10, 11, 200, 100) },
          { id: 'off', name: 'Rectangle 3', type: 'rectangle', paint: true, box: B(1000, 1000, 10, 10) },
          {
            id: 'grp', name: 'Footer', type: 'group', box: B(10, 300, 100, 50),
            children: [{ id: 'gt', name: 'Legal', type: 'text', box: B(12, 302, 50, 20) }],
          },
          { id: 'bg', name: 'Background', type: 'rectangle', paint: true, box: B(0, 0, 400, 800) },
        ],
      }],
    }],
  }
}

/** The same file as a Layers-only read returns it: no geometry, boxes or paint. */
export function plainFixture() {
  const strip = (n) => {
    const { box, paint, ...rest } = n
    return Array.isArray(rest.children) ? { ...rest, children: rest.children.map(strip) } : rest
  }
  const { geometry, ...tree } = geoFixture()
  return { ...tree, pages: tree.pages.map((p) => ({ ...p, children: p.children.map(strip) })) }
}

/** Transport handler: geometry only when the request asks for it. */
export const geoReply = (type, payload) => ({
  success: true, message: 'ok', payload: payload?.geometry ? geoFixture() : plainFixture(),
})

/**
 * D-17: thumbnails are on in every view, so panel tests use a transport that answers LOOK_AT apart
 * (never pushed into `calls`) with a promise that stays pending: rows stay loading, no image appears.
 */
export const makeTransport = (calls, getReply) => async (type, payload) => {
  if (type === 'LOOK_AT') return new Promise(() => {})
  calls.push({ type, payload })
  return getReply()(type, payload)
}

/** A 24-byte PNG header (signature, IHDR length and type, width, height): enough for pngSize. */
export const pngBytes = (w, h) => {
  const b = new Uint8Array(24)
  b.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82])
  const v = new DataView(b.buffer)
  v.setUint32(16, w)
  v.setUint32(20, h)
  return b
}
