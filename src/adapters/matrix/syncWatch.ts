import {
  type SlidingSync,
  SlidingSyncEvent
} from 'matrix-js-sdk/lib/sliding-sync'

import { ignoreExpected } from '@/domain/expected'

export const SYNC_STALL_MS = 120_000

const CHECK_MS = 10_000

const LATE_MS = 10_000

export type SyncStop = 'loop-ended' | 'no-response'

export function watchSync(
  slidingSync: SlidingSync,
  onStopped: (cause: SyncStop) => void
): () => void {
  let timer: ReturnType<typeof setInterval> | undefined
  let isOver = false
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
