// E2E-only (spike 6.17): which board each Drawer's model steps belong to, and where the shapes of the page are.
// Only ids, times and token counts are kept.
import { ClientQueryType } from '@/types/types'

const BOARD_ID = /"board":\{"id":"([^"]+)"/
const textOf = (messages) => (messages ?? []).flatMap((m) => (Array.isArray(m.content) ? m.content.map((p) => p.text) : [m.content])).join('\n')

/** Watches the Drawer's model calls until restore(). deps: getAgents, setAgents. */
export function tapDrawer({ getAgents, setAgents }, now = Date.now) {
  const streams = []
  const original = getAgents().find((a) => a.id === 'drawer')?.instance
  if (!original?.stream) return { streams, restore() {} }
  async function* watch(parts, out) {
    let startAt = null
    for await (const part of parts) {
      if (part.type === 'start-step') startAt = now()
      if (part.type === 'finish-step') {
        out.steps.push({ startAt, inputTokens: part.usage?.inputTokens ?? 0, outputTokens: part.usage?.outputTokens ?? 0 })
      }
      yield part
    }
  }
  const instance = Object.create(original)
  instance.stream = async (options) => {
    const out = { boardId: BOARD_ID.exec(textOf(options?.messages))?.[1] ?? null, steps: [] }
    streams.push(out)
    const result = await original.stream(options)
    return new Proxy(result, {
      get(target, key) {
        if (key === 'fullStream') return watch(target.fullStream, out)
        const value = Reflect.get(target, key, target)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
  }
  const swap = (from, to) => setAgents(getAgents().map((a) => (a.instance === from ? { ...a, instance: to } : a)))
  swap(original, instance)
  return { streams, restore: () => swap(instance, original) }
}

const idsUnder = (node) => [node.id, ...(node.children ?? []).flatMap(idsUnder)]

/** The ids in each top-level board of the open page, the boards from left to right. */
export async function readBoardIds(send) {
  const reply = await send(ClientQueryType.GET_FILE_TREE, { maxDepth: 20, maxNodes: 5000, readBudgetMs: 15000, geometry: true })
  const page = reply?.payload?.pages?.find((p) => p.isCurrent)
  if (!page) return null
  return page.children.filter((n) => n.type === 'board').sort((a, b) => (a.box?.x ?? 0) - (b.box?.x ?? 0)).map(idsUnder)
}
