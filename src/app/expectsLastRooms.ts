import { hasRoomListCache } from '@/adapters/browser/StorageRoomListCache'

import { isEmbedded } from './embedSignIn'

/** Whether an account of this browser has a list to show, before it is known. */
export function expectsLastRooms(): boolean {
  return !isEmbedded() && hasRoomListCache()
}
