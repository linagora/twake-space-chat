import { type RoomList } from '@/application/ports/RoomList'
import {
  computeRoomUnread,
  computeSilentUnread,
  computeThreadUnread,
  emptyReadState,
  listUnreadMentions,
  type RoomFlags,
  type RoomMention,
  type RoomReadState,
  type ThreadReadState,
  type ThreadUnread,
  type UnreadCount
} from '@/domain/readState'

/** What waits in a room, and the flags that decide it. */
export interface RoomUnread extends ThreadUnread {
  unread: UnreadCount
  silentCount: number
  flags: RoomFlags
}

/** The unread count of a room, with the flags the user set on it. */
export async function readRoomUnread(
  roomList: Pick<RoomList, 'fetchRoomFlags' | 'fetchRoomReadState'>,
  roomId: string
): Promise<RoomUnread> {
  const [readState, flags] = await Promise.all([
    roomList.fetchRoomReadState(roomId),
    roomList.fetchRoomFlags(roomId)
  ])
  return unreadOf(readState, flags, roomId)
}

/** The same from a read state and flags already read; none counts nothing. */
export function unreadOf(
  readState: RoomReadState | null,
  flags: RoomFlags,
  roomId: string
): RoomUnread {
  const state = readState ?? emptyReadState(roomId)
  return {
    // Marked unread counts even before the sync brings the read state
    unread: computeRoomUnread(state, flags),
    silentCount: computeSilentUnread(state, flags),
    ...computeThreadUnread(state, flags),
    flags
  }
}

/** What keeps a room unread, told apart: the row shows one count for them. */
export interface TimelineUnread {
  /** The messages unread in the main timeline: where it opens, its separator. */
  main: number
  /** A thread only its window reads (D575): none unless the row counts it. */
  threadId: string | null
}

/** Null for a room the sync has not described yet: nothing is known of it. */
export type FetchTimelineUnread = (
  roomId: string
) => Promise<TimelineUnread | null>

const keepsRoomUnread = (thread: ThreadReadState): boolean =>
  thread.mentionCount > 0 || (thread.isParticipating && thread.unreadCount > 0)

export function makeFetchTimelineUnread(deps: {
  roomList: Pick<RoomList, 'fetchRoomFlags' | 'fetchRoomReadState'>
}): FetchTimelineUnread {
  return async roomId => {
    const [state, flags] = await Promise.all([
      deps.roomList.fetchRoomReadState(roomId),
      deps.roomList.fetchRoomFlags(roomId)
    ])
    if (!state) return null
    // A room that says nothing counts nothing (`computeRoomUnread`), unless
    // it badges every new message: opening it reads what its row shows
    if (flags.notificationLevel === 'none' && flags.badgeEveryMessage !== true)
      return { main: 0, threadId: null }
    return {
      main: state.main.unreadCount - (state.main.requestCount ?? 0),
      threadId: state.threads.find(keepsRoomUnread)?.threadId ?? null
    }
  }
}

export type FetchUnreadMentions = (
  roomId: string
) => Promise<readonly RoomMention[]>

/**
 * The unread mentions of a room, oldest first (`listUnreadMentions`); none
 * for a room the sync has not described yet. Reads what the client holds.
 *
 * Used by: the « @ » button of a conversation (useJumpToMention).
 */
export function makeFetchUnreadMentions(deps: {
  roomList: Pick<RoomList, 'fetchRoomFlags' | 'fetchRoomReadState'>
}): FetchUnreadMentions {
  return async roomId => {
    const [state, flags] = await Promise.all([
      deps.roomList.fetchRoomReadState(roomId),
      deps.roomList.fetchRoomFlags(roomId)
    ])
    return state ? listUnreadMentions(state, flags) : []
  }
}
