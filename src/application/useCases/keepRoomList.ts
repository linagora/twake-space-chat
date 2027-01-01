import { except } from '@/application/except'
import { type RoomList } from '@/application/ports/RoomList'
import {
  type RoomListChanges,
  type RoomListFeed,
  type RoomListRow,
  type RoomListVersion
} from '@/application/ports/RoomListFeed'

export function keepRoomList(remote: RoomList & RoomListFeed): RoomList {
  const rows = new Map<string, RoomListRow>()
  let roomIds: readonly string[] = []
  let version: RoomListVersion | null = null
  let pending: Promise<readonly RoomListRow[]> | null = null

  const isOutdated = (next: RoomListVersion): boolean =>
    version?.source === next.source && next.revision < version.revision

  const follow = (listed: readonly string[]): void => {
    roomIds = listed
    const kept = new Set(listed)
    for (const roomId of rows.keys()) if (!kept.has(roomId)) rows.delete(roomId)
  }

  const merge = (changes: RoomListChanges): void => {
    // An answer to an older question says nothing the newer one left out
    if (isOutdated(changes.version)) return
    if (version?.source !== changes.version.source) rows.clear()
    version = changes.version
    for (const row of changes.rows) rows.set(row.item.room.id, row)
    if (changes.roomIds) follow(changes.roomIds)
  }

  const ask = async (): Promise<readonly RoomListRow[]> => {
    // The readers of one tick share a question, never one already sent: its
    // answer may miss what they were told of
    await Promise.resolve()
    pending = null
    merge(await remote.fetchRoomListChanges(version))
    return roomIds.flatMap(roomId => rows.get(roomId) ?? [])
  }

  const read = (): Promise<readonly RoomListRow[]> => (pending ??= ask())

  return except<RoomList>(remote, {
    fetchRoomList: async () => (await read()).map(row => row.item),
    fetchRoomReadStates: async () => (await read()).map(row => row.readState)
  })
}
