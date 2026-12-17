import { type ReactElement } from 'react'
import { useLocation } from 'react-router'

import { CallCover } from '@/ds/CallLayout/CallLayout'

import { CallDeclinedNotice } from './CallDeclinedNotice'
import { CallSurface } from './CallSurface'
import { IncomingCallBanner } from './IncomingCallBanner'
import { useCallRoomId, useFullPage } from './useCall'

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
