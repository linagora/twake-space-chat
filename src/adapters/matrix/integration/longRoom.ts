// A room with more history than a page can reach, read from a new device:
// the sync brings its latest messages only (Clément, 2026-11-06: a pin far
// back is shown by one jump, never by paging back to it).
import { CryptoEvent } from 'matrix-js-sdk/lib/crypto-api'

import { startUser, waitFor, type ChatUser } from './chatUsers'

export interface LongRoom {
  /** The author, who signs in again on every new device. */
  name: string
  /** A later device of the author: none of the history in its sync. */
  reader: ChatUser
  roomId: string
  /** Encrypted room: the key that unlocks the backup on a new device. */
  recoveryKey: string | null
  /** The ids of the messages, oldest first; the text of `ids[i]` is `message i`. */
  ids: readonly string[]
}

/**
 * `count` messages written one after the other by a new user, then read by a
 * new device of that user. Encrypted: the keys reach the new device only by
 * the key backup, unlocked with the recovery key.
 */
export async function makeLongRoom(
  name: string,
  count: number,
  isEncrypted: boolean
): Promise<LongRoom> {
  const author = await startUser(name)
  const recoveryKey = isEncrypted ? await setUpRecovery(author) : null
  const client = author.chat.client
  const { room_id: roomId } = await client.createRoom({
    name: `long ${name}`,
    initial_state: isEncrypted
      ? [
          {
            type: 'm.room.encryption',
            state_key: '',
            // One session for the whole history: one key in the backup
            content: {
              algorithm: 'm.megolm.v1.aes-sha2',
              rotation_period_msgs: count + 10
            }
          }
        ]
      : []
  })
  await waitFor(() =>
    Promise.resolve(
      isEncrypted
        ? client.getRoom(roomId)?.hasEncryptionStateEvent()
        : client.getRoom(roomId)
    )
  )
  // The new device has no other way to the keys: the author is gone. One
  // session: once it is in the backup, the whole history is
  let isBackedUp = false
  client.on(CryptoEvent.KeyBackupSessionsRemaining, remaining => {
    if (remaining === 0) isBackedUp = true
  })
  const ids: string[] = []
  for (let i = 0; i < count; i += 1) {
    ids.push(
      (await client.sendTextMessage(roomId, `message ${String(i)}`)).event_id
    )
  }
  if (isEncrypted) await waitFor(() => Promise.resolve(isBackedUp))
  author.chat.stop()
  const room = { name, roomId, ids, recoveryKey }
  return { ...room, reader: await readOnNewDevice(room) }
}

/**
 * A room whose first message comes after 35 events that are no message
 * (topic changes): more than a page of the server, which holds none.
 * Made by `client`, the user who reads it.
 */
export async function makeNoisyRoom(
  client: ChatUser['chat']['client'],
  name: string
): Promise<{ roomId: string; firstId: string }> {
  const { room_id: roomId } = await client.createRoom({ name })
  for (let i = 0; i < 35; i += 1) {
    await client.sendStateEvent(
      roomId,
      'm.room.topic' as never,
      { topic: `topic ${String(i)}` } as never,
      ''
    )
  }
  const { event_id: firstId } = await client.sendTextMessage(roomId, 'first')
  return { roomId, firstId }
}

/** One more device of the author, its sync holding the latest messages. */
export async function readOnNewDevice(
  room: Pick<LongRoom, 'name' | 'roomId' | 'ids' | 'recoveryKey'>
): Promise<ChatUser> {
  const reader = await startUser(room.name, { isNewDevice: true })
  if (room.recoveryKey) {
    const verified = await reader.app.encryption.verifyDevice(
      room.recoveryKey,
      'keyboard'
    )
    if (!verified.ok) throw new Error(`Verification failed: ${verified.error}`)
  }
  const last = room.ids.at(-1)
  await waitFor(async () => {
    const view = await reader.app.messages.fetchChatView(room.roomId)
    return view?.messages.at(-1)?.id === last
  })
  return reader
}

async function setUpRecovery(user: ChatUser): Promise<string> {
  const setUp = await user.app.encryption.setUpRecovery('pointer')
  if (!setUp.ok) throw new Error(`Recovery setup failed: ${setUp.error}`)
  return setUp.recoveryKey
}

export interface Wire {
  /** The requests sent since the last `reset` whose URL holds this part. */
  count: (part: '/context/' | '/messages') => number
  reset: () => void
  stop: () => void
}

/** Counts what goes on the wire: the client keeps no trace of its requests. */
export function watchWire(): Wire {
  const realFetch = globalThis.fetch
  let urls: string[] = []
  globalThis.fetch = (input, init) => {
    urls.push(input instanceof Request ? input.url : input.toString())
    return realFetch(input, init)
  }
  return {
    count: part => urls.filter(url => url.includes(part)).length,
    reset: () => {
      urls = []
    },
    stop: () => {
      globalThis.fetch = realFetch
    }
  }
}
