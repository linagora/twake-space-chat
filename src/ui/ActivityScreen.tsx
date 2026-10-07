import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import {
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Typography
} from '@linagora/twake-mui'

import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { SectionTitle } from '@/ds/SectionTitle/SectionTitle'
import { Stack } from '@/ds/Stack/Stack'
import { ThreadCard } from '@/ds/ThreadCard/ThreadCard'

import { BackToList } from './BackToList'
import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { formatAge } from './format'
import { useI18n } from './useI18n'

const roomPath = (roomId: string, query: string): string =>
  `/rooms/${encodeURIComponent(roomId)}?${query}`

/** Mentions of the user and the threads they follow, across the rooms. */
export function ActivityScreen(): ReactElement {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const { data: activity } = useQuery({
    queryKey: ['activity', accountKey],
    queryFn: () => app.fetchActivity()
  })
  const now = Date.now()

  return (
    <Stack grow data-testid="activity">
      <PaneHeader
        level={1}
        focusKey="activity"
        navigation={<BackToList />}
        title={t('activity.title')}
      />
      <Stack grow scroll paddingX={2} paddingY={1} gap={2}>
        <SectionTitle>{t('activity.mentions')}</SectionTitle>
        <List dense>
          {activity?.mentions.length === 0 ? (
            <Typography variant="body2" color="text.secondary" component="li">
              {t('activity.noMention')}
            </Typography>
          ) : null}
          {activity?.mentions.map(({ roomId, roomName, message }) => (
            <ListItem key={message.id} disablePadding>
              <ListItemButton
                data-testid="activity-mention"
                onClick={() => {
                  void navigate(
                    roomPath(roomId, `event=${encodeURIComponent(message.id)}`)
                  )
                }}
              >
                <PersonAvatar
                  name={message.senderName}
                  mxcUrl={message.senderAvatarUrl}
                  size={32}
                />
                <ListItemText
                  primary={message.text || t('chat.undecryptable')}
                  secondary={`${message.senderName} · ${roomName} · ${formatAge(message.sentAt, now, lang)}`}
                  slotProps={{ primary: { noWrap: true } }}
                />
              </ListItemButton>
            </ListItem>
          ))}
        </List>
        <Stack gap={1}>
          <SectionTitle>{t('activity.threads')}</SectionTitle>
          {activity?.threads.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              {t('activity.noThread')}
            </Typography>
          ) : null}
          {activity?.threads.map(({ roomId, roomName, thread }) => (
            <ThreadCard
              key={thread.threadId}
              data-testid="activity-thread"
              title={`${thread.title || t('chat.thread')} · ${roomName}`}
              countLabel={t('chat.messageCount', {
                smart_count: thread.replyCount
              })}
              lastAuthor={thread.lastReply?.senderName ?? null}
              lastText={thread.lastReply?.text ?? null}
              lastWhen={
                thread.lastReply
                  ? formatAge(thread.lastReply.sentAt, now, lang)
                  : null
              }
              resolvedLabel={
                thread.isResolved ? t('chat.threadResolved') : undefined
              }
              isUnread={thread.unread.unreadCount > 0}
              unreadLabel={t('rooms.unread', {
                smart_count: thread.unread.unreadCount
              })}
              onClick={() => {
                void navigate(
                  roomPath(
                    roomId,
                    `thread=${encodeURIComponent(thread.threadId)}`
                  )
                )
              }}
            />
          ))}
        </Stack>
      </Stack>
    </Stack>
  )
}
