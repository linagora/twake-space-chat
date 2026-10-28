import { type RoomListCache } from '@/application/ports/RoomListCache'
import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { ROOM_LIST_CACHE_VERSION, STORAGE_KEYS } from '@/domain/extensions'
import { isRecord } from '@/domain/json'

const PREFIX = STORAGE_KEYS.rooms

/**
 * The room list in the storage of the browser, one entry per account. Room
 * names only, never messages: what a reload shows before the first sync.
 * Stored as `{ v, rooms }`: a list of another version, or the bare array of
 * before the version, is ignored, so a field may change meaning.
 */
export class StorageRoomListCache implements RoomListCache {
  readonly #storage: Storage
  readonly #key: string

  constructor(storage: Storage, accountKey: string) {
    this.#storage = storage
    this.#key = PREFIX + accountKey
  }

  read(): readonly RoomListEntry[] | null {
    try {
      const raw = this.#storage.getItem(this.#key)
      const parsed: unknown = raw === null ? null : JSON.parse(raw)
      if (!isRecord(parsed) || parsed.v !== ROOM_LIST_CACHE_VERSION) return null
      return Array.isArray(parsed.rooms)
        ? (parsed.rooms as RoomListEntry[])
        : null
    } catch {
      return null
    }
  }

  write(entries: readonly RoomListEntry[]): void {
    try {
      this.#storage.setItem(
        this.#key,
        JSON.stringify({ v: ROOM_LIST_CACHE_VERSION, rooms: entries })
      )
    } catch {
      // A full or blocked storage only loses the head start of the next reload
    }
  }
}

/** Forgets the room list of an account: at its sign-out. */
export function clearRoomListCache(
  storage: Pick<Storage, 'removeItem'>,
  accountKey: string
): void {
  storage.removeItem(PREFIX + accountKey)
}
