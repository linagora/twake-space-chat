import { STORAGE_KEYS } from '@/domain/extensions'

const PREFIX = STORAGE_KEYS.rooms

export function clearRoomListCache(
  storage: Pick<Storage, 'removeItem'>,
  accountKey: string
): void {
  storage.removeItem(PREFIX + accountKey)
}
