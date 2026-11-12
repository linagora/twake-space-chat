import { type CallError } from '@/domain/call'
import { type Result } from '@/domain/result'

/** The try to open the frame of a room, and how it ends (D657). */

export type Outcome = 'joined' | 'failed' | 'cancelled'

/** One try to open the frame of a room, up to the user being in or not. */
export interface Attempt {
  roomId: string
  isCancelled: () => boolean
  cancel: () => void
  /** The frame said it left or failed: told to the try, whatever its step. */
  markGone: () => void
  isGone: () => boolean
  /** Same function for the whole try; closes the frame once, even if early. */
  close: () => void
  /** The frame is there: closes it at once if it was asked to close. */
  attach: (close: () => void) => void
  /** The first outcome wins. */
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

/** Ends the try for good: the frame is closed, the waiting join is released. */
export const cancelAttempt = (attempt: Attempt): void => {
  attempt.cancel()
  attempt.settle('cancelled')
  attempt.close()
}

/**
 * Bookkeeping of the joins asked in a frame: a count of the cancels, so that
 * a join that waited for a decision sees it moved; and the join in progress,
 * shared with a second ask of the same room (a double click opens one frame).
 */
export function makeJoinGate(): {
  stamp: () => number
  /** A cancel; the join of `keepRoomId` is the one calling and stays shared. */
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

/**
 * Asks the checks in order whether the room keeps the native call; stops at
 * the first yes, or as soon as the join is no longer current (`isCurrent`).
 */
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
