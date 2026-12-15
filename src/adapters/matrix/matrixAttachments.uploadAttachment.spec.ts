// Need of 2026-12-15 (Bob, designer, D940): `uploadAttachment` puts the file
// on the server and builds the message without sending it; it crosses the
// shared worker (D19), so what it gives is plain data. In an encrypted room
// the file, and its thumbnail, go up encrypted: the message carries `file`
// (key, iv, hashes, url) and never a plain `url`.
import { createClient } from 'matrix-js-sdk'

import { sendUploadedContent, uploadAttachment } from './matrixAttachments'

const FILE = {
  name: 'photo.png',
  mimeType: 'image/png',
  data: new Uint8Array([1, 2, 3]),
  thumbnail: { data: new Uint8Array([4, 5]), width: 80, height: 60 }
}

/** Matchers typed for what they stand for, `expect.*` gives `any`. */
const aString = (): string => expect.any(String) as string
const anMxcUrl = (): string => expect.stringMatching(/^mxc:\/\//) as string
const anEncryptedFile = (): object =>
  expect.objectContaining({
    url: anMxcUrl(),
    key: expect.objectContaining({ k: aString() }) as object,
    iv: aString(),
    hashes: expect.objectContaining({ sha256: aString() }) as object
  }) as object

function clientUploading(): {
  client: ReturnType<typeof createClient>
  sent: Record<string, unknown>[]
} {
  const client = createClient({ baseUrl: 'http://localhost' })
  let count = 0
  jest.spyOn(client, 'uploadContent').mockImplementation(() => {
    count += 1
    return Promise.resolve({ content_uri: `mxc://hs/up${String(count)}` })
  })
  const sent: Record<string, unknown>[] = []
  jest.spyOn(client, 'sendMessage').mockImplementation((_room, _thread, c) => {
    sent.push({ ...c })
    return Promise.resolve({ event_id: '$sent' })
  })
  return { client, sent }
}

afterEach(() => {
  jest.restoreAllMocks()
})

describe('uploadAttachment', () => {
  it('sends nothing: the message is built for a later send', async () => {
    const { client, sent } = clientUploading()

    const content = await uploadAttachment(client, FILE, false)

    expect(sent).toEqual([])
    expect(content).toMatchObject({ msgtype: 'm.image', body: 'photo.png' })
    expect(content).not.toHaveProperty('m.relates_to')
  })

  it('carries the url of the file and of its thumbnail in a clear room', async () => {
    const { client } = clientUploading()

    const content = await uploadAttachment(client, FILE, false)

    expect(content).toHaveProperty('url', anMxcUrl())
    expect(content).not.toHaveProperty('file')
    expect(content.info).toMatchObject({
      thumbnail_url: anMxcUrl()
    })
    expect(content.info).not.toHaveProperty('thumbnail_file')
  })

  it('carries the encrypted file (key, iv, hashes, url) and no plain url in an encrypted room', async () => {
    const { client } = clientUploading()

    const content = await uploadAttachment(client, FILE, true)

    expect(content).not.toHaveProperty('url')
    expect(content.file).toEqual(anEncryptedFile())
  })

  it('encrypts the thumbnail too, never a plain thumbnail_url', async () => {
    const { client } = clientUploading()

    const content = await uploadAttachment(client, FILE, true)

    expect(content.info).not.toHaveProperty('thumbnail_url')
    expect(content.info).toMatchObject({
      thumbnail_file: anEncryptedFile()
    })
  })

  it.each([false, true])(
    'is plain data that structured clone keeps (encrypted: %s)',
    async isEncrypted => {
      const { client } = clientUploading()

      const content = await uploadAttachment(client, FILE, isEncrypted)

      expect(structuredClone(content)).toEqual(content)
    }
  )
})

describe('sendUploadedContent', () => {
  it('sends what uploadAttachment built, as it is, without a quote', async () => {
    const { client, sent } = clientUploading()
    const content = await uploadAttachment(client, FILE, false)

    await sendUploadedContent(client, '!a', content, null, null)

    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject(content)
    expect(sent[0]).not.toHaveProperty('m.relates_to')
  })

  it('answers the quoted message when given one', async () => {
    const { client, sent } = clientUploading()
    const content = await uploadAttachment(client, FILE, false)

    await sendUploadedContent(client, '!a', content, null, '$quoted')

    expect(sent[0]).toMatchObject({
      'm.relates_to': { 'm.in_reply_to': { event_id: '$quoted' } }
    })
  })

  it('does not change the content it was given, so a retry sends the same message', async () => {
    const { client } = clientUploading()
    const content = await uploadAttachment(client, FILE, false)
    const before = structuredClone(content)

    await sendUploadedContent(client, '!a', content, null, '$quoted')

    expect(content).toEqual(before)
  })
})
