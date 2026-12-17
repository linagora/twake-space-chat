import { ignoreExpected } from '@/domain/expected'
const KEY = 'twake-chat-worker-generation'

export function workerNameOf(generation: number): string {
  return generation === 0 ? 'twake-chat' : `twake-chat-${String(generation)}`
}

export function readWorkerGeneration(storage: Storage): number {
  try {
    const raw = storage.getItem(KEY) ?? ''
    return /^\d+$/.test(raw) ? Number(raw) : 0
  } catch (error) {
    ignoreExpected(error, 'private mode refuses the storage')
    return 0
  }
}

export function bumpWorkerGeneration(storage: Storage): number {
  const next = readWorkerGeneration(storage) + 1
  try {
    storage.setItem(KEY, String(next))
  } catch (error) {
    ignoreExpected(error, 'private mode refuses the storage')
    // private mode: the reload then meets the same worker, which is no worse
  }
  return next
}

export const WORKER_GENERATION_KEY = KEY
