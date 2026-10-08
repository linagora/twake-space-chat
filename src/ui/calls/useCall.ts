import { useQuery } from '@tanstack/react-query'
import { useEffect, useReducer, useSyncExternalStore } from 'react'

import { claimPage } from '@/app/twakeSpace'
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
 * How a call is joined: without microphone nor camera, asked for once the
 * call shows (CallView); encrypted or not, unless the call going on decided.
 */
export function joinChoice(isEncrypted: boolean): CallChoice {
  return {
    ...DEFAULT_CALL_CHOICE,
    withMicrophone: false,
    withCamera: false,
    isEncrypted
  }
}

export const describeCallError = (
  error: CallError | MeetActionError,
  t: Translate
): string => t(`call.error.${error}`)

/**
 * Re-renders on every change of the calls (members, tracks, speakers). The
 * queries of the calls are fetched again when someone joins or leaves, once
 * for the app (LiveUpdates), not each time someone starts talking.
 */
export function useCallUpdates(controls: CallControls | null): void {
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
    () => controls?.currentRoomId() === roomId
  )
}

/**
 * Inside Twake Space (D47), a call or a ring takes its whole page: Chat asks
 * it to grow the frame while `isWanted`, and gives the page back after.
 */
export function useFullPage(isWanted: boolean): void {
  useEffect(() => (isWanted ? claimPage() : undefined), [isWanted])
}

/** The room of the call the user is in, null outside a call. */
export function useCallRoomId(): string | null {
  const { app } = useChatApp()
  const controls = app.calls.callControls
  return useSyncExternalStore(
    controls?.subscribe ?? noSubscription,
    () => controls?.currentRoomId() ?? null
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
