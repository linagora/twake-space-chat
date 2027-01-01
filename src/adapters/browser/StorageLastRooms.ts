import { ignoreExpected } from '@/domain/expected'
import { isRecord } from '@/domain/json'
import {
  capLastRooms,
  isLastRooms,
  LAST_ROOMS_MAX,
  type LastRooms
} from '@/domain/lastRooms'

import { hasLeft, ROOM_LIST_VERSION, roomListKey } from './StorageRoomListCache'

// Apart from StorageRoomListCache, which the first page needs: this half loads
// with the screens that use it.

export function readRoomListCache(accountKey: string): LastRooms | null {
  try {
    const raw = localStorage.getItem(roomListKey(accountKey))
    const kept: unknown = raw === null ? null : JSON.parse(raw)
    if (!isRecord(kept) || kept.v !== ROOM_LIST_VERSION) return null
    return isLastRooms(kept.last) ? kept.last : null
  } catch (error) {
    ignoreExpected(error, 'damaged or blocked storage reads as no copy')
    return null
  }
}

export function writeRoomListCache(accountKey: string, last: LastRooms): void {
  if (hasLeft(accountKey)) return
  try {
    localStorage.setItem(
      roomListKey(accountKey),
      JSON.stringify({
        v: ROOM_LIST_VERSION,
        last: capLastRooms(last, LAST_ROOMS_MAX)
      })
    )
  } catch (error) {
    ignoreExpected(error, 'a full or blocked storage only loses the head start')
  }
}
