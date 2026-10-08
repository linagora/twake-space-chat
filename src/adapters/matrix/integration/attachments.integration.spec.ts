// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { makeSharedRoom, startUser, waitFor, type ChatUser } from './chatUsers'

const RUN = String(Date.now())

const TEXT_BYTES = new TextEncoder().encode('hello, this is a secret file')
const IMAGE_BYTES = Uint8Array.from({ length: 300 }, (_, index) => index % 256)

describe('attachments on a real Synapse', () => {
  let sender: ChatUser
  let receiver: ChatUser
  let encryptedRoomId: string
  let plainRoomId: string

  beforeAll(async () => {
    sender = await startUser(`sender${RUN}`)
    receiver = await startUser(`receiver${RUN}`)
    encryptedRoomId = await makeSharedRoom(sender, receiver, true)
    plainRoomId = await makeSharedRoom(sender, receiver, false)
  }, 120_000)

  afterAll(() => {
    sender.chat.stop()
    receiver.chat.stop()
  })

  it('sends a file encrypted: the server stores bytes it cannot read', async () => {
    const result = await sender.app.attachments.sendAttachment(
      encryptedRoomId,
      { name: 'secret.txt', mimeType: 'text/plain', data: TEXT_BYTES },
      { input: 'pointer' }
    )
    const message = await waitFor(async () => {
      const view = await receiver.app.messages.fetchChatView(encryptedRoomId)
      return view?.messages.find(m => m.attachment !== null) ?? false
    })

    expect(result).toEqual({ ok: true })
    expect(message.attachment).toEqual({
      kind: 'file',
      name: 'secret.txt',
      mimeType: 'text/plain',
      size: TEXT_BYTES.length,
      isEncrypted: true,
      dimensions: null,
      duration: null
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
    const view = await receiver.app.messages.fetchChatView(encryptedRoomId)
    const message = view?.messages.find(m => m.attachment !== null)

    const opened = await receiver.app.attachments.openAttachment(
      encryptedRoomId,
      message?.id ?? '',
      'pointer'
    )

    expect(opened).toEqual({ ok: true, data: TEXT_BYTES })
  })

  it('sends an image in a room without encryption, and lists it as media', async () => {
    const result = await sender.app.attachments.sendAttachment(
      plainRoomId,
      {
        name: 'photo.png',
        mimeType: 'image/png',
        data: IMAGE_BYTES,
        dimensions: { width: 64, height: 48 }
      },
      { input: 'pointer' }
    )
    const message = await waitFor(async () => {
      const view = await receiver.app.messages.fetchChatView(plainRoomId)
      return view?.messages.find(m => m.attachment !== null) ?? false
    })
    const opened = await receiver.app.attachments.openAttachment(
      plainRoomId,
      message.id,
      'pointer'
    )
    const shared =
      await receiver.app.attachments.fetchSharedContent(plainRoomId)

    expect(result).toEqual({ ok: true })
    expect(message.attachment).toMatchObject({
      kind: 'image',
      isEncrypted: false,
      // The receiver keeps the place of the image before loading it
      dimensions: { width: 64, height: 48 }
    })
    expect(opened).toEqual({ ok: true, data: IMAGE_BYTES })
    expect(shared.media.map(item => item.attachment.name)).toEqual([
      'photo.png'
    ])
  })
})
