import { type CallError } from '@/domain/call'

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
