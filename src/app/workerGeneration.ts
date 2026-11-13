// The shared worker is named by a generation. Where a long-lived worker lost
// its network (issue #1210), the page bumps the generation: the browser then
// starts a fresh worker under the new name, and the old one dies with its tabs.
const KEY = 'twake-chat-worker-generation'

/** The name of the shared worker of a generation; 0 keeps the historical one. */
export function workerNameOf(generation: number): string {
  return generation === 0 ? 'twake-chat' : `twake-chat-${String(generation)}`
}

/** The generation in `storage`; 0 where nothing was bumped, or unreadable. */
export function readWorkerGeneration(storage: Storage): number {
  try {
    const raw = storage.getItem(KEY) ?? ''
    return /^\d+$/.test(raw) ? Number(raw) : 0
    // eslint-disable-next-line no-restricted-syntax -- expected: private mode refuses the storage
  } catch {
    return 0
  }
}

/** Moves to the next generation and returns it; every tab reads it next. */
export function bumpWorkerGeneration(storage: Storage): number {
  const next = readWorkerGeneration(storage) + 1
  try {
    storage.setItem(KEY, String(next))
    // eslint-disable-next-line no-restricted-syntax -- expected: private mode refuses the storage
  } catch {
    // private mode: the reload then meets the same worker, which is no worse
  }
  return next
}

/** The `storage` event key that tells the other tabs of a bump. */
export const WORKER_GENERATION_KEY = KEY
