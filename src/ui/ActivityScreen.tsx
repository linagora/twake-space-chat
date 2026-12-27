import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'

import { CheckCircle, Icon, Phone, Star } from '@linagora/twake-icons'
import { List, Typography } from '@linagora/twake-mui'

import { isTeamsTab } from '@/app/teamsTab'
import {
  buildFeed,
  filterFeed,
  groupByDay,
  searchFeed,
  type FeedFilter,
  type FeedItem
} from '@/domain/activityFeed'
import { computeTotalUnread, isUnread } from '@/domain/readState'
import { ActivityDay, ActivityItem } from '@/ds/ActivityItem/ActivityItem'
import { useDense } from '@/ds/Density/Density'
import { FilterChips } from '@/ds/FilterChips/FilterChips'
import { HoverActionItem } from '@/ds/HoverActionItem/HoverActionItem'
import { IconAction } from '@/ds/IconAction/IconAction'
import { toPlainText } from '@/ds/InlineMarkdown/parseInlineMarkdown'
import { ListRowButton } from '@/ds/ListRow/ListRow'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import { ResolvedMark } from '@/ds/ResolvedMark/ResolvedMark'
import { roomAvatarSize, UnreadBadge } from '@/ds/RoomRow/RoomRow'
import { SidebarHeader } from '@/ds/SidebarHeader/SidebarHeader'
import { Stack } from '@/ds/Stack/Stack'
import { DoneAll } from '@/ds/icons'

import { BackToList } from './BackToList'
import { PersonAvatar } from './PersonAvatar'
import { useHasCalls } from './calls/useHasCalls'
import { useChatApp } from './chatAppContext'
import { createBase } from './createPath'
import { useDisplayPreferences } from './displayPreferences'
import { formatTime } from './format'
import { SectionsMenu } from './lazyPanels'
import { chatKeys, roomListQuery, savedQuery } from './queries'
import { useI18n } from './useI18n'

const FILTERS: FeedFilter[] = ['all', 'unread', 'mentions', 'replies', 'saved']

const roomPath = (item: FeedItem): string => {
  const base = `/rooms/${encodeURIComponent(item.roomId)}`
  return item.target === null
    ? base
    : `${base}?${new URLSearchParams(item.target).toString()}`
}

function CallBackAction({ item }: { item: FeedItem }): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const navigate = useNavigate()
  return (
    <IconAction
      size="small"
      label={t('activity.callBack')}
      data-testid="missed-call-back"
      onClick={() => {
        app.tracking.trackUiAction({
          name: 'activity_missed_call_back',
          roomId: item.roomId,
          input: 'pointer'
        })
        void navigate(`/rooms/${encodeURIComponent(item.roomId)}?call=start`)
      }}
    >
      <Icon icon={Phone} size={20} />
    </IconAction>
  )
}

function RowAction({ item }: { item: FeedItem }): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const hasCalls = useHasCalls()
  const queryClient = useQueryClient()
  if (item.kind === 'unread') {
    return (
      <IconAction
        size="small"
        label={t('activity.markRoomRead', { name: item.roomName })}
        data-testid="inbox-mark-read"
        onClick={() => {
          void app.rooms.markRoomAsRead(item.roomId, 'pointer')
        }}
      >
        <Icon icon={CheckCircle} size={20} />
      </IconAction>
    )
  }
  if (item.canCallBack && hasCalls) return <CallBackAction item={item} />
  if (item.kind !== 'saved') return null
  return (
    <IconAction
      size="small"
      label={t('chat.unsave')}
      data-testid="saved-unsave"
      onClick={() => {
        const target = item.target
        if (target === null || !('event' in target)) return
        void app.messages
          .setSaved(item.roomId, target.event, false, 'pointer')
          .then(() =>
            queryClient.invalidateQueries({
              queryKey: chatKeys.saved(accountKey)
            })
          )
      }}
    >
      <Icon icon={Star} size={20} />
    </IconAction>
  )
}

const ROW_TEST_IDS: Partial<Record<FeedItem['kind'], string>> = {
  unread: 'inbox-room',
  saved: 'saved-message'
}

const OPEN_EVENTS = {
  unread: 'inbox_room_opened',
  saved: 'saved_message_opened',
  reaction: 'activity_reaction_opened',
  missed_call: 'activity_missed_call_opened'
} as const

type Translate = ReturnType<typeof useI18n>['t']

function actionText(item: FeedItem, t: Translate): string {
  if (item.kind !== 'unread')
    return t(`activity.action.${item.kind}`, { emoji: item.emoji ?? '' })
  return item.isMarkedUnread === true
    ? t('rooms.markedUnread')
    : t('rooms.unread', { smart_count: item.count })
}

const roomText = (item: FeedItem): string =>
  item.threadTitle
    ? `${toPlainText(item.threadTitle)} · ${item.roomName}`
    : item.roomName

function quoteText(item: FeedItem, t: Translate): string | null {
  if (item.quote !== null) return item.quote || t('chat.undecryptable')
  return item.kind === 'saved' ? t('activity.savedNotLoaded') : null
}

