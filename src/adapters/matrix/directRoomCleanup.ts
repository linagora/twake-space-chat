import { type MatrixClient } from 'matrix-js-sdk'

import { expected } from '@/domain/expected'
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

export async function adoptConversationRoom(
  client: MatrixClient,
  userId: string,
  roomId: string
): Promise<void> {
  const added = await putDirectRoom(client, userId, roomId).catch(
    expected('m.direct is a convenience, the open never depends on it', false)
  )
  if (added) await attempt(() => writeRecord(client, { [roomId]: userId }))
}
