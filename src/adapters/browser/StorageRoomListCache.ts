import { STORAGE_KEYS } from '@/domain/extensions'

const PREFIX = STORAGE_KEYS.rooms

/**
 * Forgets the room list an older version kept for an account (no longer
 * written since D518 hides the list until the first sync): at its start and
 * its sign-out.
 */
export function clearRoomListCache(
  storage: Pick<Storage, 'removeItem'>,
  accountKey: string
): void {
  storage.removeItem(PREFIX + accountKey)
}
