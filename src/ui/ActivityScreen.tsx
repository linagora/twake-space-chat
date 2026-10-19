import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { CheckCircle, Icon, Star } from '@linagora/twake-icons'
import { Button, List, Typography } from '@linagora/twake-mui'

import {
  buildFeed,
  filterFeed,
  groupByDay,
  type FeedFilter,
  type FeedItem
} from '@/domain/activityFeed'
import { isUnread } from '@/domain/readState'
import { normalizeForSearch } from '@/domain/search'
import { ActivityItem } from '@/ds/ActivityItem/ActivityItem'
import { FilterChips } from '@/ds/FilterChips/FilterChips'
import { HoverActionItem } from '@/ds/HoverActionItem/HoverActionItem'
import { IconAction } from '@/ds/IconAction/IconAction'
import { ListRowButton } from '@/ds/ListRow/ListRow'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { ResolvedMark } from '@/ds/ResolvedMark/ResolvedMark'
import { UnreadBadge } from '@/ds/RoomRow/RoomRow'
import { SearchField } from '@/ds/SearchField/SearchField'
import { Stack } from '@/ds/Stack/Stack'
import { DoneAll } from '@/ds/icons'

import { BackToList } from './BackToList'
import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { chatKeys, roomListQuery, savedQuery } from './queries'
import { useI18n } from './useI18n'

const FILTERS: FeedFilter[] = ['all', 'unread', 'mentions', 'replies', 'saved']

const roomPath = (item: FeedItem): string => {
  const base = `/rooms/${encodeURIComponent(item.roomId)}`
  if (item.target === null) return base
  return 'event' in item.target
    ? `${base}?event=${encodeURIComponent(item.target.event)}`
    : `${base}?thread=${encodeURIComponent(item.target.thread)}`
}

/**
 * The Activity (D179), in the left column: what asks for the user across the
 * rooms (unread rooms, mentions, reactions to their messages, threads they
 * follow) and their saved messages, as one list by day that the chips filter.
 */
