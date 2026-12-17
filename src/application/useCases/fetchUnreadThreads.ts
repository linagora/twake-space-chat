import { type RoomList } from '@/application/ports/RoomList'

export interface UnreadThread {
  roomId: string
  threadId: string
  unreadCount: number
}

export type FetchUnreadThreads = () => Promise<readonly UnreadThread[]>

export function makeFetchUnreadThreads(deps: {
  roomList: Pick<RoomList, 'fetchRoomReadStates'>
}): FetchUnreadThreads {
  const { roomList } = deps

  return async () => {
    const rooms = await roomList.fetchRoomReadStates()
    return rooms.flatMap(({ roomId, state, flags }): UnreadThread[] => {
      if (!state || flags.notificationLevel !== 'all') return []
      return state.threads
        .filter(
          thread =>
            thread.isParticipating && !thread.isMuted && thread.unreadCount > 0
        )
        .map(thread => ({
          roomId,
          threadId: thread.threadId,
          unreadCount: thread.unreadCount
        }))
    })
  }
}
