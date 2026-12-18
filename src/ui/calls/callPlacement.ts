import { useSyncExternalStore } from 'react'

import {
  type CallPlacement,
  noCallPlacement,
  placeCall
} from '@/domain/callWindow'

import { useIsInCall } from './useCall'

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

export function notePlacement(now: {
  shownRoomId: string | null
  callRoomId: string | null
}): void {
  const poppedOutRoomId =
    now.callRoomId === null ? null : placement.poppedOutRoomId
  setPlacement({ ...placeCall(placement, now), poppedOutRoomId })
}

export function popCall(roomId: string | null): void {
  setPlacement({ ...placement, poppedOutRoomId: roomId })
}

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

export function useIsCallInRoom(roomId: string): boolean {
  const isInCall = useIsInCall(roomId)
  const { detachedRoomId, poppedOutRoomId } = useCallPlacement()
  return isInCall && detachedRoomId !== roomId && poppedOutRoomId !== roomId
}
