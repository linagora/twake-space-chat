/**
 * The room list widens by itself, a step after the other, up to this many
 * rooms; past it, only scrolling (or « Load more ») widens it. A step is a
 * response of about 800 KB for 100 rooms: an account of thousands of rooms
 * does not download them all unasked.
 */
export const ROOM_LIST_AUTO_MAX = 500

/**
 * The list is settled when the sync answered, no step is in flight and it
 * holds every room up to the automatic maximum. A synced account with no room
 * is settled at once (PR #1379).
 */
export function isRoomListSettled(progress: {
  shown: number
  total: number
  isLoadingMore: boolean
  isSynced: boolean
}): boolean {
  return (
    progress.isSynced &&
    !progress.isLoadingMore &&
    progress.shown >= Math.min(progress.total, ROOM_LIST_AUTO_MAX)
  )
}
