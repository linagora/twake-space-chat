// Where the call shows: in its room, in its window (D571), or out of the tab in
// a window of the browser (D618). Kept above the screens, as the frame is
// mounted again from one screen to the next.
import { useSyncExternalStore } from 'react'

import {
  type CallPlacement,
  noCallPlacement,
  placeCall
} from '@/domain/callWindow'

import { useIsInCall } from './useCall'

/** The domain placement, and the room of the call popped out of the tab. */
interface StoredPlacement extends CallPlacement {
  poppedOutRoomId: string | null
}

let placement: StoredPlacement = { ...noCallPlacement, poppedOutRoomId: null }
const listeners = new Set<() => void>()

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function setPlacement(next: StoredPlacement): void {
  if (
    next.detachedRoomId === placement.detachedRoomId &&
    next.shownRoomId === placement.shownRoomId &&
    next.poppedOutRoomId === placement.poppedOutRoomId
  ) {
    return
  }
  placement = next
  listeners.forEach(listener => {
    listener()
  })
}

export function useCallPlacement(): StoredPlacement {
  return useSyncExternalStore(subscribe, () => placement)
}

/** What the screen shows now: leaving the room of the call detaches it. */
export function notePlacement(now: {
  shownRoomId: string | null
  callRoomId: string | null
}): void {
  // The pop out outlives the screens; a call that ended takes it along
  const poppedOutRoomId =
    now.callRoomId === null ? null : placement.poppedOutRoomId
  setPlacement({ ...placeCall(placement, now), poppedOutRoomId })
}

/**
 * The call went out of the tab, or came back: while out, neither its room
 * nor its window of the page draws it. Used by: PipCall.
 */
export function popCall(roomId: string | null): void {
  setPlacement({ ...placement, poppedOutRoomId: roomId })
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
  const { detachedRoomId, poppedOutRoomId } = useCallPlacement()
  return isInCall && detachedRoomId !== roomId && poppedOutRoomId !== roomId
}
