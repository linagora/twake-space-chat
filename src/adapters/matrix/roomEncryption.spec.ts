import { createClient, EventType, type MatrixClient } from 'matrix-js-sdk'

import { isRoomEncrypted } from './roomEncryption'
import { makeStateRoom, ROOM_ID } from './testing'

const ENCRYPTION = {
  type: EventType.RoomEncryption,
  content: { algorithm: 'm.megolm.v1.aes-sha2' }
}

function clientWith(
  state: 'encrypted' | 'clear' | 'no room',
  crypto: { remembers: boolean } | 'no crypto'
): MatrixClient {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: '@me:twake.app'
  })
  if (state !== 'no room') {
    const room = makeStateRoom([
      { type: EventType.RoomCreate, content: {} },
      ...(state === 'encrypted' ? [ENCRYPTION] : [])
    ])
    jest.spyOn(client, 'getRoom').mockReturnValue(room)
  } else {
    jest.spyOn(client, 'getRoom').mockReturnValue(null)
  }
  jest.spyOn(client, 'getCrypto').mockReturnValue(
    crypto === 'no crypto'
      ? undefined
      : ({
          isEncryptionEnabledInRoom: (roomId: string) =>
            Promise.resolve(roomId === ROOM_ID && crypto.remembers)
        } as never)
  )
  return client
}

describe('isRoomEncrypted', () => {
  it('is encrypted when the crypto remembers it, though the state lost m.room.encryption', async () => {
    expect(
      await isRoomEncrypted(clientWith('clear', { remembers: true }), ROOM_ID)
    ).toBe(true)
  })

  it('is encrypted when the crypto remembers it, the room not synced yet', async () => {
    expect(
      await isRoomEncrypted(clientWith('no room', { remembers: true }), ROOM_ID)
    ).toBe(true)
  })

  it('is encrypted when the state says so, before the crypto learnt it', async () => {
    expect(
      await isRoomEncrypted(
        clientWith('encrypted', { remembers: false }),
        ROOM_ID
      )
    ).toBe(true)
  })

  it('is encrypted when the state says so, without crypto', async () => {
    expect(
      await isRoomEncrypted(clientWith('encrypted', 'no crypto'), ROOM_ID)
    ).toBe(true)
  })

  it('is encrypted when the crypto cannot tell, the state silent (fail closed)', async () => {
    const client = clientWith('clear', 'no crypto')
    jest.spyOn(client, 'getCrypto').mockReturnValue({
      isEncryptionEnabledInRoom: () =>
        Promise.reject(new Error('crypto store closed'))
    } as never)

    expect(await isRoomEncrypted(client, ROOM_ID)).toBe(true)
  })

  it('is in the clear only when neither the state nor the crypto says otherwise', async () => {
    expect(
      await isRoomEncrypted(clientWith('clear', { remembers: false }), ROOM_ID)
    ).toBe(false)
    expect(
      await isRoomEncrypted(clientWith('clear', 'no crypto'), ROOM_ID)
    ).toBe(false)
  })
})
