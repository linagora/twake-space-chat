import { ignoreExpected } from '@/domain/expected'
import { STORAGE_KEYS } from '@/domain/extensions'

const PREFIX = STORAGE_KEYS.rooms

// The first version held the previews and the counts of every room.
export const ROOM_LIST_VERSION = 2

// A page that leaves an account hides after it cleared it: that last write
// would put the names back.
const ended = new Set<string>()

export const roomListKey = (accountKey: string): string => PREFIX + accountKey

export const hasLeft = (accountKey: string): boolean => ended.has(accountKey)

export function openRoomListCache(storage: Storage, accountKey: string): void {
  ended.delete(accountKey)
  const key = roomListKey(accountKey)
  const start = `{"v":${String(ROOM_LIST_VERSION)},`
  if (storage.getItem(key)?.startsWith(start) === false) storage.removeItem(key)
}

export function hasRoomListCache(): boolean {
  try {
    return Object.keys(localStorage).some(key => key.startsWith(PREFIX))
  } catch (error) {
    ignoreExpected(error, 'blocked storage reads as no copy')
    return false
  }
}

export function clearRoomListCache(
  storage: Pick<Storage, 'removeItem'>,
  accountKey: string
): void {
  ended.add(accountKey)
  storage.removeItem(roomListKey(accountKey))
}
