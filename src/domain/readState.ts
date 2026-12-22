import { type NotificationLevel } from './notifications'

export const MAIN_TIMELINE = 'main'

export interface UnreadCount {
  unreadCount: number
  mentionCount: number
  isMarkedUnread?: boolean
}

export interface UnreadMention {
  eventId: string
  at: number
}

export interface TimelineReadState extends UnreadCount {
  mentions?: readonly UnreadMention[]
  latestEventId: string | null
  requestCount?: number
}

export interface ThreadReadState extends TimelineReadState {
  threadId: string
  isParticipating: boolean
  isMuted?: boolean
}

export interface RoomReadState {
  roomId: string
  main: TimelineReadState
  threads: readonly ThreadReadState[]
}

export interface ReceiptTarget {
  threadId: string
  eventId: string
}

export interface RoomFlags {
  notificationLevel: NotificationLevel
  isMarkedUnread: boolean
  tag: RoomTag | null
  folders?: readonly string[]
  followAllThreads?: boolean
  badgeEveryMessage?: boolean
  desktop?: boolean
  mobile?: boolean
  suppressRoomMention?: boolean
  muteUntil?: number
}

export type RoomTag = 'favourite' | 'low_priority'

export const NO_FLAGS: RoomFlags = {
  notificationLevel: 'all',
  isMarkedUnread: false,
  tag: null
}

const countsMessages = (flags: RoomFlags): boolean =>
  flags.notificationLevel === 'all' || flags.badgeEveryMessage === true

export function computeRoomUnread(
  state: RoomReadState,
  flags: RoomFlags = NO_FLAGS
): UnreadCount {
  const counted = countRoomUnread(state)
  const unread: UnreadCount = {
    unreadCount: countsMessages(flags) ? counted.unreadCount : 0,
    mentionCount: flags.notificationLevel === 'none' ? 0 : counted.mentionCount
  }
  return flags.isMarkedUnread && !isUnread(unread)
    ? { ...unread, isMarkedUnread: true }
    : unread
}

export function computeSilentUnread(
  state: RoomReadState,
  flags: RoomFlags = NO_FLAGS
): number {
  return flags.notificationLevel === 'mentions' && !countsMessages(flags)
    ? countRoomUnread(state).unreadCount
    : 0
}

function countRoomUnread(state: RoomReadState): UnreadCount {
  return computeTotalUnread([
    state.main,
    ...state.threads.map(thread => ({
      unreadCount: thread.isParticipating ? thread.unreadCount : 0,
      mentionCount: thread.mentionCount
    }))
  ])
}

export interface ThreadUnread {
  threadCount?: number
  silentThreadCount?: number
}

export function computeThreadUnread(
  state: RoomReadState,
  flags: RoomFlags
): ThreadUnread {
  const replies = countRoomUnread(state).unreadCount - state.main.unreadCount
  return {
    threadCount: countsMessages(flags) ? replies : 0,
    silentThreadCount: computeSilentUnread(state, flags) > 0 ? replies : 0
  }
}

export function isUnread(count: UnreadCount): boolean {
  return (
    count.unreadCount > 0 ||
    count.mentionCount > 0 ||
    count.isMarkedUnread === true
  )
}

export function computeTotalUnread(
  counts: readonly UnreadCount[]
): UnreadCount {
  return counts.reduce<UnreadCount>(
    (total, count) => ({
      unreadCount: total.unreadCount + count.unreadCount,
      mentionCount: total.mentionCount + count.mentionCount
    }),
    { unreadCount: 0, mentionCount: 0 }
  )
}

export function computeReceiptTargets(state: RoomReadState): ReceiptTarget[] {
  const timelines = [
    { threadId: MAIN_TIMELINE, ...state.main },
    ...state.threads
  ]
  return timelines.flatMap(timeline =>
    isUnread(timeline) && timeline.latestEventId !== null
      ? [{ threadId: timeline.threadId, eventId: timeline.latestEventId }]
      : []
  )
}

export function isRoomUnread(
  unread: UnreadCount,
  silentCount: number | undefined
): boolean {
  return isUnread(unread) || (silentCount ?? 0) > 0
}

export function shownUnreadCount(
  entry: { unread: UnreadCount; silentCount?: number } | undefined
): number {
  if (!entry) return 0
  return entry.unread.unreadCount || (entry.silentCount ?? 0)
}

export function splitShownUnread(
  entry: { unread: UnreadCount; silentCount?: number } & ThreadUnread
): { mainCount: number; hasThreadReplies: boolean } {
  const replies =
    (entry.unread.unreadCount > 0
      ? entry.threadCount
      : entry.silentThreadCount) ?? 0
  return {
    mainCount: shownUnreadCount(entry) - replies,
    hasThreadReplies: replies > 0
  }
}

export function chooseReceiptEvent(
  orderedIds: readonly string[],
  unreadCount: number,
  shownId: string | null
): string | null {
  if (unreadCount <= 0 || shownId === null) return null
  const firstUnread =
    orderedIds.length - Math.min(unreadCount, orderedIds.length)
  return orderedIds.lastIndexOf(shownId) >= firstUnread ? shownId : null
}

export function emptyReadState(roomId: string): RoomReadState {
  return {
    roomId,
    main: { unreadCount: 0, mentionCount: 0, latestEventId: null },
    threads: []
  }
}

export interface RoomMention extends UnreadMention {
  threadId: string
}

export function listUnreadMentions(
  state: RoomReadState,
  flags: RoomFlags = NO_FLAGS
): RoomMention[] {
  if (flags.notificationLevel === 'none') return []
  return [{ ...state.main, threadId: MAIN_TIMELINE }, ...state.threads]
    .flatMap(({ threadId, mentions = [] }) =>
      mentions.map(mention => ({ ...mention, threadId }))
    )
    .toSorted((a, b) => a.at - b.at)
}

function makeReadTimeline<T extends TimelineReadState>(timeline: T): T {
  const read = { ...timeline, unreadCount: 0, mentionCount: 0 }
  delete read.mentions
  return read
}

export function makeReadRoomState(state: RoomReadState): RoomReadState {
  return {
    ...state,
    main: makeReadTimeline(state.main),
    threads: state.threads.map(makeReadTimeline)
  }
}
