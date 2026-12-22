import { type ReactElement } from 'react'

import { CallSurface } from './calls/CallSurface'
import { detachCall } from './calls/callPlacement'
import { useChatApp } from './chatAppContext'

export function ChatPaneCall({
  roomId,
  isInCall,
  isEmbedded
}: {
  roomId: string
  isInCall: boolean
  isEmbedded: boolean
}): ReactElement | null {
  const { app } = useChatApp()
  if (!isInCall) return null
  return (
    <CallSurface
      roomId={roomId}
      layer="room"
      fills={isEmbedded ? 'always' : true}
      onDetach={
        isEmbedded
          ? undefined
          : () => {
              app.tracking.trackUiAction({
                name: 'call_window_changed',
                roomId,
                change: 'detached',
                input: 'pointer'
              })
              detachCall(roomId)
            }
      }
    />
  )
}