export function ActivityScreen(): ReactElement {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [filter, setFilter] = useState<FeedFilter>('all')
  const [query, setQuery] = useState('')
  const { data: activity } = useQuery({
    queryKey: ['activity', accountKey],
    queryFn: () => app.notifications.fetchActivity()
  })
  const { data: saved = [] } = useQuery(savedQuery(app, accountKey))
  const { data: rooms = [] } = useQuery(roomListQuery(app, accountKey))
  const inbox = rooms.filter(entry => isUnread(entry.unread))
  const feed = buildFeed(
    activity,
    inbox.map(({ room, unread, lastMessage }) => ({
      roomId: room.id,
      roomName: room.name,
      unreadCount: unread.unreadCount,
      lastMessage
    })),
    saved
  )
  const needle = normalizeForSearch(query.trim())
  // The search reads who, where and what was said
  const shown = filterFeed(feed, filter).filter(item =>
    normalizeForSearch(
      [item.actorName, item.roomName, item.threadTitle, item.quote].join(' ')
    ).includes(needle)
  )
  const total = filterFeed(feed, 'all').length
  const now = Date.now()
  const dayFormat = new Intl.DateTimeFormat(lang, { dateStyle: 'long' })
  const timeFormat = new Intl.DateTimeFormat(lang, { timeStyle: 'short' })

  const open = (item: FeedItem): void => {
    if (item.kind === 'unread') {
      app.tracking.trackUiAction({
        name: 'inbox_room_opened',
        roomId: item.roomId,
        input: 'pointer'
      })
    } else if (item.kind === 'saved') {
      app.tracking.trackUiAction({
        name: 'saved_message_opened',
        roomId: item.roomId,
        input: 'pointer'
      })
    } else if (item.kind === 'reaction') {
      app.tracking.trackUiAction({
        name: 'activity_reaction_opened',
        roomId: item.roomId,
        input: 'pointer'
      })
    }
    void navigate(roomPath(item))
  }
  const actionText = (item: FeedItem): string =>
    item.kind === 'unread'
      ? t('rooms.unread', { smart_count: item.count })
      : t(`activity.action.${item.kind}`, { emoji: item.emoji ?? '' })

  return (
    <Stack grow data-testid="activity">
      <PaneHeader
        isSidebar
        level={1}
        focusKey="activity"
        navigation={<BackToList />}
        title={t('activity.title')}
        titleBadge={
          <UnreadBadge
            count={total}
            hasMention={false}
            isMuted
            label={t('activity.count', { smart_count: total })}
            data-testid="activity-count"
          />
        }
        actions={
          // The text dark, the ticks blue, as the mockup
          <Button
            size="small"
            color="inherit"
            data-testid="inbox-mark-all-read"
            disabled={inbox.length === 0}
            startIcon={
              <Icon
                icon={DoneAll}
                size={16}
                color={
                  inbox.length === 0
                    ? undefined
                    : 'var(--twake-palette-primary-main)'
                }
              />
            }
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
      <Stack paddingX={1} paddingY={0.5}>
        <SearchField
          size="small"
          placeholder={t('rooms.search')}
          value={query}
          onChange={event => {
            setQuery(event.target.value)
          }}
          onClear={() => {
            setQuery('')
          }}
          componentsProps={{
            inputBase: { inputProps: { 'data-testid': 'activity-search' } }
          }}
        />
      </Stack>
      <FilterChips
        variant="outlined"
        label={t('activity.filters')}
        data-testid="activity-filter"
        value={filter}
        options={FILTERS.map(value => ({
          value,
          label: t(`activity.filter.${value}`)
        }))}
        onChange={value => {
          app.tracking.trackUiAction({
            name: 'activity_filter_changed',
            filter: value,
            input: 'pointer'
          })
          setFilter(value)
        }}
      />
      <Stack grow scroll paddingY={1} gap={2}>
        {shown.length === 0 ? (
          <Stack padding={2} data-testid="activity-empty">
            <Typography variant="body2" color="text.secondary">
              {needle === ''
                ? t(`activity.empty.${filter}`)
                : t('activity.emptySearch')}
            </Typography>
          </Stack>
        ) : null}
        {groupByDay(shown, now).map(({ day, items }) => (
          <Stack key={String(day)} component="section">
            <Stack paddingX={2}>
              <Typography
                variant="caption"
                component="h2"
                color="text.secondary"
              >
                {day === 'today'
                  ? t('activity.today')
                  : day === 'yesterday'
                    ? t('activity.yesterday')
                    : dayFormat.format(day)}
              </Typography>
            </Stack>
            {/* No line between the rows, as the mockup */}
            <List dense disablePadding>
              {items.map(item => (
                <HoverActionItem
                  key={item.id}
                  data-testid={
                    item.kind === 'unread'
                      ? 'inbox-room'
                      : item.kind === 'saved'
                        ? 'saved-message'
                        : `activity-${item.kind}`
                  }
                  action={
                    item.kind === 'unread' ? (
                      <IconAction
                        size="small"
                        label={t('activity.markRoomRead', {
                          name: item.roomName
                        })}
                        data-testid="inbox-mark-read"
                        onClick={() => {
                          void app.rooms.markRoomAsRead(item.roomId, 'pointer')
                        }}
                      >
                        <Icon icon={CheckCircle} size={20} />
                      </IconAction>
                    ) : item.kind === 'saved' ? (
                      <IconAction
                        size="small"
                        label={t('chat.unsave')}
                        data-testid="saved-unsave"
                        onClick={() => {
                          const target = item.target
                          if (target === null || !('event' in target)) return
                          void app.messages
                            .setSaved(
                              item.roomId,
                              target.event,
                              false,
                              'pointer'
                            )
                            .then(() =>
                              queryClient.invalidateQueries({
                                queryKey: chatKeys.saved(accountKey)
                              })
                            )
                        }}
                      >
                        <Icon icon={Star} size={20} />
                      </IconAction>
                    ) : null
                  }
                >
                  <ListRowButton
                    alignItems="flex-start"
                    onClick={() => {
                      open(item)
                    }}
                  >
                    <ActivityItem
                      avatar={
                        <PersonAvatar
                          name={item.actorName ?? item.roomName}
                          mxcUrl={item.actorAvatarUrl}
                          size={48}
                        />
                      }
                      actor={item.actorName}
                      action={
                        <>
                          {actionText(item)}
                          {item.isResolved ? (
                            <ResolvedMark label={t('chat.threadResolved')} />
                          ) : null}
                        </>
                      }
                      time={timeFormat.format(item.at)}
                      room={
                        item.threadTitle
                          ? `${item.threadTitle} · ${item.roomName}`
                          : item.roomName
                      }
                      quote={
                        item.quote === null
                          ? item.kind === 'saved'
                            ? t('activity.savedNotLoaded')
                            : null
                          : item.quote || t('chat.undecryptable')
                      }
                    />
                  </ListRowButton>
                </HoverActionItem>
              ))}
            </List>
          </Stack>
        ))}
      </Stack>
    </Stack>
  )
}
