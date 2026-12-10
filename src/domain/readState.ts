import { type NotificationLevel } from './notifications'

/** Identifies the main timeline of a room among its timelines. */
export const MAIN_TIMELINE = 'main'

export interface UnreadCount {
  unreadCount: number
  mentionCount: number
  /**
   * « Mark as unread » with nothing counted: the row shows a dot, no number,
   * and no total counts it (D615). Set by `computeRoomUnread` only.
   */
  isMarkedUnread?: boolean
}

/** A message that names the user, not read yet: where « @ » jumps to. */
export interface UnreadMention {
  eventId: string
  /** When it was sent (`origin_server_ts`). */
  at: number
}

export interface TimelineReadState extends UnreadCount {
  /**
   * Of `mentionCount`, the messages to jump to, oldest first; absent with
   * none. Requests of an assistant and missed calls are counted, not listed.
   */
  mentions?: readonly UnreadMention[]
  /** Latest event of the timeline, the one a read receipt points to. */
  latestEventId: string | null
  /**
   * Of `unreadCount`, the requests of an assistant (D268): no timeline shows
   * them, so they say nothing of which messages are unread.
   */
  requestCount?: number
}

export interface ThreadReadState extends TimelineReadState {
  threadId: string
  /** The user wrote in the thread or follows it. */
  isParticipating: boolean
  /** Silenced by the user: nothing counts (D60). */
  isMuted?: boolean
}

/** Read state of a room: one main timeline plus its threads. */
export interface RoomReadState {
  roomId: string
  main: TimelineReadState
  threads: readonly ThreadReadState[]
}

export interface ReceiptTarget {
  /** `MAIN_TIMELINE` or the id of the thread root event. */
  threadId: string
  eventId: string
}

/** What the user decided about a room, besides reading it. */
export interface RoomFlags {
  /** Mentions only (muted) or nothing: see `computeRoomUnread`. */
  notificationLevel: NotificationLevel
  /** « Mark as unread »: shows unread until the room is opened. */
  isMarkedUnread: boolean
  /** Where the user files the room in the list; null: by its kind. */
  tag: RoomTag | null
  /** The folders the user put the room in (`u.<name>` tags, D237). */
  folders?: readonly string[]
  /** « Follow every thread » (advanced settings); absent: off. */
  followAllThreads?: boolean
  /**
   * « Badge every new message » (advanced settings): a « mentions only » or
   * « nothing » room counts its messages; absent: off.
   */
  badgeEveryMessage?: boolean
  /** « Desktop notifications » (advanced settings); absent: on. */
  desktop?: boolean
  /** « Mobile notifications »: the server pushes the room; absent: on. */
  mobile?: boolean
  /** « Suppress @room »; absent: off. */
  suppressRoomMention?: boolean
  /** End of a timed mute, epoch ms; absent: none. */
  muteUntil?: number
}

/** A favourite shows on top of the list, a low priority room at its bottom. */
export type RoomTag = 'favourite' | 'low_priority'

export const NO_FLAGS: RoomFlags = {
  notificationLevel: 'all',
  isMarkedUnread: false,
  tag: null
}

/** The room counts its messages: every message, or the badge asked for. */
const countsMessages = (flags: RoomFlags): boolean =>
  flags.notificationLevel === 'all' || flags.badgeEveryMessage === true

/**
 * The single unread count of a room. Messages of the threads the user
 * takes part in count like messages of the main timeline; a mention counts
 * wherever it is, even in a muted room; a room that says nothing counts
 * nothing. « Badge every new message » counts the messages of a muted room
 * or one that says nothing, never a mention of the latter.
 */
export function computeRoomUnread(
  state: RoomReadState,
  flags: RoomFlags = NO_FLAGS
): UnreadCount {
  const counted = countRoomUnread(state)
  const unread: UnreadCount = {
    unreadCount: countsMessages(flags) ? counted.unreadCount : 0,
    mentionCount: flags.notificationLevel === 'none' ? 0 : counted.mentionCount
  }
  // Marked by hand, nothing else waiting: a flag, never a count (D615)
  return flags.isMarkedUnread && !isUnread(unread)
    ? { ...unread, isMarkedUnread: true }
    : unread
}

/**
 * The messages a « mentions only » room holds: its row shows them in grey
 * (D187) but no total counts them (D22). With « Badge every new message »
 * they are counted instead, so none is grey.
 */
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

/**
 * Of what a room counts, the unread replies of the followed threads: a row
 * shows them as an icon, apart from the number of the main timeline (D835).
 */
export interface ThreadUnread {
  /** Of `UnreadCount.unreadCount`. */
  threadCount?: number
  /** Of the grey count of a « mentions only » room (`computeSilentUnread`). */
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

/** Something waits: a count, a mention, or the mark « unread » (D615). */
export function isUnread(count: UnreadCount): boolean {
  return (
    count.unreadCount > 0 ||
    count.mentionCount > 0 ||
    count.isMarkedUnread === true
  )
}

/**
 * The sum of the counts. The mark « unread » is no count: it stays out of
 * every total (D615).
 */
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

/**
 * The receipts that leave nothing unread in the room: the main timeline and
 * every unread thread, followed or not, so that no counter comes back later.
 */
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

/** What its row shows, the grey count of a « mentions only » room too. */
export function isRoomUnread(
  unread: UnreadCount,
  silentCount: number | undefined
): boolean {
  return isUnread(unread) || (silentCount ?? 0) > 0
}

/**
 * The count its row shows: a muted room counts nothing but shows its messages
 * in grey, and what it shows reads them too. Zero for a room out of the list,
 * and for one only marked unread: its row shows a dot (D615).
 */
export function shownUnreadCount(
  entry: { unread: UnreadCount; silentCount?: number } | undefined
): number {
  if (!entry) return 0
  return entry.unread.unreadCount || (entry.silentCount ?? 0)
}

/**
 * `shownUnreadCount` as a row shows it: the number of the main timelines, and
 * whether followed threads have unread replies. The replies are those of the
 * count shown: the grey ones only when nothing is counted.
 *
 * Used by: RoomListRow, the folded sections of RoomList.
 */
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

/**
 * The event a receipt goes to, once the user was shown `shownId`: only one of
 * the `unreadCount` last messages of `orderedIds`, as a receipt never goes
 * back. Null when nothing is to be sent.
 */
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

/** A room the sync has not described yet: nothing known unread. */
export function emptyReadState(roomId: string): RoomReadState {
  return {
    roomId,
    main: { unreadCount: 0, mentionCount: 0, latestEventId: null },
    threads: []
  }
}

/** An unread mention and its timeline: `MAIN_TIMELINE` or a thread root id. */
export interface RoomMention extends UnreadMention {
  threadId: string
}

/**
 * The unread mentions of a room, oldest first, in the main timeline and in
 * every thread, followed or not (a mention counts wherever it is, as in
 * `computeRoomUnread`). None in a room that says nothing.
 *
 * Used by: the « @ » button of a conversation (fetchUnreadMentions).
 */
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

/** A timeline once read: nothing counted, nothing to jump to. */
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
