// A room somebody else wrote in, read from a new device of a reader who
// stopped somewhere in it: the sync brings its latest messages only.
import { type UnreadKind } from '@/application/ports/contracts/Timelines.contract'

import { makeSharedRoom, startUser, type ChatUser } from './chatUsers'
import { readOnNewDevice } from './longRoom'

const HOMESERVER = 'http://127.0.0.1:8008'

/** Messages before what the reader read or wrote, and after it. */
const SHAPES: Record<UnreadKind, { before: number; after: number }> = {
  held: { before: 60, after: 5 },
  receipt: { before: 40, after: 90 },
  own: { before: 40, after: 90 },
  never: { before: 0, after: 70 },
  deep: { before: 10, after: 400 }
}

export async function makeUnreadRoom(
  name: string,
  kind: UnreadKind
): Promise<{
  reader: ChatUser
  roomId: string
  readPointId: string
  firstUnreadId: string
}> {
  const { before, after } = SHAPES[kind]
  const author = await startUser(`author-${name}`)
  const first = await startUser(`reader-${name}`)
  const roomId = await makeSharedRoom(author, first, false)
  const ids: string[] = []
  const write = async (user: ChatUser): Promise<void> => {
    const body = `message ${String(ids.length)}`
    ids.push((await user.chat.client.sendTextMessage(roomId, body)).event_id)
  }
  for (let i = 0; i < before; i += 1) await write(author)
  if (kind === 'own') await write(first)
  else if (kind !== 'never') {
    await write(author)
    // By the API: the first device does not need to hold the event
    const response = await fetch(
      `${HOMESERVER}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/receipt/m.read/${encodeURIComponent(ids.at(-1) ?? '')}`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${first.chat.client.getAccessToken() ?? ''}`
        },
        body: '{}'
      }
    )
    if (!response.ok) throw new Error('receipt refused')
  }
  const readAt = Math.max(0, ids.length - 1)
  for (let i = 0; i < after; i += 1) await write(author)
  first.chat.stop()
  author.chat.stop()
  const reader = await readOnNewDevice({
    name: `reader-${name}`,
    roomId,
    ids,
    recoveryKey: null
  })
  return {
    reader,
    roomId,
    readPointId: ids[readAt] ?? '',
    firstUnreadId: ids[readAt + 1] ?? ''
  }
}
