import { type ReactElement } from 'react'
import { useLocation } from 'react-router'

import { CallCover } from '@/ds/CallLayout/CallLayout'

import { CallView } from './CallView'
import { IncomingCallBanner } from './IncomingCallBanner'
import { useCallRoomId, useFullPage } from './useCall'

/** The room the frame of Twake Space shows, from `/embed/rooms/:roomId`. */
function shownRoomId(pathname: string): string | null {
  const match = /^\/embed\/rooms\/([^/?#]+)/.exec(pathname)
  return match?.[1] ? decodeURIComponent(match[1]) : null
}

/**
 * The calls inside Twake Space (D110), whatever room the frame shows: every
 * call rings there, and the call takes the whole page of Space while it
 * lasts. The call of the room shown is drawn by its conversation; the call
 * of another room, answered here, over the frame.
 */
export function EmbedCall(): ReactElement {
  const callRoomId = useCallRoomId()
  const shown = shownRoomId(useLocation().pathname)
  useFullPage(callRoomId !== null)
  return (
    <>
      <IncomingCallBanner isEmbedded />
      {callRoomId !== null && callRoomId !== shown ? (
        <CallCover data-testid="embed-call">
          <CallView roomId={callRoomId} fills="always" />
        </CallCover>
      ) : null}
    </>
  )
}
