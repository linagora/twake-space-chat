import { type RoomList } from '@/application/ports/RoomList'

/** A thread the user takes part in, with replies not read yet. */
export interface UnreadThread {
  roomId: string
  threadId: string
  unreadCount: number
}

export type FetchUnreadThreads = () => Promise<readonly UnreadThread[]>

/**
 * The unread threads of every room, not only of the one on screen, so that
 * the app can tell a reply wherever the user is (D575, D309). Only threads the
 * user takes part in and has not muted (D60), in rooms that count unread
 * messages: a muted or « mentions only » room says nothing, as in
 * `computeRoomUnread`. Reads the state the client already holds: no network.
 *
 * Used by: RoomsScreen (the folded thread windows).
 */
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
