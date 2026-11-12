import { type InputMethod } from '@/application/analytics/events'
import { type CallChoice, type CallError } from '@/domain/call'
import { type Result } from '@/domain/result'

import { useChatApp } from '../chatAppContext'
import { useDevFlag } from '../devFlags'

/**
 * The one place that decides whether a call is drawn in the frame of Meet
 * (D657): the device switch `meetIframe` is on and the page was not loaded
 * under `/embed/` (Twake Space has no frame in v1, D661). It reads the switch
 * with `useDevFlag` (a store, so a change needs no reload) and gives back a
 * function that joins through the call controls with that choice. The controls
 * are read when it is called, not when it renders. Without controls it does
 * nothing and answers `undefined`.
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
) => Promise<Result<CallError>> | undefined {
  const { app } = useChatApp()
  const [isMeetIframe] = useDevFlag('meetIframe')
  const inFrame =
    isMeetIframe && !window.location.pathname.startsWith('/embed/')
  return (roomId, choice, isDirect, input, threadRoot) =>
    app.calls.callControls?.join(
      roomId,
      choice,
      isDirect,
      input,
      threadRoot,
      inFrame
    )
}
