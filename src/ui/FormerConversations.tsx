import { useQuery } from '@tanstack/react-query'
import { useEffect, type ReactElement } from 'react'
import { Link as RouterLink, useNavigate } from 'react-router'

import { Button, Link, Typography } from '@linagora/twake-mui'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type ConversationLink } from '@/domain/roomManagement'
import { type BannerItem } from '@/ds/BannerStack/BannerStack'
import { Stack } from '@/ds/Stack/Stack'

import { inputOf } from './analyticsCapture'
import { useChatApp } from './chatAppContext'
import { conversationOfQuery, membersQuery, roomListQuery } from './queries'
import { roomLabel } from './rankRooms'
import { useI18n } from './useI18n'

/** The address of a room in the app. */
const roomPath = (roomId: string): string =>
  `/rooms/${encodeURIComponent(roomId)}`

/**
 * What the screen knows of the room as a room of two (PR #1379): the link
 * to the conversation with its person, the person's name, and the list.
 * Null until all are there, or when the room leads to no person.
 *
 * How it works: three TanStack Query reads, shared with the rest of the
 * pane (the list, the members); the conversation is read only once the room
 * is in the list, as before the client does not hold it.
 */
function useConversationOf(roomId: string): {
  link: ConversationLink
  peerName: string
  entries: readonly RoomListEntry[]
} | null {
  const { app, accountKey } = useChatApp()
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  const isListed = entries.some(entry => entry.room.id === roomId)
  const { data: link } = useQuery(
    conversationOfQuery(app, accountKey, roomId, isListed)
  )
  // The same read as the pane's own (useConversationRoom): no request more
  const { data: members } = useQuery(membersQuery(app, accountKey, roomId))
  const peerName = members?.find(person => person.userId === link?.peerId)
  if (!link || !peerName) return null
  return { link, peerName: peerName.name, entries }
}

/**
 * Asks once per opened room that it be adopted as the conversation with its
 * person, when it is one (PR #1379); never waited for, never shown.
 *
 * How it works: an Effect, as the room shown is the outside world to keep in
 * step with the server; it runs again only for another room, or once the
 * room comes into the list (before, the client does not hold it).
 *
 * Used by: ChatPane.
 */
export function useAdoptOnOpen(roomId: string): void {
  const { app, accountKey } = useChatApp()
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  const isListed = entries.some(entry => entry.room.id === roomId)
  useEffect(() => {
    // The use case never fails; nothing to tell the user if it did
    if (isListed) void app.rooms.adoptConversation(roomId).catch(() => null)
  }, [app, roomId, isListed])
}

/**
 * In an old group of two whose conversation with the person goes on in
 * another room: a notice of the bar under the header, « Open » goes there.
 * Nothing is blocked: the history and the composer stay.
 *
 * How it works: reads `useConversationOf`; `navigate` opens the room (inside
 * Twake Space, StayInFrame opens it in a tab of Chat, D144).
 *
 * Used by: ChatPaneTop (the bar of notices).
 */
export function useConversationBanner(roomId: string): BannerItem | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  const navigate = useNavigate()
  const found = useConversationOf(roomId)
  if (!found || found.link.conversationRoomId === roomId) return null
  const target = found.link.conversationRoomId
  return {
    key: 'conversation-elsewhere',
    // Information only: any safety notice comes first
    priority: 4,
    'data-testid': 'conversation-elsewhere',
    content: t('chat.conversationElsewhere', { name: found.peerName }),
    actions: (
      <Button
        size="small"
        data-testid="conversation-elsewhere-open"
        onClick={event => {
          app.tracking.trackUiAction({
            name: 'direct_conversation_opened_from_banner',
            roomId,
            input: inputOf(event.nativeEvent)
          })
          void navigate(roomPath(target))
        }}
      >
        {t('chat.openConversation')}
      </Button>
    )
  }
}

/**
 * At the top of the conversation with a person: « Earlier conversations
 * with X », a link to each of their other rooms of two that hold messages,
 * named as the list names it, with the date of its last message.
 *
 * Used by: TimelineHead.
 */
export function FormerConversations({
  roomId
}: {
  roomId: string
}): ReactElement | null {
  const { t, lang } = useI18n()
  const { app } = useChatApp()
  const found = useConversationOf(roomId)
  if (!found || found.link.conversationRoomId !== roomId) return null
  // ponytail: a room the list does not hold has no name to show; left out
  const former = found.entries.filter(entry =>
    found.link.formerRoomIds.includes(entry.room.id)
  )
  if (former.length === 0) return null
  return (
    <Stack
      direction="row"
      align="center"
      justify="center"
      wrap
      gap={1}
      paddingY={1}
      data-testid="former-conversations"
    >
      <Typography variant="body2" color="text.secondary">
        {t('chat.formerConversations', { name: found.peerName })}
      </Typography>
      {former.map(entry => (
        <Typography key={entry.room.id} variant="body2" component="span">
          <Link
            component={RouterLink}
            to={roomPath(entry.room.id)}
            data-testid="former-conversation"
            onClick={event => {
              app.tracking.trackUiAction({
                name: 'former_conversation_opened',
                roomId,
                input: inputOf(event.nativeEvent)
              })
            }}
          >
            {roomLabel(entry)}
          </Link>
          {entry.lastMessage
            ? ` · ${new Date(entry.lastMessage.sentAt).toLocaleDateString(lang)}`
            : null}
        </Typography>
      ))}
    </Stack>
  )
}
