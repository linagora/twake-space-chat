import { type MatrixClient } from 'matrix-js-sdk'

import { DIRECT_MIGRATED_TYPE } from '@/domain/extensions'
import { isRecord } from '@/domain/json'

import { putDirectRoom, serialized } from './roomFlags'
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
 * may have added to it. A `left` an older version wrote stays as it is read.
 * Throws when it cannot be written.
 */
function writeRecord(client: MatrixClient, added: ByRoom): Promise<unknown> {
  return serialized(client, async () => {
    const before: unknown =
      await client.getAccountDataFromServer(DIRECT_MIGRATED_TYPE)
    const left = readByRoom(before, 'left')
    return client.setAccountData(DIRECT_MIGRATED_TYPE, {
      added: { ...readByRoom(before, 'added'), ...added },
      ...(Object.keys(left).length > 0 && { left })
    })
  })
}

/**
 * The room opened is the conversation with the person: listed in m.direct if
 * it is not, and recorded (rule 3) to undo it. No room is ever left: the
 * empty duplicates are hidden by the list while they are empty (D186).
 * Never throws: the open does not depend on it.
 */
export async function adoptConversationRoom(
  client: MatrixClient,
  userId: string,
  roomId: string
): Promise<void> {
  // eslint-disable-next-line no-restricted-syntax -- expected: m.direct is a convenience, the open never depends on it
  const added = await putDirectRoom(client, userId, roomId).catch(() => false)
  if (added) await attempt(() => writeRecord(client, { [roomId]: userId }))
}
