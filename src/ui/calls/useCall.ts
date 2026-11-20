import { useQuery } from '@tanstack/react-query'
import { useEffect, useReducer, useSyncExternalStore } from 'react'

import { claimPage } from '@/app/twakeSpace'
import { type FrameState } from '@/application/useCases/callFrameJoin'
import { type CallControls } from '@/application/useCases/calls'
import {
  DEFAULT_CALL_CHOICE,
  type CallChoice,
  type CallError,
  type MeetActionError
} from '@/domain/call'

import { useChatApp } from '../chatAppContext'
import { callQuery } from '../queries'
import { type Translate } from '../useI18n'

/**
 * How a call is joined by default (a ring, a voice room): microphone on,
 * camera off. The screen before a call sends its own switches. The room
 * decides the encryption (D430).
 */
export function joinChoice(): CallChoice {
  return {
    ...DEFAULT_CALL_CHOICE,
    withMicrophone: true,
    withCamera: false
  }
}

export const describeCallError = (
  error: CallError | MeetActionError,
  t: Translate
): string => t(`call.error.${error}`)

/**
 * Re-renders when someone joins or leaves a call, or the user does: all a
 * screen around the call needs. The queries of the calls are fetched again
 * then, once for the app (LiveUpdates). Never each time someone starts
 * talking: the room list would draw again with every word.
 */
export function useCallUpdates(controls: CallControls | null): void {
  const [, refresh] = useReducer((count: number) => count + 1, 0)
  useEffect(() => controls?.subscribeMembers(refresh), [controls])
}

/** Re-renders on every change of the media too: tracks, speakers, captions. */
export function useCallMediaUpdates(controls: CallControls | null): void {
  const [, refresh] = useReducer((count: number) => count + 1, 0)
  useEffect(() => controls?.subscribe(refresh), [controls])
}

const noSubscription = (): (() => void) => () => undefined

/**
 * The user is in the call of this room, from this device. Re-renders only
 * when that changes, not at each track or speaker.
 */
export function useIsInCall(roomId: string): boolean {
  const { app } = useChatApp()
  const controls = app.calls.callControls
  return useSyncExternalStore(
    controls?.subscribe ?? noSubscription,
    () =>
      controls?.currentRoomId() === roomId || controls?.frameRoomId() === roomId
  )
}

/**
 * Inside Twake Space (D47), a call or a ring takes its whole page: Chat asks
 * it to grow the frame while `isWanted`, and gives the page back after.
 */
export function useFullPage(isWanted: boolean): void {
  useEffect(() => (isWanted ? claimPage() : undefined), [isWanted])
}

/**
 * The state of the call in a frame of Meet (D657): `none` without one or
 * without calls. Re-renders at each change.
 */
export function useFrameState(): FrameState {
  const { app } = useChatApp()
  const controls = app.calls.callControls
  return useSyncExternalStore(
    controls?.subscribe ?? noSubscription,
    () => controls?.frameState() ?? 'none'
  )
}

/** The room of the call in a frame of Meet, null without one. */
export function useFrameRoomId(): string | null {
  const { app } = useChatApp()
  const controls = app.calls.callControls
  return useSyncExternalStore(
    controls?.subscribe ?? noSubscription,
    () => controls?.frameRoomId() ?? null
  )
}

/**
 * The room of the call the user is in, or whose frame of Meet is opening
 * (D660); null outside a call.
 */
export function useCallRoomId(): string | null {
  const { app } = useChatApp()
  const controls = app.calls.callControls
  return useSyncExternalStore(
    controls?.subscribe ?? noSubscription,
    () => controls?.currentRoomId() ?? controls?.frameRoomId() ?? null
  )
}

export function useCall(roomId: string): {
  peopleCount: number
  isJoined: boolean
} | null {
  const { app, accountKey } = useChatApp()
  const controls = app.calls.callControls
  useCallUpdates(controls)
  const { data } = useQuery(callQuery(app, accountKey, roomId))
  return controls ? (data ?? { peopleCount: 0, isJoined: false }) : null
}
