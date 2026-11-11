import { type ReactElement } from 'react'

import { CallSurface } from './calls/CallSurface'
import { detachCall } from './calls/callPlacement'
import { useChatApp } from './chatAppContext'

/**
 * The call of the room, in its place of the CallLayout; nothing without one.
 * A room without a call mounts no call view (its own chunk).
 *
 * Used by: ChatPane (the `call` of its CallLayout).
 */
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
