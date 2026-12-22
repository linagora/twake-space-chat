import { CryptoEvent } from 'matrix-js-sdk/lib/crypto-api'

import { startUser, waitFor, type ChatUser } from './chatUsers'

export interface LongRoom {
  name: string
  reader: ChatUser
  roomId: string
  recoveryKey: string | null
  ids: readonly string[]
}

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
  count: (part: '/context/' | '/messages') => number
  reset: () => void
  stop: () => void
}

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
