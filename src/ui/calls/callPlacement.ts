// Where the call shows: in its room or in its window (D571). Kept above the
// screens, as the frame is mounted again from one screen to the next.
import { useSyncExternalStore } from 'react'

import {
  type CallPlacement,
  noCallPlacement,
  placeCall
} from '@/domain/callWindow'

import { useIsInCall } from './useCall'

let placement = noCallPlacement
const listeners = new Set<() => void>()

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function setPlacement(next: CallPlacement): void {
  if (
    next.detachedRoomId === placement.detachedRoomId &&
    next.shownRoomId === placement.shownRoomId
  ) {
    return
  }
  placement = next
  listeners.forEach(listener => {
    listener()
  })
}

export function useCallPlacement(): CallPlacement {
  return useSyncExternalStore(subscribe, () => placement)
}

/** What the screen shows now: leaving the room of the call detaches it. */
export function notePlacement(now: {
  shownRoomId: string | null
  callRoomId: string | null
}): void {
  setPlacement(placeCall(placement, now))
}

// The user moved the call: the button pressed goes with its view, so the next
// view of the call takes the focus. Never when the call moves by itself.
let isFocusAsked = false

export function detachCall(roomId: string): void {
  isFocusAsked = true
  setPlacement({ ...placement, detachedRoomId: roomId })
}

export function expandCall(): void {
  isFocusAsked = true
  setPlacement({ ...placement, detachedRoomId: null })
}

export function takeFocusRequest(): boolean {
  const wasAsked = isFocusAsked
  isFocusAsked = false
  return wasAsked
}

/** The call of this room shows in it, large, rather than in its window. */
export function useIsCallInRoom(roomId: string): boolean {
  const isInCall = useIsInCall(roomId)
  const { detachedRoomId } = useCallPlacement()
  return isInCall && detachedRoomId !== roomId
}
