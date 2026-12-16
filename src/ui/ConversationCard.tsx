import { type ComponentProps, type ReactElement } from 'react'

import { ChatPaneEmptyCard, emptyCardForRoom } from './ChatPaneEmptyCard'
import { type useConversationRoom } from './useConversationRoom'

type Room = ReturnType<typeof useConversationRoom>

/**
 * The card of a room that has little or nothing in it (created, joined, empty
 * direct room, assistant, broadcast): which card is decided by
 * `emptyCardForRoom`, the room's own data fills it.
 * Used by: ConversationPane.
 */
export function ConversationCard({
  room,
  roomId,
  isEmbedded,
  isEmpty,
  isAssistantRoom,
  broadcastActions
}: {
  room: Room
  roomId: string
  isEmbedded: boolean
  isEmpty: boolean
  isAssistantRoom: boolean
  broadcastActions: ComponentProps<typeof ChatPaneEmptyCard>['broadcastActions']
}): ReactElement {
  return (
    <ChatPaneEmptyCard
      card={emptyCardForRoom(room, { isEmbedded, isEmpty, isAssistantRoom })}
      roomId={roomId}
      isInline={room.isCardInline}
      isEmpty={isEmpty}
      isDirect={room.isDirect}
      listedRoom={room.listedRoom}
      permissions={room.permissions}
      broadcastActions={broadcastActions}
    />
  )
}
