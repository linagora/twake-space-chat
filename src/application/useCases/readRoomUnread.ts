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

export interface RoomUnread extends ThreadUnread {
  unread: UnreadCount
  silentCount: number
  flags: RoomFlags
}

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

export function unreadOf(
  readState: RoomReadState | null,
  flags: RoomFlags,
  roomId: string
): RoomUnread {
  const state = readState ?? emptyReadState(roomId)
  return {
    unread: computeRoomUnread(state, flags),
    silentCount: computeSilentUnread(state, flags),
    ...computeThreadUnread(state, flags),
    flags
  }
}

export interface TimelineUnread {
  main: number
  threadId: string | null
}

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
