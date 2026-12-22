import { useQuery } from '@tanstack/react-query'
import { useEffect, type ReactElement } from 'react'
import { Link as RouterLink, useNavigate } from 'react-router'

import { Button, Link, Typography } from '@linagora/twake-mui'

import { type ConversationLink } from '@/domain/roomManagement'
import { type BannerItem } from '@/ds/BannerStack/BannerStack'
import { Stack } from '@/ds/Stack/Stack'

import { inputOf } from './analyticsCapture'
import { useChatApp } from './chatAppContext'
import { conversationOfQuery, membersQuery, roomListQuery } from './queries'
import { roomLabel } from './rankRooms'
import { useI18n } from './useI18n'

const roomPath = (roomId: string): string =>
  `/rooms/${encodeURIComponent(roomId)}`

function useConversationOf(
  roomId: string
): { link: ConversationLink; peerName: string } | null {
  const { app, accountKey } = useChatApp()
  const { data: link } = useQuery(conversationOfQuery(app, accountKey, roomId))
  const { data: members } = useQuery(membersQuery(app, accountKey, roomId))
  const peerName = members?.find(person => person.userId === link?.peerId)
  if (!link || !peerName) return null
  return { link, peerName: peerName.name }
}

export function useAdoptOnOpen(roomId: string): void {
  const { app } = useChatApp()
  useEffect(() => {
    void app.rooms.adoptConversation(roomId).catch(() => null)
  }, [app, roomId])
}

export function useConversationBanner(roomId: string): BannerItem | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  const navigate = useNavigate()
  const found = useConversationOf(roomId)
  if (!found || found.link.conversationRoomId === roomId) return null
  const target = found.link.conversationRoomId
  return {
    key: 'conversation-elsewhere',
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

export function FormerConversations({
  roomId
}: {
  roomId: string
}): ReactElement | null {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const found = useConversationOf(roomId)
  const isHere = found?.link.conversationRoomId === roomId
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  const former = isHere
    ? entries.filter(entry => found.link.formerRoomIds.includes(entry.room.id))
    : []
  if (!found || former.length === 0) return null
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
