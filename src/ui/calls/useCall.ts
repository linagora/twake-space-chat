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

export function joinChoice(): CallChoice {
  return {
    ...DEFAULT_CALL_CHOICE,
    withMicrophone: true,
    withCamera: false
  }
}

export const describeCallError = (
  error: CallError | MeetActionError,
  t: Translate,
  status?: number
): string =>
  error === 'token_refused' && status === undefined
    ? t('call.error.token_failed')
    : t(`call.error.${error}`, { status })

export function useCallUpdates(controls: CallControls | null): void {
  const [, refresh] = useReducer((count: number) => count + 1, 0)
  useEffect(() => controls?.subscribeMembers(refresh), [controls])
}

export function useCallMediaUpdates(controls: CallControls | null): void {
  const [, refresh] = useReducer((count: number) => count + 1, 0)
  useEffect(() => controls?.subscribe(refresh), [controls])
}

const noSubscription = (): (() => void) => () => undefined

export function useIsInCall(roomId: string): boolean {
  const { app } = useChatApp()
  const controls = app.calls.callControls
  return useSyncExternalStore(
    controls?.subscribe ?? noSubscription,
    () =>
      controls?.currentRoomId() === roomId || controls?.frameRoomId() === roomId
  )
}

export function useFullPage(isWanted: boolean): void {
  useEffect(() => (isWanted ? claimPage() : undefined), [isWanted])
}

export function useFrameState(): FrameState {
  const { app } = useChatApp()
  const controls = app.calls.callControls
  return useSyncExternalStore(
    controls?.subscribe ?? noSubscription,
    () => controls?.frameState() ?? 'none'
  )
}

export function useFrameRoomId(): string | null {
  const { app } = useChatApp()
  const controls = app.calls.callControls
  return useSyncExternalStore(
    controls?.subscribe ?? noSubscription,
    () => controls?.frameRoomId() ?? null
  )
}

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
