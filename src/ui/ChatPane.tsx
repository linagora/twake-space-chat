import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { BackToList } from './BackToList'
import { ConversationPane, type ChatPaneProps } from './ConversationPane'
import { useChatApp } from './chatAppContext'
import { ForumView } from './lazyPanels'
import { roomListQuery } from './queries'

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
