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

/** A call drawn in the frame of Meet (D657): its switch, outside `/embed/`. */
function useInMeetFrame(): boolean {
  const [isMeetIframe] = useDevFlag('meetIframe')
  return isMeetIframe && !isEmbedded()
}

/**
 * The one place that decides whether a call is drawn in the frame of Meet
 * (D657): the device switch `meetIframe` is on and the page was not loaded
 * under `/embed/` (Twake Space has no frame in v1, D661). It reads the switch
 * with `useDevFlag` (a store, so a change needs no reload) and gives back a
 * function that joins through the call controls with that choice. The controls
 * are read when it is called, not when it renders. After an ok join it compares
 * the choice with the self tile (a join whose inputs the browser refused is
 * ok, listen-only) and toasts `call.error.media_failed` when the microphone
 * or camera asked is not live. A frame join has no tiles: no toast. Without controls it does
 * nothing and answers `undefined`. A failed join answers its code and, for a
 * refusal of the call server, the HTTP status (`CallJoinResult`).
 *
 * A failed join also closes the window asked at its click, if any
 * (`useCallWindowAtClick`).
 *
 * Used by: CallEntry (PreCallDialog), VoiceRooms (useToggleVoiceRoom),
 * IncomingCallBanner (answerRing).
 */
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
        // No call to fill the window asked at the click: the error shows in the page
        if (!result?.ok) dropCallWindow()
      }
      if (result.ok && !inFrame && refused(controls, choice)) {
        showToast({ message: t('call.error.media_failed'), isError: true })
      }
      return result
    })()
  }
}

/** True when the microphone or camera asked is not live on the self tile (no tiles: nothing to say). */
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

/**
 * The one place that decides whether the click that starts or joins a call
 * opens it in the window of the browser (« Pop calls out into a window »,
 * D821, D618): the switch of Settings › Personalization is on, the page is
 * not inside Twake Space (`/embed/`) and the call is not drawn in the frame
 * of Meet (D657). It gives back a function to call within the click, before
 * anything is awaited: it asks for the window there (`requestCallWindow`),
 * PipCall fills it once the call is up.
 *
 * Used by: usePreCallJoin, VoiceRooms (useToggleVoiceRoom),
 * IncomingCallBanner.
 */
export function useCallWindowAtClick(): () => void {
  const { popOutCalls } = useDisplayPreferences()
  const inFrame = useInMeetFrame()
  return () => {
    if (popOutCalls && !inFrame && !isEmbedded()) requestCallWindow()
  }
}
