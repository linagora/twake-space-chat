import {
  readRoomListCache,
  writeRoomListCache
} from '@/adapters/browser/StorageLastRooms'
import { type LastRooms } from '@/domain/lastRooms'

import { isEmbedded } from './embedSignIn'

export function readLastRooms(userId: string): LastRooms | null {
  return isEmbedded() ? null : readRoomListCache(userId)
}

export function keepLastRooms(userId: string, last: LastRooms): void {
  if (!isEmbedded()) writeRoomListCache(userId, last)
}
