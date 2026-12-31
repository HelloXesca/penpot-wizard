/**
 * SRS-34 FR-4: how often streamed text is drawn. The newest full text is drawn at once when no interval
 * runs; after that at most once per interval, and no text that waits is left undrawn.
 * No store and no React here: the caller says how to draw and whether it still may.
 * The model is specs/quint/srs34_stream_updates.qnt.
 */

export const MIN_INTERVAL_MS = 50
export const MAX_INTERVAL_MS = 500

/** FR-4.1: 50 ms, or twice the time the last draw took if that is longer, never over 500 ms. */
export const drawInterval = (lastDrawMs) =>
  Math.min(MAX_INTERVAL_MS, Math.max(MIN_INTERVAL_MS, 2 * lastDrawMs || 0))

/**
 * @param {object} options
 * @param {(text: string) => void} options.draw - shows the text
 * @param {() => boolean} [options.canDraw] - false once the message the text belongs to is gone (FR-4.5)
 * The other options are clocks, for tests. `afterDraw` calls back when the draw, the render and the layout
 * are done (the next task), which is how the time of a draw is taken.
 * @returns {{ push: (text: string) => void, flush: () => void, close: () => void }}
 */
export function createDrawGate({
  draw,
  canDraw = () => true,
  now = () => performance.now(),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (handle) => clearTimeout(handle),
  afterDraw = (fn) => setTimeout(fn, 0),
}) {
  let waiting = null // the newest full text that is not shown yet
  let timer = null
  let armedMs = 0
  let lastMs = 0
  let closed = false

  const onTimer = () => {
    if (closed) return
    timer = null
    if (waiting === null) return
    drawNow()
    startTimer()
  }

  const startTimer = () => {
    armedMs = drawInterval(lastMs)
    timer = setTimer(onTimer, armedMs)
  }

  const drawNow = () => {
    const text = waiting
    waiting = null
    if (!canDraw()) return
    const start = now()
    draw(text)
    afterDraw(() => {
      if (closed) return
      lastMs = now() - start
      // A slow draw is known only now: the interval that already runs is made longer.
      if (timer !== null && drawInterval(lastMs) > armedMs) {
        clearTimer(timer)
        startTimer()
      }
    })
  }

  // a flush is a draw: the next one is a whole interval later
  const flush = () => {
    if (closed || waiting === null) return
    drawNow()
    if (timer !== null) {
      clearTimer(timer)
      startTimer()
    }
  }

  return {
    push(text) {
      if (closed) return
      waiting = text
      if (timer !== null) return
      drawNow()
      startTimer()
    },
    flush,
    close() {
      flush()
      closed = true
      if (timer !== null) clearTimer(timer)
      timer = null
    },
  }
}
