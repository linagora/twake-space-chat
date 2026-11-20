import { KnownMembership, type MatrixClient } from 'matrix-js-sdk'

import { DIRECT_MIGRATED_TYPE } from '@/domain/extensions'
import { isRecord } from '@/domain/json'

import { isEmptyPairRoom } from './directRoomHistory'
import { findLastMessage } from './readMessages'
import { putDirectRoom, readDirectRooms } from './roomFlags'
import { attempt } from './roomManagementSupport'

type ByRoom = Record<string, string>

function readByRoom(content: unknown, key: string): ByRoom {
  const map = isRecord(content) ? content[key] : undefined
  return isRecord(map)
    ? Object.fromEntries(
        Object.entries(map).filter(
          (entry): entry is [string, string] => typeof entry[1] === 'string'
        )
      )
    : {}
}

/**
 * Merged with the server copy: the record is a whole map, and another device
 * may have added to it. Throws when it cannot be written.
 */
async function writeRecord(
  client: MatrixClient,
  changes: { added: ByRoom; left: ByRoom }
): Promise<void> {
  const before: unknown =
    await client.getAccountDataFromServer(DIRECT_MIGRATED_TYPE)
  await client.setAccountData(DIRECT_MIGRATED_TYPE, {
    added: { ...readByRoom(before, 'added'), ...changes.added },
    left: { ...readByRoom(before, 'left'), ...changes.left }
  })
}

/**
 * The rooms m.direct lists for the person that the user is in, that never
 * held a message nor anyone but the two (read on the server): duplicates
 * made by a client that did not find the conversation. Only once the room
 * picked holds messages.
 */
async function emptyDuplicates(
  client: MatrixClient,
  userId: string,
  pickedId: string
): Promise<string[]> {
  const picked = client.getRoom(pickedId)
  if (!picked || !findLastMessage(picked)) return []
  const listed = (readDirectRooms(client)[userId] ?? []).filter(
    id => id !== pickedId
  )
  const empty = await Promise.all(
    listed.map(async id => {
      const room = client.getRoom(id)
      return (
        room?.getMyMembership() === KnownMembership.Join &&
        !findLastMessage(room) &&
        (await isEmptyPairRoom(client, id, [client.getSafeUserId(), userId]))
      )
    })
  )
  return listed.filter((_, index) => empty[index])
}

/**
 * The room opened is the conversation with the person: listed in m.direct if
 * it is not, and the empty duplicates of m.direct left then forgotten. What
 * was changed is recorded first (rule 3): when that cannot be written, no
 * room is left. Never throws: the open does not depend on it.
 */
export async function adoptConversationRoom(
  client: MatrixClient,
  userId: string,
  roomId: string
): Promise<void> {
  // eslint-disable-next-line no-restricted-syntax -- expected: m.direct is a convenience, the open never depends on it
  const added = await putDirectRoom(client, userId, roomId).catch(() => false)
  const duplicates = await emptyDuplicates(client, userId, roomId)
  if (!added && duplicates.length === 0) return
  const recorded = await attempt(() =>
    writeRecord(client, {
      added: added ? { [roomId]: userId } : {},
      left: Object.fromEntries(duplicates.map(id => [id, userId]))
    })
  )
  if (!recorded.ok) return
  for (const id of duplicates) {
    if ((await attempt(() => client.leave(id))).ok) {
      await attempt(() => client.forget(id))
    }
  }
}
