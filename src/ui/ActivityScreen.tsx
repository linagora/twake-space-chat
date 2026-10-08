import { useQuery, useQueryClient } from '@tanstack/react-query'
import { type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { CheckCircle, Icon, Star } from '@linagora/twake-icons'
import {
  Button,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Typography
} from '@linagora/twake-mui'

import { isUnread } from '@/domain/readState'
import { HoverActionItem } from '@/ds/HoverActionItem/HoverActionItem'
import { IconAction } from '@/ds/IconAction/IconAction'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { SectionTitle } from '@/ds/SectionTitle/SectionTitle'
import { Stack } from '@/ds/Stack/Stack'
import { ThreadCard } from '@/ds/ThreadCard/ThreadCard'

import { BackToList } from './BackToList'
import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { formatAge } from './format'
import { chatKeys, roomListQuery, savedQuery } from './queries'
import { useI18n } from './useI18n'

const roomPath = (roomId: string, query: string): string =>
  `/rooms/${encodeURIComponent(roomId)}?${query}`

/** Mentions of the user and the threads they follow, across the rooms. */
export function ActivityScreen(): ReactElement {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: activity } = useQuery({
    queryKey: ['activity', accountKey],
    queryFn: () => app.notifications.fetchActivity()
  })
  const { data: saved = [] } = useQuery(savedQuery(app, accountKey))
  const { data: rooms = [] } = useQuery(roomListQuery(app, accountKey))
  const inbox = rooms.filter(entry => isUnread(entry.unread))
  const now = Date.now()

  return (
    <Stack grow data-testid="activity">
      <PaneHeader
        level={1}
        focusKey="activity"
        navigation={<BackToList />}
        title={t('activity.title')}
        actions={
          <Button
            size="small"
            data-testid="inbox-mark-all-read"
            disabled={inbox.length === 0}
            onClick={() => {
              inbox.forEach(({ room }) => {
                void app.rooms.markRoomAsRead(room.id, 'pointer')
              })
            }}
          >
            {t('activity.markAllRead')}
          </Button>
        }
      />
      <Stack grow scroll paddingX={2} paddingY={1} gap={2}>
        <SectionTitle>{t('activity.inbox')}</SectionTitle>
        <List dense data-testid="inbox">
          {inbox.length === 0 ? (
            <Typography variant="body2" color="text.secondary" component="li">
              {t('activity.noUnread')}
            </Typography>
          ) : null}
          {inbox.map(({ room, unread, lastMessage }) => (
            <HoverActionItem
              key={room.id}
              data-testid="inbox-room"
              action={
                <IconAction
                  label={t('activity.markRoomRead', { name: room.name })}
                  data-testid="inbox-mark-read"
                  onClick={() => {
                    void app.rooms.markRoomAsRead(room.id, 'pointer')
                  }}
                >
                  <Icon icon={CheckCircle} size={20} />
                </IconAction>
              }
            >
              <ListItemButton
                onClick={() => {
                  app.tracking.trackUiAction({
                    name: 'inbox_room_opened',
                    roomId: room.id,
                    input: 'pointer'
                  })
                  void navigate(`/rooms/${encodeURIComponent(room.id)}`)
                }}
              >
                <ListItemText
                  primary={room.name}
                  secondary={`${t('rooms.unread', { smart_count: unread.unreadCount })}${lastMessage ? ` · ${lastMessage.senderName}: ${lastMessage.text || t(`rooms.preview.${lastMessage.kind}`)}` : ''}`}
                  slotProps={{ primary: { noWrap: true } }}
                />
              </ListItemButton>
            </HoverActionItem>
          ))}
        </List>
        <SectionTitle>{t('activity.saved')}</SectionTitle>
        <List dense data-testid="saved-messages">
          {saved.length === 0 ? (
            <Typography variant="body2" color="text.secondary" component="li">
              {t('activity.noSaved')}
            </Typography>
          ) : null}
          {saved.map(({ roomId, roomName, eventId, savedAt, message }) => (
            <HoverActionItem
              key={`${roomId}${eventId}`}
              data-testid="saved-message"
              action={
                <IconAction
                  label={t('chat.unsave')}
                  data-testid="saved-unsave"
                  onClick={() => {
                    void app.messages
                      .setSaved(roomId, eventId, false, 'pointer')
                      .then(() =>
                        queryClient.invalidateQueries({
                          queryKey: chatKeys.saved(accountKey)
                        })
                      )
                  }}
                >
                  <Icon icon={Star} size={20} />
                </IconAction>
              }
            >
              <ListItemButton
                onClick={() => {
                  app.tracking.trackUiAction({
                    name: 'saved_message_opened',
                    roomId,
                    input: 'pointer'
                  })
                  void navigate(
                    roomPath(roomId, `event=${encodeURIComponent(eventId)}`)
                  )
                }}
              >
                <ListItemText
                  primary={
                    message
                      ? message.text ||
                        (message.attachment?.name ?? t('chat.undecryptable'))
                      : t('activity.savedNotLoaded')
                  }
                  secondary={`${message ? `${message.senderName} · ` : ''}${roomName} · ${formatAge(savedAt, now, lang)}`}
                  slotProps={{ primary: { noWrap: true } }}
                />
              </ListItemButton>
            </HoverActionItem>
          ))}
        </List>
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
        <SectionTitle>{t('activity.reactions')}</SectionTitle>
        <List dense>
          {activity?.reactions.length === 0 ? (
            <Typography variant="body2" color="text.secondary" component="li">
              {t('activity.noReaction')}
            </Typography>
          ) : null}
          {activity?.reactions.map(
            ({ roomId, roomName, key, senderName, reactedAt, message }) => (
              <ListItem key={`${message.id}${key}${senderName}`} disablePadding>
                <ListItemButton
                  data-testid="activity-reaction"
                  onClick={() => {
                    app.tracking.trackUiAction({
                      name: 'activity_reaction_opened',
                      roomId,
                      input: 'pointer'
                    })
                    void navigate(
                      roomPath(
                        roomId,
                        `event=${encodeURIComponent(message.id)}`
                      )
                    )
                  }}
                >
                  <ListItemText
                    primary={`${key} ${message.text || t('chat.undecryptable')}`}
                    secondary={`${senderName} · ${roomName} · ${formatAge(reactedAt, now, lang)}`}
                    slotProps={{ primary: { noWrap: true } }}
                  />
                </ListItemButton>
              </ListItem>
            )
          )}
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
