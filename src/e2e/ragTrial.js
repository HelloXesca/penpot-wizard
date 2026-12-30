// E2E-only. SRS-34 phase 4 (FR-7, AC-13): measures the knowledge base search in the panel, with no model
// call. Reached through the `trial` command: { op: 'panel-rag', step: 'search' | 'warm' | 'stats' | 'forget' }.
// Replies hold counts and times. Never the query, the text of a result or an address.
//
// The tools are used as they are, and whatever else is read from ragUtils may be absent, so this file
// also runs on the build before the phase.
import { ragTools } from '@/assets/tools/ragTools'

const CACHE = 'wizard-search-model-v1'
const MODEL_HOSTS = ['tfhub.dev', 'www.kaggle.com', 'storage.googleapis.com']
const TICK_MS = 20
const now = () => performance.now()
const rag = () => import('@/utils/ragUtils')

function observe(type, onEntry) {
  try {
    const observer = new PerformanceObserver((list) => list.getEntries().forEach(onEntry))
    observer.observe({ type })
    return () => {
      observer.takeRecords().forEach(onEntry)
      observer.disconnect()
    }
  } catch {
    return () => {} // the browser has no such entries
  }
}

/** Long tasks, the largest gap of a 20 ms timer (backstop) and the requests made while `run` runs. */
async function watched(run) {
  const freeze = { longest: 0, total: 0, count: 0, gap: 0 }
  const requests = { model: 0, guide: 0 }
  const stopTasks = observe('longtask', (e) => {
    const ms = Math.round(e.duration)
    freeze.longest = Math.max(freeze.longest, ms)
    freeze.total += ms
    freeze.count += 1
  })
  const stopRequests = observe('resource', (e) => {
    let url
    try { url = new URL(e.name) } catch { return }
    if (MODEL_HOSTS.includes(url.hostname)) requests.model += 1
    else if (url.pathname.endsWith('RagToolContents.zip')) requests.guide += 1
  })
  let last = now()
  const tick = () => {
    freeze.gap = Math.max(freeze.gap, Math.round(now() - last))
    last = now()
  }
  const timer = setInterval(tick, TICK_MS)
  try {
    const value = await run()
    // entries of the last work are queued after it
    await new Promise((resolve) => setTimeout(resolve, 2 * TICK_MS))
    tick()
    return { value, freeze, requests }
  } finally {
    clearInterval(timer)
    stopTasks()
    stopRequests()
  }
}

const modelStats = async () => (await rag()).searchModelStats?.() ?? null

async function search({ tool, query, times = 1, together = false }) {
  const found = ragTools.find((t) => t.id === tool)
  if (!found) return { ok: false, error: 'unknown tool' }
  if (typeof query !== 'string' || !query || query.length > 200) return { ok: false, error: 'bad query' }
  const calls = Math.min(Math.max(1, Math.floor(Number(times)) || 1), 10)
  const one = async () => {
    const start = now()
    const reply = await found.function({ query })
    return { ms: Math.round(now() - start), success: reply.success === true, results: reply.payload?.results?.length ?? 0 }
  }
  const { value: done, freeze, requests } = await watched(async () => {
    if (together) return Promise.all(Array.from({ length: calls }, one))
    const out = []
    for (let i = 0; i < calls; i += 1) out.push(await one())
    return out
  })
  return {
    ok: true,
    success: done.every((d) => d.success),
    results: done[done.length - 1].results,
    ms: done.map((d) => d.ms),
    freeze,
    requests,
    model: await modelStats(),
  }
}

async function warm() {
  const load = (await rag()).warmUpSearchModel
  if (!load) return { ok: false, error: 'not built' }
  let ms = 0
  const { value, freeze, requests } = await watched(async () => {
    const start = now()
    const ok = await load()
    ms = Math.round(now() - start)
    return ok
  })
  return { ok: value, ms, freeze, requests, model: await modelStats() }
}

async function stats() {
  if (typeof caches === 'undefined') return { ok: true, cacheApi: false }
  const keys = (await caches.keys()).filter((k) => k === CACHE)
  const files = keys.length ? (await (await caches.open(CACHE)).keys()).length : 0
  const e = await navigator.storage?.estimate?.()
  return { ok: true, cacheApi: true, keys, files, estimate: e ? { usage: e.usage, quota: e.quota } : null }
}

async function forget() {
  if (typeof caches === 'undefined') return { ok: false, error: 'no Cache API' }
  return { ok: true, deleted: await caches.delete(CACHE) }
}

const STEPS = { search, warm, stats, forget }

export async function ragTrial({ step, ...args }) {
  if (!Object.hasOwn(STEPS, String(step))) return { ok: false, error: 'unknown step' }
  return STEPS[step](args)
}
