import { type RoomListEntry } from '@/application/useCases/fetchRoomList'

/**
 * The last room list shown, kept across reloads: sliding sync keeps nothing
 * on the device, so without it a reload shows an empty list until the server
 * answers.
 */
export interface RoomListCache {
  /** Null when nothing was kept for this account. */
  read(): readonly RoomListEntry[] | null
  write(entries: readonly RoomListEntry[]): void
}
