// Need of 2026-12-15 (Bob, designer): the files of a gallery go up first, the
// messages are sent once every file is up, back to back (D940).
// `uploadAttachment` puts a file on the server and sends nothing;
// `sendUploaded` sends what was uploaded, in order.
import { createClient } from 'matrix-js-sdk'

import { type UploadedAttachment } from '@/application/ports/MessageSender'

import { MatrixMessageSender } from './MatrixMessageSender'

const ROOM_ID = '!a'

const uploaded = (name: string, isEncrypted = false): UploadedAttachment => ({
  name,
  mimeType: 'image/png',
  isEncrypted,
  content: { msgtype: 'm.image', body: name, url: `mxc://hs/${name}` }
})

/** A ready room; what the server receives is kept in `sent`, in order. */
function senderInRoom(options: { isEncrypted: boolean }): {
  sender: MatrixMessageSender
  sent: Record<string, unknown>[]
  uploadContent: jest.SpyInstance
} {
  const client = createClient({ baseUrl: 'http://localhost', userId: '@me:a' })
  const room = {
    hasEncryptionStateEvent: () => options.isEncrypted,
    findEventById: () => undefined,
    getLiveTimeline: () => ({
      getState: () => ({ getStateEvents: () => ({}) })
    })
  }
  jest.spyOn(client, 'getRoom').mockReturnValue(room as never)
  const uploadContent = jest.spyOn(client, 'uploadContent')
  const sent: Record<string, unknown>[] = []
  jest.spyOn(client, 'sendMessage').mockImplementation((_room, _thread, c) => {
    sent.push({ ...c })
    return Promise.resolve({ event_id: `$${String(sent.length)}` })
  })
  return {
    sender: new MatrixMessageSender(client, () => undefined),
    sent,
    uploadContent
  }
}

afterEach(() => {
  jest.restoreAllMocks()
})

describe('MatrixMessageSender.sendUploaded', () => {
  it('sends every file as its own message, in the order given', async () => {
    const { sender, sent } = senderInRoom({ isEncrypted: false })

    const result = await sender.sendUploaded(
      ROOM_ID,
      [uploaded('a.png'), uploaded('b.png'), uploaded('c.png')],
      null,
      null
    )

    expect(result).toEqual({ ok: true })
    expect(sent.map(content => content.body)).toEqual([
      'a.png',
      'b.png',
      'c.png'
    ])
  })

  it('answers the quoted message with the first file only', async () => {
    const { sender, sent } = senderInRoom({ isEncrypted: false })
    sender.recordServerId('local-1', '$quoted')

    await sender.sendUploaded(
      ROOM_ID,
      [uploaded('a.png'), uploaded('b.png')],
      null,
      'local-1'
    )

    expect(sent[0]).toMatchObject({
      'm.relates_to': { 'm.in_reply_to': { event_id: '$quoted' } }
    })
    expect(sent[1]).not.toHaveProperty('m.relates_to')
  })

  it('has no relation at all without a quoted message', async () => {
    const { sender, sent } = senderInRoom({ isEncrypted: false })

    await sender.sendUploaded(ROOM_ID, [uploaded('a.png')], null, null)

    expect(sent[0]).not.toHaveProperty('m.relates_to')
  })

  it('refuses a file uploaded in the clear when the room became encrypted, and sends nothing', async () => {
    const { sender, sent, uploadContent } = senderInRoom({ isEncrypted: true })

    const result = await sender.sendUploaded(
      ROOM_ID,
      [uploaded('a.png', true), uploaded('b.png', false)],
      null,
      null
    )

    expect(result).toEqual({ ok: false, error: 'room_encryption_changed' })
    expect(sent).toEqual([])
    expect(uploadContent).not.toHaveBeenCalled()
  })

  it('refuses a file encrypted for a room that is no longer encrypted', async () => {
    const { sender, sent } = senderInRoom({ isEncrypted: false })

    const result = await sender.sendUploaded(
      ROOM_ID,
      [uploaded('a.png', true)],
      null,
      null
    )

    expect(result).toEqual({ ok: false, error: 'room_encryption_changed' })
    expect(sent).toEqual([])
  })

  it('sends files uploaded for an encrypted room that is still encrypted', async () => {
    const { sender, sent } = senderInRoom({ isEncrypted: true })

    const result = await sender.sendUploaded(
      ROOM_ID,
      [uploaded('a.png', true)],
      null,
      null
    )

    expect(result).toEqual({ ok: true })
    expect(sent).toHaveLength(1)
  })
})
