// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { createClient } from 'matrix-js-sdk'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp, type ChatApp } from '@/app/createChatApp'

import { registerUser } from './registerUser'
import { startMatrixChat, type MatrixChat } from '../startMatrixChat'

const HOMESERVER = 'http://127.0.0.1:8008'
const PASSWORD = 'password'
const POLL_INTERVAL_MS = 500
const POLL_TIMEOUT_MS = 40_000
const RUN = String(Date.now())

async function waitFor<T>(read: () => Promise<T | null | false>): Promise<T> {
  const deadline = Date.now() + POLL_TIMEOUT_MS
  for (;;) {
    const value = await read()
    if (value) return value
    if (Date.now() > deadline) throw new Error('Timed out')
    await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS))
  }
}

async function startUser(
  username: string
): Promise<{ chat: MatrixChat; app: ChatApp }> {
  await registerUser(HOMESERVER, username, PASSWORD)
  const response = await createClient({ baseUrl: HOMESERVER }).loginRequest({
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: username },
    password: PASSWORD
  })
  const chat = await startMatrixChat(
    {
      homeserverUrl: HOMESERVER,
      userId: response.user_id,
      deviceId: response.device_id,
      accessToken: response.access_token
    },
    { useIndexedDB: false }
  )
  const app = createChatApp({
    chatRepository: chat.repository,
    encryption: chat.encryption,
    analytics: new InMemoryAnalytics()
  })
  return { chat, app }
}

const TEXT_BYTES = new TextEncoder().encode('hello, this is a secret file')
const IMAGE_BYTES = Uint8Array.from({ length: 300 }, (_, index) => index % 256)

describe('attachments on a real Synapse', () => {
  let sender: { chat: MatrixChat; app: ChatApp }
  let receiver: { chat: MatrixChat; app: ChatApp }
  let encryptedRoomId: string
  let plainRoomId: string

  const makeRoom = async (isEncrypted: boolean): Promise<string> => {
    const roomId = (
      await sender.chat.client.createRoom({
        name: isEncrypted ? 'Encrypted' : 'Plain',
        invite: [receiver.chat.client.getUserId() ?? ''],
        initial_state: isEncrypted
          ? [
              {
                type: 'm.room.encryption',
                state_key: '',
                content: { algorithm: 'm.megolm.v1.aes-sha2' }
              }
            ]
          : []
      })
    ).room_id
    await receiver.chat.client.joinRoom(roomId)
    // A room appears before its state: wait for what sending depends on
    for (const user of [sender, receiver]) {
      await waitFor(() =>
        Promise.resolve(
          isEncrypted
            ? user.chat.client.getRoom(roomId)?.hasEncryptionStateEvent()
            : user.chat.client.getRoom(roomId)
        )
      )
    }
    return roomId
  }

  beforeAll(async () => {
    sender = await startUser(`sender${RUN}`)
    receiver = await startUser(`receiver${RUN}`)
    encryptedRoomId = await makeRoom(true)
    plainRoomId = await makeRoom(false)
  }, 120_000)

  afterAll(() => {
    sender.chat.stop()
    receiver.chat.stop()
  })

  it('sends a file encrypted: the server stores bytes it cannot read', async () => {
    const result = await sender.app.sendAttachment(
      encryptedRoomId,
      { name: 'secret.txt', mimeType: 'text/plain', data: TEXT_BYTES },
      'pointer'
    )
    const message = await waitFor(async () => {
      const view = await receiver.app.fetchChatView(encryptedRoomId)
      return view?.messages.find(m => m.attachment !== null) ?? false
    })

    expect(result).toEqual({ ok: true })
    expect(message.attachment).toEqual({
      kind: 'file',
      name: 'secret.txt',
      mimeType: 'text/plain',
      size: TEXT_BYTES.length,
      isEncrypted: true
    })

    // What the server holds is not the file
    const event = receiver.chat.client
      .getRoom(encryptedRoomId)
      ?.findEventById(message.id)
    const file = event?.getContent().file as { url: string }
    const httpUrl = receiver.chat.client.mxcUrlToHttp(
      file.url,
      undefined,
      undefined,
      undefined,
      false,
      true,
      true
    )
    const stored = new Uint8Array(
      await (
        await fetch(httpUrl ?? '', {
          headers: {
            Authorization: `Bearer ${receiver.chat.client.getAccessToken() ?? ''}`
          }
        })
      ).arrayBuffer()
    )
    expect(stored.length).toBe(TEXT_BYTES.length)
    expect(new TextDecoder().decode(stored)).not.toContain('secret file')
  })

  it('opens the encrypted file for the receiver, byte for byte', async () => {
    const view = await receiver.app.fetchChatView(encryptedRoomId)
    const message = view?.messages.find(m => m.attachment !== null)

    const opened = await receiver.app.openAttachment(
      encryptedRoomId,
      message?.id ?? '',
      'pointer'
    )

    expect(opened).toEqual({ ok: true, data: TEXT_BYTES })
  })

  it('sends an image in a room without encryption, and lists it as media', async () => {
    const result = await sender.app.sendAttachment(
      plainRoomId,
      { name: 'photo.png', mimeType: 'image/png', data: IMAGE_BYTES },
      'pointer'
    )
    const message = await waitFor(async () => {
      const view = await receiver.app.fetchChatView(plainRoomId)
      return view?.messages.find(m => m.attachment !== null) ?? false
    })
    const opened = await receiver.app.openAttachment(
      plainRoomId,
      message.id,
      'pointer'
    )
    const shared = await receiver.app.fetchSharedContent(plainRoomId)

    expect(result).toEqual({ ok: true })
    expect(message.attachment).toMatchObject({
      kind: 'image',
      isEncrypted: false
    })
    expect(opened).toEqual({ ok: true, data: IMAGE_BYTES })
    expect(shared.media.map(item => item.attachment.name)).toEqual([
      'photo.png'
    ])
  })
})
