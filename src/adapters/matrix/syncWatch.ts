import {
  type SlidingSync,
  SlidingSyncEvent
} from 'matrix-js-sdk/lib/sliding-sync'

import { ignoreExpected } from '@/domain/expected'

/**
 * How long the sliding sync may go without a sign of life before it counts
 * as stopped: the long poll (30 s), the buffer of the SDK (10 s) and a margin.
 */
export const SYNC_STALL_MS = 120_000

/** How often the watch looks at the loop. */
const CHECK_MS = 10_000

/**
 * A check that comes this much past its time slept with the frozen tab or
 * worker: the loop had no chance to answer, so it is given a new period.
 */
const LATE_MS = 10_000

/** How the sync stopped: its loop ended, or it hangs on an await. */
export type SyncStop = 'loop-ended' | 'no-response'

/**
 * Tells once that the sliding sync of the SDK stopped for good, which it does
 * silently: whatever throws while it reads a response is outside its try
 * (matrix-js-sdk `sliding-sync.js`, `start`), and its loop ends; or the loop
 * hangs on an await and asks nothing more.
 *
 * How: wraps `start` to catch the rejection of its loop (`loop-ended`); a
 * resolved loop is a stop asked by the client, never told. A check every
 * `CHECK_MS` tells `no-response` when, for `SYNC_STALL_MS`, no Lifecycle
 * event came (a response, with or without an error) and the loop sent no new
 * request (offline, the SDK retries every 5 s and fires no event). A check
 * that comes late (frozen) starts a new period. Call it before the sync starts.
 *
 * Used by: startMatrixChat, whose session tells the shared worker (DECISION.md,
 * « A sync that stops is reported and replaced »).
 *
 * @returns stops watching, telling nothing
 */
export function watchSync(
  slidingSync: SlidingSync,
  onStopped: (cause: SyncStop) => void
): () => void {
  let timer: ReturnType<typeof setInterval> | undefined
  let isOver = false
  // ponytail: a private field of the SDK; renamed, it reads undefined and
  // only the Lifecycle events keep the watch quiet (offline then fires it)
  const lastRequest = (): unknown => Reflect.get(slidingSync, 'pendingReq')
  let aliveAt: number
  let checkedAt: number
  let seen: unknown
  const onLifecycle = (): void => {
    aliveAt = Date.now()
  }
  const unwatch = (): void => {
    isOver = true
    clearInterval(timer)
    slidingSync.off(SlidingSyncEvent.Lifecycle, onLifecycle)
  }
  const stopped = (cause: SyncStop): void => {
    if (isOver) return
    unwatch()
    onStopped(cause)
  }
  const check = (): void => {
    const now = Date.now()
    const request = lastRequest()
    if (now - checkedAt > CHECK_MS + LATE_MS) aliveAt = now
    // Sent after the last check, at the earliest
    else if (request !== seen) aliveAt = Math.max(aliveAt, checkedAt)
    seen = request
    checkedAt = now
    if (now - aliveAt >= SYNC_STALL_MS) stopped('no-response')
  }
  const start = slidingSync.start.bind(slidingSync)
  slidingSync.start = () => {
    if (!isOver) {
      slidingSync.on(SlidingSyncEvent.Lifecycle, onLifecycle)
      aliveAt = checkedAt = Date.now()
      seen = lastRequest()
      timer = setInterval(check, CHECK_MS)
    }
    const loop = start()
    loop.then(unwatch).catch((error: unknown) => {
      ignoreExpected(
        error,
        'the SDK logs the error itself (client.js startClient), which quietLogger reports'
      )
      stopped('loop-ended')
    })
    return loop
  }
  return unwatch
}
