import { isEmbedded } from '@/app/embedSignIn'
import { type InputMethod } from '@/application/analytics/events'
import {
  type CallChoice,
  type CallJoinResult,
  type CallTile
} from '@/domain/call'

import { useChatApp } from '../chatAppContext'
import { useDevFlag } from '../devFlags'
import { useDisplayPreferences } from '../displayPreferences'
import { showToast } from '../toasts'
import { useI18n } from '../useI18n'
import { dropCallWindow, requestCallWindow } from './popOut'

function useInMeetFrame(): boolean {
  const [isMeetIframe] = useDevFlag('meetIframe')
  return isMeetIframe && !isEmbedded()
}

export function useJoinCall(): (
  roomId: string,
  choice: CallChoice,
  isDirect: boolean,
  input: InputMethod,
  threadRoot?: string
) => Promise<CallJoinResult> | undefined {
  const { app } = useChatApp()
  const { t } = useI18n()
  const inFrame = useInMeetFrame()
  return (roomId, choice, isDirect, input, threadRoot) => {
    const controls = app.calls.callControls
    if (!controls) return undefined
    return (async () => {
      let result: CallJoinResult | undefined
      try {
        result = await controls.join(
          roomId,
          choice,
          isDirect,
          input,
          threadRoot,
          inFrame
        )
      } finally {
        if (!result?.ok) dropCallWindow()
      }
      if (result.ok && !inFrame && refused(controls, choice)) {
        showToast({ message: t('call.error.media_failed'), isError: true })
      }
      return result
    })()
  }
}

function refused(
  controls: { media?: { tiles: () => readonly CallTile[] } },
  choice: CallChoice
): boolean {
  const self = controls.media
    ?.tiles()
    .find(tile => tile.isLocal && !tile.isScreen)
  if (!self) return false
  return (
    (choice.withMicrophone && self.isMuted) ||
    (choice.withCamera && !self.hasVideo)
  )
}

export function useCallWindowAtClick(): () => void {
  const { popOutCalls } = useDisplayPreferences()
  const inFrame = useInMeetFrame()
  return () => {
    if (popOutCalls && !inFrame && !isEmbedded()) requestCallWindow()
  }
}
