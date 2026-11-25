import { createClient, MatrixClient } from 'matrix-js-sdk'

import {
  makeDelayedRepository,
  ROOM_ID as SYNCED_ROOM_ID,
  startDelayedHomeserver,
  type DelayedHomeserver
} from '@/test/delayedHomeserver'

import { MatrixCalls } from './MatrixCalls'
import { MatrixMessageSender } from './MatrixMessageSender'
import { makeStateRoom, ROOM_ID } from './testing'

// Issue #1448: a room that was ever encrypted stays encrypted for everything
// the client sends, whatever the sync says later. Here the server left
// `m.room.encryption` out of the state after a page load, while the crypto of
// the device remembers the room as encrypted (`isEncryptionEnabledInRoom`,
// kept in the store of the Rust crypto). Every case failed open before: the
// file went up in the clear, the delayed message went out in the clear, the
// call took clear media, the link went to the homeserver for a preview.

/** The crypto of the device: it remembers these rooms as encrypted. */
const cryptoRemembering = (...roomIds: string[]): object => ({
  isEncryptionEnabledInRoom: (roomId: string) =>
    Promise.resolve(roomIds.includes(roomId))
})

const FILE = {
  name: 'payslip.pdf',
  mimeType: 'application/pdf',
  data: new TextEncoder().encode('salary: 4200')
}

describe('a room whose encryption the state lost, an attachment', () => {
  it('goes up encrypted, never as the clear file', async () => {
    const client = createClient({ baseUrl: 'http://localhost' })
    // The room as the server now gives it: created, no m.room.encryption
    const room = makeStateRoom([{ type: 'm.room.create', content: {} }])
    jest.spyOn(client, 'getRoom').mockReturnValue(room)
    jest
      .spyOn(client, 'getCrypto')
      .mockReturnValue(cryptoRemembering(ROOM_ID) as never)
    const uploads: { type: unknown; bytes: Uint8Array }[] = []
    jest
      .spyOn(client, 'uploadContent')
      .mockImplementation(async (blob, options) => {
        uploads.push({
          type: options?.type,
          bytes: new Uint8Array(await (blob as Blob).arrayBuffer())
        })
        return { content_uri: 'mxc://localhost/up' }
      })
    const sendMessage = jest
      .spyOn(client, 'sendMessage')
      .mockResolvedValue({ event_id: '$sent' })
    const sender = new MatrixMessageSender(client, () => undefined)

    expect(await sender.saveAttachment(ROOM_ID, FILE, null, null)).toEqual({
      ok: true
    })

    expect(uploads).toHaveLength(1)
    // Neither its type nor its bytes reach the media repository
    expect(uploads[0]?.type).not.toBe('application/pdf')
    expect(Buffer.from(uploads[0]?.bytes ?? []).toString()).not.toContain(
      'salary'
    )
    // The message carries the key of the file, never a clear URL
    const content: unknown = sendMessage.mock.calls[0]?.[2]
    expect(content).toHaveProperty('file.url', 'mxc://localhost/up')
    expect(content).not.toHaveProperty('url')
  })
})

describe('a room whose encryption the state lost, on the homeserver', () => {
  let homeserver: DelayedHomeserver

  beforeEach(async () => {
    homeserver = await startDelayedHomeserver()
    // The rooms of `makeDelayedRepository`: SYNCED_ROOM_ID holds no
    // m.room.encryption, the crypto remembers it encrypted
    jest
      .spyOn(MatrixClient.prototype, 'getCrypto')
      .mockReturnValue(cryptoRemembering(SYNCED_ROOM_ID) as never)
  })

  afterEach(async () => {
    await homeserver.close()
  })

  it('refuses to schedule a message, which would go out in the clear, and sends nothing', async () => {
    const repository = makeDelayedRepository(homeserver)

    expect(
      await repository.scheduledMessages.saveScheduledMessage(
        SYNCED_ROOM_ID,
        'the code is 0451',
        Date.now() + 3_600_000
      )
    ).toEqual({ ok: false, error: 'encrypted_room' })
    expect(homeserver.sends()).toEqual([])
  })

  it('never asks the homeserver for the preview of a link', async () => {
    const repository = makeDelayedRepository(homeserver)

    expect(
      await repository.fetchLinkPreview(
        SYNCED_ROOM_ID,
        'https://secret.example/plan'
      )
    ).toBeNull()
    expect(
      homeserver.requests.filter(request =>
        request.path.includes('preview_url')
      )
    ).toEqual([])
  })
})

describe('a room whose encryption the state lost, a call', () => {
  const FOCUS = 'https://focus.example'
  const originalFetch = global.fetch

  /** The client of the calls, its one room without m.room.encryption. */
  function calls(): MatrixCalls {
    const room = makeStateRoom([{ type: 'm.room.create', content: {} }])
    const client = {
      on: jest.fn(),
      isInitialSyncComplete: () => false,
      matrixRTC: { on: jest.fn() },
      getRoom: (roomId: string) => (roomId === ROOM_ID ? room : null),
      getRooms: () => [room],
      getCrypto: () => cryptoRemembering(ROOM_ID),
      getUserId: () => '@alice:server',
      getDeviceId: () => 'DEVICE',
      getOpenIdToken: () =>
        Promise.resolve({ access_token: 'OPENID', token_type: 'Bearer' })
    } as never
    return new MatrixCalls(client, () => Promise.resolve(FOCUS))
  }

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('is encrypted', async () => {
    expect(await calls().fetchCallEncryption(ROOM_ID)).toBe(true)
  })

  it('takes the call server for encrypted media', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: () => Promise.resolve({ url: 'wss://lk', jwt: 'JWT' })
    })

    expect(await calls().fetchCallServer(ROOM_ID, FOCUS)).toEqual({
      ok: true,
      server: { url: 'wss://lk', token: 'JWT', isEncrypted: true }
    })
  })
})
