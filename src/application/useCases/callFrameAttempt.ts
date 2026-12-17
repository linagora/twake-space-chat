import { type CallError } from '@/domain/call'
import { type Result } from '@/domain/result'

export type Outcome = 'joined' | 'failed' | 'cancelled'

export interface Attempt {
  roomId: string
  isCancelled: () => boolean
  cancel: () => void
  markGone: () => void
  isGone: () => boolean
  close: () => void
  attach: (close: () => void) => void
  settle: (outcome: Outcome) => void
  outcome: Promise<Outcome>
}

export const newAttempt = (roomId: string): Attempt => {
  let real: (() => void) | null = null
  let isClosing = false
  let isCancelled = false
  let isGone = false
  let settle: (outcome: Outcome) => void = () => undefined
  const outcome = new Promise<Outcome>(resolve => {
    settle = resolve
  })
  return {
    roomId,
    isCancelled: () => isCancelled,
    outcome,
    settle,
    cancel: () => {
      isCancelled = true
    },
    markGone: () => {
      isGone = true
    },
    isGone: () => isGone,
    close: () => {
      if (isClosing) return
      isClosing = true
      real?.()
    },
    attach: close => {
      real = close
      if (isClosing) close()
    }
  }
}

export const cancelAttempt = (attempt: Attempt): void => {
  attempt.cancel()
  attempt.settle('cancelled')
  attempt.close()
}

export function makeJoinGate(): {
  stamp: () => number
  bump: (keepRoomId?: string) => void
  dedupe: (
    roomId: string,
    start: () => Promise<Result<CallError>>
  ) => Promise<Result<CallError>>
} {
  let epoch = 0
  let pending: { roomId: string; run: Promise<Result<CallError>> } | null = null
  return {
    stamp: () => epoch,
    bump: keepRoomId => {
      epoch += 1
      if (pending?.roomId !== keepRoomId) pending = null
    },
    dedupe: (roomId, start) => {
      if (pending?.roomId === roomId) return pending.run
      const entry = {
        roomId,
        run: start().finally(() => {
          if (pending === entry) pending = null
        })
      }
      pending = entry
      return entry.run
    }
  }
}

export async function firstVerdict(
  checks: ((roomId: string) => Promise<boolean>)[] = [],
  roomId: string,
  isCurrent: () => boolean
): Promise<'native' | 'stale' | 'frame'> {
  for (const keepsNative of checks) {
    const isNative = await keepsNative(roomId)
    if (!isCurrent()) return 'stale'
    if (isNative) return 'native'
  }
  return 'frame'
}
