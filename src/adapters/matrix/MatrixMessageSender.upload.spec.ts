import { createClient, HTTPError, MatrixError } from 'matrix-js-sdk'

import { MatrixMessageSender } from './MatrixMessageSender'

const FILE = {
  name: 'report.pdf',
  mimeType: 'application/pdf',
  data: new Uint8Array(4_500_000)
}

/** A sender whose upload is refused by the server with `failure`. */
function senderRefusedWith(failure: Error): MatrixMessageSender {
  const client = createClient({ baseUrl: 'http://localhost' })
  const room = {
    hasEncryptionStateEvent: () => false,
    getLiveTimeline: () => ({
      getState: () => ({ getStateEvents: () => ({}) })
    })
  }
  jest.spyOn(client, 'getRoom').mockReturnValue(room as never)
  jest.spyOn(client, 'uploadContent').mockRejectedValue(failure)
  return new MatrixMessageSender(client, () => undefined)
}

describe('saveAttachment, an upload the server refuses', () => {
  it('says too_large for M_TOO_LARGE (the media repository of Synapse)', async () => {
    const sender = senderRefusedWith(
      new MatrixError(
        { errcode: 'M_TOO_LARGE', error: 'Upload request body is too large' },
        413
      )
    )

    expect(await sender.saveAttachment('!a', FILE, null, null)).toEqual({
      ok: false,
      error: 'too_large'
    })
  })

  it('says too_large for a bare HTTP 413 (a proxy in front of the server)', async () => {
    const sender = senderRefusedWith(
      new HTTPError('413 Request Entity Too Large', 413)
    )

    expect(await sender.saveAttachment('!a', FILE, null, null)).toEqual({
      ok: false,
      error: 'too_large'
    })
  })

  it('keeps request_failed for another failure, which may work again', async () => {
    const sender = senderRefusedWith(
      new MatrixError({ errcode: 'M_UNKNOWN' }, 502)
    )

    expect(await sender.saveAttachment('!a', FILE, null, null)).toEqual({
      ok: false,
      error: 'request_failed'
    })
  })
})

/** A sender whose upload works; what the room receives is kept in `sent`. */
function senderAccepting(): {
  sender: MatrixMessageSender
  sent: Record<string, unknown>[]
} {
  const client = createClient({ baseUrl: 'http://localhost', userId: '@me:a' })
  const room = {
    hasEncryptionStateEvent: () => false,
    findEventById: () => undefined,
    getLiveTimeline: () => ({
      getState: () => ({ getStateEvents: () => ({}) })
    })
  }
  jest.spyOn(client, 'getRoom').mockReturnValue(room as never)
  jest
    .spyOn(client, 'uploadContent')
    .mockResolvedValue({ content_uri: 'mxc://a/b' })
  const sent: Record<string, unknown>[] = []
  jest.spyOn(client, 'sendMessage').mockImplementation((_room, _thread, c) => {
    sent.push({ ...c })
    return Promise.resolve({ event_id: '$1' })
  })
  return { sender: new MatrixMessageSender(client, () => undefined), sent }
}

const CAPTIONED = {
  name: 'photo.png',
  mimeType: 'image/png',
  data: new Uint8Array([1, 2, 3]),
  caption: 'Look Alice',
  captionMentions: [{ userId: '@alice:localhost', name: 'Alice' }]
}

describe('uploadAttachment, a file that has a caption', () => {
  it('sends nothing and keeps the caption out of the uploaded content', async () => {
    const { sender, sent } = senderAccepting()

    const result = await sender.uploadAttachment('!a', CAPTIONED)

    expect(sent).toEqual([])
    expect(result).toMatchObject({
      ok: true,
      uploaded: {
        name: 'photo.png',
        mimeType: 'image/png',
        isEncrypted: false,
        content: { msgtype: 'm.image', body: 'photo.png', url: 'mxc://a/b' }
      }
    })
    if (!result.ok) throw new Error('upload failed')
    expect(result.uploaded.content).not.toHaveProperty('m.mentions')
    expect(result.uploaded.content).not.toHaveProperty('formatted_body')
    expect(result.uploaded).not.toHaveProperty('caption')
  })
})

describe('saveAttachment, a single file with a caption', () => {
  it('sends the caption and its mentions in the one message', async () => {
    const { sender, sent } = senderAccepting()

    const result = await sender.saveAttachment('!a', CAPTIONED, null, null)

    expect(result).toEqual({ ok: true })
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      msgtype: 'm.image',
      body: 'Look Alice',
      filename: 'photo.png',
      url: 'mxc://a/b',
      'm.mentions': { user_ids: ['@alice:localhost'] },
      format: 'org.matrix.custom.html',
      formatted_body: expect.stringContaining('matrix.to') as string
    })
  })

  it('sends the file name as body without a caption', async () => {
    const { sender, sent } = senderAccepting()

    await sender.saveAttachment(
      '!a',
      { ...CAPTIONED, caption: undefined, captionMentions: undefined },
      null,
      null
    )

    expect(sent[0]).toMatchObject({ body: 'photo.png' })
    expect(sent[0]).not.toHaveProperty('m.mentions')
  })
})
