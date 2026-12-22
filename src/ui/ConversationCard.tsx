import { type ComponentProps, type ReactElement } from 'react'

import { ChatPaneEmptyCard, emptyCardForRoom } from './ChatPaneEmptyCard'
import { type useConversationRoom } from './useConversationRoom'

type Room = ReturnType<typeof useConversationRoom>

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