function ActivityRow({ item }: { item: FeedItem }): ReactElement {
  const { t, lang } = useI18n()
  const isDense = useDense()
  const { app } = useChatApp()
  const navigate = useNavigate()
  const { clock } = useDisplayPreferences()
  const open = (): void => {
    if (item.kind in OPEN_EVENTS) {
      app.tracking.trackUiAction({
        name: OPEN_EVENTS[item.kind as keyof typeof OPEN_EVENTS],
        roomId: item.roomId,
        input: 'pointer'
      })
    }
    void navigate(roomPath(item))
  }
  return (
    <HoverActionItem
      data-testid={ROW_TEST_IDS[item.kind] ?? `activity-${item.kind}`}
      action={<RowAction item={item} />}
    >
      <ListRowButton
        alignItems="flex-start"
        data-testid="activity-open"
        onClick={open}
      >
        <ActivityItem
          avatar={
            <PersonAvatar
              name={item.actorName ?? item.roomName}
              mxcUrl={item.actorAvatarUrl}
              size={roomAvatarSize(0, isDense)}
            />
          }
          actor={item.actorName}
          action={
            <>
              {actionText(item, t)}
              {item.isResolved ? (
                <ResolvedMark label={t('chat.threadResolved')} />
              ) : null}
            </>
          }
          time={formatTime(item.at, lang, clock)}
          room={roomText(item)}
          quote={quoteText(item, t)}
        />
      </ListRowButton>
    </HoverActionItem>
  )
}

function MarkAllRead({ roomIds }: { roomIds: string[] }): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  return (
    <IconAction
      size="small"
      color="primary"
      label={t('activity.markAllRead')}
      data-testid="inbox-mark-all-read"
      disabled={roomIds.length === 0}
      onClick={() => {
        roomIds.forEach(roomId => {
          void app.rooms.markRoomAsRead(roomId, 'pointer')
        })
      }}
    >
      <DoneAll width={20} height={20} fill="currentColor" aria-hidden />
    </IconAction>
  )
}

function ActivityBody({
  shown,
  filter,
  query
}: {
  shown: FeedItem[]
  filter: FeedFilter
  query: string
}): ReactElement {
  const { t, lang } = useI18n()
  const dayLabel = (day: 'today' | 'yesterday' | number): string => {
    if (day === 'today') return t('activity.today')
    if (day === 'yesterday') return t('activity.yesterday')
    return new Intl.DateTimeFormat(lang, { dateStyle: 'long' }).format(day)
  }
  const hasSearch = query.trim() !== ''
  const emptyText = hasSearch
    ? t('activity.noMatch')
    : t(`activity.empty.${filter}`)
  const statusText =
    shown.length === 0
      ? emptyText
      : t('activity.found', { smart_count: shown.length })
  return (
    <Stack
      grow
      scroll
      barOnScroll
      scrollbarGutter="stable both-edges"
      paddingY={1}
      gap={2}
    >
      <LiveStatus text={!hasSearch && filter === 'all' ? '' : statusText} />
      {shown.length === 0 ? (
        <Stack padding={2} data-testid="activity-empty">
          <Typography variant="body2" color="text.secondary">
            {emptyText}
          </Typography>
        </Stack>
      ) : null}
      {groupByDay(shown, Date.now()).map(({ day, items }) => (
        <Stack key={String(day)} component="section">
          <Stack paddingX={2}>
            <ActivityDay>{dayLabel(day)}</ActivityDay>
          </Stack>
          <List dense disablePadding>
            {items.map(item => (
              <ActivityRow key={item.id} item={item} />
            ))}
          </List>
        </Stack>
      ))}
    </Stack>
  )
}

export function ActivityScreen(): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { pathname } = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const filter =
    FILTERS.find(value => value === searchParams.get('filter')) ?? 'all'
  const [query, setQuery] = useState('')
  const { data: activity } = useQuery({
    queryKey: chatKeys.activity(accountKey),
    queryFn: () => app.notifications.fetchActivity()
  })
  const { data: saved = [] } = useQuery(savedQuery(app, accountKey))
  const { data: rooms = [] } = useQuery(roomListQuery(app, accountKey))
  const inbox = rooms.filter(entry => isUnread(entry.unread))
  const { mentionCount } = computeTotalUnread(rooms.map(e => e.unread))
  const feed = buildFeed(
    activity,
    inbox.map(({ room, unread, lastMessage }) => ({
      roomId: room.id,
      roomName: room.name,
      unreadCount: unread.unreadCount,
      isMarkedUnread: unread.isMarkedUnread,
      lastMessage
    })),
    saved
  )
  const shown = searchFeed(filterFeed(feed, filter), query)

  return (
    <Stack grow data-testid="activity">
      <SidebarHeader
        focusKey="activity"
        navigation={
          isTeamsTab() ? (
            <SectionsMenu />
          ) : (
            <BackToList wideTo={createBase(pathname) || '/'} />
          )
        }
        title={t('activity.title')}
        titleBadge={
          mentionCount > 0 ? (
            <UnreadBadge
              count={mentionCount}
              hasMention={false}
              isMuted
              label={t('activity.mentionCount', { smart_count: mentionCount })}
              data-testid="activity-count"
            />
          ) : undefined
        }
        actions={<MarkAllRead roomIds={inbox.map(({ room }) => room.id)} />}
        search={{
          placeholder: t('rooms.search'),
          value: query,
          onChange: event => {
            setQuery(event.target.value)
          },
          onClear: () => {
            setQuery('')
          },
          componentsProps: {
            inputBase: { inputProps: { 'data-testid': 'activity-search' } }
          }
        }}
      />
      <FilterChips
        scrollLabels={{
          more: t('common.moreFilters'),
          back: t('common.previousFilters')
        }}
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
          setSearchParams(
            previous => {
              const next = new URLSearchParams(previous)
              if (value === 'all') next.delete('filter')
              else next.set('filter', value)
              return next
            },
            { replace: true }
          )
        }}
      />
      <ActivityBody shown={shown} filter={filter} query={query} />
    </Stack>
  )
}
