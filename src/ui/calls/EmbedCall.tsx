import { type ReactElement } from 'react'
import { useLocation } from 'react-router'

import { CallCover } from '@/ds/CallLayout/CallLayout'

import { CallDeclinedNotice } from './CallDeclinedNotice'
import { CallSurface } from './CallSurface'
import { IncomingCallBanner } from './IncomingCallBanner'
import { useCallRoomId, useFullPage } from './useCall'

/**
 * The calls inside Twake Space (D110), whatever room the frame shows: every
 * call rings there, and the call takes the whole page of Space while it
 * lasts. On a room of the frame, the room of the call shows with its
 * conversation beside the call (`RoomsScreen`); elsewhere (the page that
 * creates a room), the call alone over the frame.
 */
export function EmbedCall(): ReactElement {
  const callRoomId = useCallRoomId()
  const isOnRoom = useLocation().pathname.startsWith('/embed/rooms/')
  useFullPage(callRoomId !== null)
  return (
    <>
      <IncomingCallBanner isEmbedded />
      <CallDeclinedNotice />
      {callRoomId !== null && !isOnRoom ? (
        <CallCover data-testid="embed-call">
          <CallSurface roomId={callRoomId} fills="always" layer="room" />
        </CallCover>
      ) : null}
    </>
  )
}
