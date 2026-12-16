import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { BackToList } from './BackToList'
import { ConversationPane, type ChatPaneProps } from './ConversationPane'
import { useChatApp } from './chatAppContext'
import { ForumView } from './forum/ForumView'
import { roomListQuery } from './queries'

/**
 * The centre of a room: its conversation, or, for a forum room (D945), its
 * posts. The room list says which; until it is read, or for a room it does
 * not hold (a preview), the conversation shows.
 *
 * Used by: RoomsScreen (the middle column, keyed by the room).
 */
export function ChatPane(props: ChatPaneProps): ReactElement {
  const { app, accountKey } = useChatApp()
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const listed = rooms?.find(entry => entry.room.id === props.roomId)?.room
  if (!listed?.isForum) return <ConversationPane {...props} />
  return (
    <ForumView
      roomId={props.roomId}
      roomName={listed.name}
      openPostId={props.openPostId ?? null}
      onOpenPost={props.onOpenThread}
      navigation={props.isEmbedded ? undefined : <BackToList />}
      onToggleInfo={props.onToggleInfo}
    />
  )
}
