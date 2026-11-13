import { type CallError } from '@/domain/call'

/**
 * Who is told when a try to open the call in a frame fails (D664): one
 * `emit` per failure, to every listener; `subscribe` answers its unsubscribe.
 */
export function makeFrameFailures(): {
  emit: (error: CallError) => void
  subscribe: (listener: (error: CallError) => void) => () => void
} {
  const listeners = new Set<(error: CallError) => void>()
  return {
    emit: error => {
      listeners.forEach(listener => {
        listener(error)
      })
    },
    subscribe: listener => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }
  }
}
