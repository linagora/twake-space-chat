import { type Activity } from './activity'
import { messageTarget } from './message'
import { type RoomPreview } from './roomPreview'
import { type SavedMessage } from './savedMessages'
import { normalizeForSearch } from './search'

export type FeedKind =
  'unread' | 'mention' | 'reaction' | 'thread' | 'saved' | 'missed_call'

export type FeedFilter = 'all' | 'unread' | 'mentions' | 'replies' | 'saved'

export interface FeedItem {
  id: string
  kind: FeedKind
  roomId: string
  roomName: string
  at: number
  actorName: string | null
  actorAvatarUrl: string | null
  quote: string | null
  count: number
  isMarkedUnread?: boolean
  emoji: string | null
  threadTitle: string | null
  isResolved: boolean
  canCallBack?: true
  target: ReturnType<typeof messageTarget> | { thread: string } | null
}

export interface UnreadRoom {
  roomId: string
  roomName: string
  unreadCount: number
  isMarkedUnread?: boolean
  lastMessage: RoomPreview | null
}

export function buildFeed(
  activity: Activity | undefined,
  unread: readonly UnreadRoom[],
  saved: readonly SavedMessage[]
): FeedItem[] {
  const items: FeedItem[] = [
    ...unread.map((entry): FeedItem => ({
      id: `unread:${entry.roomId}`,
      kind: 'unread',
      roomId: entry.roomId,
      roomName: entry.roomName,
      at: entry.lastMessage?.sentAt ?? 0,
      actorName: entry.lastMessage?.senderName ?? null,
      actorAvatarUrl: entry.lastMessage?.senderAvatarUrl ?? null,
      quote: entry.lastMessage?.text ?? null,
      count: entry.unreadCount,
      ...(entry.isMarkedUnread === true && { isMarkedUnread: true }),
      emoji: null,
      threadTitle: null,
      isResolved: false,
      target: null
    })),
    ...(activity?.mentions ?? []).map(
      ({ roomId, roomName, message, threadId }): FeedItem => ({
        id: `mention:${message.id}`,
        kind: 'mention',
        roomId,
        roomName,
        at: message.sentAt,
        actorName: message.senderName,
        actorAvatarUrl: message.senderAvatarUrl,
        quote: message.text,
        count: 0,
        emoji: null,
        threadTitle: null,
        isResolved: false,
        target: messageTarget(message.id, threadId)
      })
    ),
    ...(activity?.reactions ?? []).map(
      ({
        roomId,
        roomName,
        key,
        senderName,
        senderAvatarUrl,
        reactedAt,
        message,
        threadId
      }): FeedItem => ({
        id: `reaction:${message.id}${key}${senderName}`,
        kind: 'reaction',
        roomId,
        roomName,
        at: reactedAt,
        actorName: senderName,
        actorAvatarUrl: senderAvatarUrl ?? null,
        quote: message.text,
        count: 0,
        emoji: key,
        threadTitle: null,
        isResolved: false,
        target: messageTarget(message.id, threadId)
      })
    ),
    ...(activity?.threads ?? []).map(
      ({ roomId, roomName, thread }): FeedItem => ({
        id: `thread:${thread.threadId}`,
        kind: 'thread',
        roomId,
        roomName,
        at: thread.lastReply?.sentAt ?? 0,
        actorName: thread.lastReply?.senderName ?? null,
        actorAvatarUrl: thread.lastReply?.senderAvatarUrl ?? null,
        quote: thread.lastReply?.text ?? null,
        count: thread.unread.unreadCount,
        emoji: null,
        threadTitle: thread.title,
        isResolved: thread.isResolved === true,
        target: { thread: thread.threadId }
      })
    ),
    ...(activity?.missedCalls ?? []).map((missed): FeedItem => ({
      id: `missed_call:${missed.eventId}`,
      kind: 'missed_call',
      roomId: missed.roomId,
      roomName: missed.roomName,
      at: missed.calledAt,
      actorName: missed.callerName,
      actorAvatarUrl: missed.callerAvatarUrl,
      quote: null,
      count: 0,
      emoji: null,
      threadTitle: null,
      isResolved: false,
      ...(missed.canCallBack ? { canCallBack: true as const } : {}),
      target: { event: missed.eventId }
    })),
    ...saved.map(
      ({ roomId, roomName, eventId, savedAt, message }): FeedItem => ({
        id: `saved:${roomId}${eventId}`,
        kind: 'saved',
        roomId,
        roomName,
        at: savedAt,
        actorName: message?.senderName ?? null,
        actorAvatarUrl: message?.senderAvatarUrl ?? null,
        quote: message
          ? message.text || (message.attachment?.name ?? '')
          : null,
        count: 0,
        emoji: null,
        threadTitle: null,
        isResolved: false,
        target: { event: eventId }
      })
    )
  ]
  return items.sort((a, b) => b.at - a.at)
}

const KINDS: Record<FeedFilter, readonly FeedKind[]> = {
  all: ['unread', 'mention', 'reaction', 'thread', 'missed_call'],
  unread: ['unread'],
  mentions: ['mention'],
  replies: ['thread'],
  saved: ['saved']
}

export function filterFeed(
  items: readonly FeedItem[],
  filter: FeedFilter
): FeedItem[] {
  return items.filter(item => KINDS[filter].includes(item.kind))
}

export function searchFeed(
  items: readonly FeedItem[],
  query: string
): FeedItem[] {
  const words = normalizeForSearch(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return [...items]
  return items.filter(item => {
    const text = normalizeForSearch(
      [item.actorName, item.roomName, item.threadTitle, item.quote].join(' ')
    )
    return words.every(word => text.includes(word))
  })
}

export interface FeedDay {
  day: 'today' | 'yesterday' | number
  items: FeedItem[]
}

export function groupByDay(items: readonly FeedItem[], now: number): FeedDay[] {
  const startOf = (ms: number): number => new Date(ms).setHours(0, 0, 0, 0)
  const today = startOf(now)
  const yesterday = startOf(today - 1)
  const days: FeedDay[] = []
  for (const item of items) {
    const start = startOf(item.at)
    const day =
      start === today ? 'today' : start === yesterday ? 'yesterday' : start
    const last = days.at(-1)
    if (last?.day === day) last.items.push(item)
    else days.push({ day, items: [item] })
  }
  return days
}
