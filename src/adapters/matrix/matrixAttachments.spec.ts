import {
  ConnectionError,
  createClient,
  MatrixError,
  MatrixEvent
} from 'matrix-js-sdk'

import {
  buildCaptionEdit,
  readAttachment,
  sendAttachment,
  attachmentStreamUrl
} from './matrixAttachments'
import { setSdkErrorSink, setSdkWarnSink } from './quietLogger'

const FILE = {
  name: 'photo.png',
  mimeType: 'image/png',
  data: new Uint8Array([1, 2, 3])
}

/** What the room receives for a file sent without encryption. */
const sendInClear = async (
  file: Parameters<typeof sendAttachment>[2],
  replyToId: string | null = null
): Promise<unknown> => {
  const client = createClient({ baseUrl: 'http://localhost' })
  jest
    .spyOn(client, 'uploadContent')
    .mockResolvedValue({ content_uri: 'mxc://a/b' })
  const sendMessage = jest
    .spyOn(client, 'sendMessage')
    .mockResolvedValue({ event_id: '$sent' })

  await sendAttachment(client, '!a', file, false, null, replyToId)

  return sendMessage.mock.calls[0]?.[2]
}

describe('readAttachment, a file of the Flutter client', () => {
  it('reads the m.file typed file/video as a video', () => {
    const event = new MatrixEvent({
      type: 'm.room.message',
      content: {
        msgtype: 'm.file',
        body: 'Look at this',
        filename: 'Capture.webm',
        url: 'mxc://a/b',
        info: { mimetype: 'file/video', size: 650356 }
      }
    })

    expect(readAttachment(event)).toMatchObject({
      kind: 'video',
      mimeType: 'video/webm',
      name: 'Capture.webm',
      size: 650356
    })
  })
})

describe('sendAttachment', () => {
  it('answers the quoted message', async () => {
    const content = await sendInClear(FILE, '$quoted')

    expect(content).toMatchObject({
      'm.relates_to': { 'm.in_reply_to': { event_id: '$quoted' } }
    })
  })

  it('has no relation without a quoted message', async () => {
    expect(await sendInClear(FILE)).not.toHaveProperty('m.relates_to')
  })

  it('sends the name of the file as the body when there is no caption', async () => {
    const content = await sendInClear(FILE)

    expect(content).toMatchObject({ msgtype: 'm.image', body: 'photo.png' })
    expect(content).not.toHaveProperty('filename')
  })

  it('sends the caption as the body and keeps the name in filename', async () => {
    const content = await sendInClear({ ...FILE, caption: 'Our new office' })

    expect(content).toMatchObject({
      msgtype: 'm.image',
      body: 'Our new office',
      filename: 'photo.png'
    })
  })

  it('sends the people mentioned in the caption as real mentions', async () => {
    const content = await sendInClear({
      ...FILE,
      caption: 'Look Alice',
      captionMentions: [{ userId: '@alice:localhost', name: 'Alice' }]
    })

    expect(content).toMatchObject({
      msgtype: 'm.image',
      body: 'Look Alice',
      filename: 'photo.png',
      'm.mentions': { user_ids: ['@alice:localhost'] },
      format: 'org.matrix.custom.html',
      formatted_body: expect.stringContaining('matrix.to') as string
    })
  })

  it('sends a voice message as Element and the Flutter client read it', async () => {
    const content = await sendInClear({
      name: 'Voice message.ogg',
      mimeType: 'audio/ogg',
      data: new Uint8Array([1]),
      duration: 4200,
      voice: { waveform: [0, 512, 1024] }
    })

    expect(content).toMatchObject({
      msgtype: 'm.audio',
      info: { mimetype: 'audio/ogg', duration: 4200 },
      'org.matrix.msc3245.voice': {},
      'org.matrix.msc1767.audio': { duration: 4200, waveform: [0, 512, 1024] }
    })
  })
})

describe('readAttachment', () => {
  const audio = (content: Record<string, unknown>): MatrixEvent =>
    new MatrixEvent({
      type: 'm.room.message',
      event_id: '$a',
      content: {
        msgtype: 'm.audio',
        body: 'a.ogg',
        info: { mimetype: 'audio/ogg', duration: 3000 },
        ...content
      }
    })

  it('tells that a video has a still, clear or encrypted', () => {
    const video = (info: Record<string, unknown>): MatrixEvent =>
      audio({ msgtype: 'm.video', url: 'mxc://a/v', info })
    expect(readAttachment(video({}))?.hasThumbnail).toBeUndefined()
    expect(
      readAttachment(video({ thumbnail_url: 'mxc://a/t' }))?.hasThumbnail
    ).toBe(true)
    expect(
      readAttachment(video({ thumbnail_file: { url: 'mxc://a/t' } }))
        ?.hasThumbnail
    ).toBe(true)
  })

  it('strips the bidi overrides of a file name', () => {
    const attachment = readAttachment(audio({ filename: 'a‮gpj.exe⁦' }))

    expect(attachment?.name).toBe('agpj.exe')
  })

  it('reads a voice message and the valid points of its waveform', () => {
    const attachment = readAttachment(
      audio({
        'org.matrix.msc3245.voice': {},
        'org.matrix.msc1767.audio': { waveform: [10, 'x', 2000, 1024] }
      })
    )

    expect(attachment).toMatchObject({ kind: 'audio', duration: 3000 })
    expect(attachment?.voice).toEqual({ waveform: [10, 1024] })
  })

  it('reads back the send a file belongs to (#567)', async () => {
    const content = (await sendInClear({ ...FILE, batch: 'b1' })) as Record<
      string,
      unknown
    >
    const event = new MatrixEvent({
      type: 'm.room.message',
      event_id: '$i',
      content: { ...content, url: 'mxc://a/b' }
    })

    expect(readAttachment(event)?.batch).toBe('b1')
    expect(readAttachment(audio({}))?.batch).toBeUndefined()
  })

  it('reads an audio file without the voice mark as a plain file', () => {
    expect(readAttachment(audio({}))?.voice).toBeUndefined()
  })
})

describe('buildCaptionEdit', () => {
  const content = {
    msgtype: 'm.image',
    body: 'photo.png',
    url: 'mxc://x/y',
    info: { mimetype: 'image/png', size: 3 }
  }

  it('puts the caption in the body and the name in filename', () => {
    expect(buildCaptionEdit(content, 'New')).toEqual({
      ...content,
      body: 'New',
      filename: 'photo.png',
      // Nobody named: no server guesses mentions from the caption
      'm.mentions': {}
    })
  })

  it('goes back to the name as body when the caption is emptied', () => {
    const captioned = { ...content, body: 'Old', filename: 'photo.png' }

    expect(buildCaptionEdit(captioned, '')).toEqual(content)
  })

  it('keeps the encrypted file', () => {
    const file = { url: 'mxc://x/z', key: {}, iv: 'a', hashes: {}, v: 'v2' }

    expect(
      buildCaptionEdit({ ...content, url: undefined, file }, 'C')
    ).toMatchObject({ file, body: 'C' })
  })
})

describe('sendAttachment thumbnail', () => {
  it('uploads the thumbnail and describes it in the info', async () => {
    const content = await sendInClear({
      ...FILE,
      thumbnail: { data: new Uint8Array([9, 9]), width: 800, height: 600 }
    })

    expect(content).toMatchObject({
      info: {
        thumbnail_url: 'mxc://a/b',
        thumbnail_info: { mimetype: 'image/jpeg', size: 2, w: 800, h: 600 }
      }
    })
  })

  it('uploads the thumbnail and the file together (D513)', async () => {
    const client = createClient({ baseUrl: 'http://localhost' })
    const answers: (() => void)[] = []
    const upload = jest.spyOn(client, 'uploadContent').mockImplementation(
      (_data, options) =>
        new Promise(resolve => {
          answers.push(() => {
            resolve({ content_uri: `mxc://a/${options?.name ?? ''}` })
          })
        })
    )
    const sendMessage = jest
      .spyOn(client, 'sendMessage')
      .mockResolvedValue({ event_id: '$sent' })

    const sending = sendAttachment(
      client,
      '!a',
      {
        ...FILE,
        thumbnail: { data: new Uint8Array([9, 9]), width: 800, height: 600 }
      },
      false
    )
    await Promise.resolve()

    expect(upload).toHaveBeenCalledTimes(2)
    answers.forEach(answer => {
      answer()
    })
    await sending
    expect(sendMessage.mock.calls[0]?.[2]).toMatchObject({
      url: 'mxc://a/photo.png',
      info: { thumbnail_url: 'mxc://a/thumbnail.jpg' }
    })
  })

  it('sends without the thumbnail when only the thumbnail fails', async () => {
    const client = createClient({ baseUrl: 'http://localhost' })
    jest
      .spyOn(client, 'uploadContent')
      .mockImplementation((_data, options) =>
        options?.name === 'thumbnail.jpg'
          ? Promise.reject(new Error('thumbnail refused'))
          : Promise.resolve({ content_uri: 'mxc://a/photo.png' })
      )
    const sendMessage = jest
      .spyOn(client, 'sendMessage')
      .mockResolvedValue({ event_id: '$sent' })

    await sendAttachment(
      client,
      '!a',
      {
        ...FILE,
        thumbnail: { data: new Uint8Array([9, 9]), width: 800, height: 600 }
      },
      false
    )

    const sent = sendMessage.mock.calls[0]?.[2]
    expect(sent).toMatchObject({ url: 'mxc://a/photo.png' })
    expect(sent).not.toHaveProperty('info.thumbnail_url')
    expect(sent).not.toHaveProperty('info.thumbnail_info')
  })

  it('sends nothing once stopped, even when the file landed', async () => {
    const client = createClient({ baseUrl: 'http://localhost' })
    const abortController = new AbortController()
    jest
      .spyOn(client, 'uploadContent')
      .mockImplementation((_data, options) =>
        options?.name === 'thumbnail.jpg'
          ? Promise.reject(new Error('aborted'))
          : Promise.resolve({ content_uri: 'mxc://a/photo.png' })
      )
    const sendMessage = jest.spyOn(client, 'sendMessage')
    abortController.abort()

    await expect(
      sendAttachment(
        client,
        '!a',
        {
          ...FILE,
          thumbnail: { data: new Uint8Array([9, 9]), width: 800, height: 600 }
        },
        false,
        null,
        null,
        undefined,
        abortController
      )
    ).rejects.toThrow()
    expect(sendMessage).not.toHaveBeenCalled()
  })

  it('has no thumbnail fields without one', async () => {
    expect(await sendInClear(FILE)).not.toHaveProperty('info.thumbnail_url')
  })
})

describe('attachmentStreamUrl', () => {
  const client = createClient({ baseUrl: 'https://hs.test' })
  const event = (content: Record<string, unknown>): MatrixEvent =>
    new MatrixEvent({ type: 'm.room.message', content })

  it('gives the media URL of an unencrypted file', () => {
    expect(
      attachmentStreamUrl(client, event({ url: 'mxc://hs/abc' }))
    ).toContain('https://hs.test/_matrix/client/v1/media/download/hs/abc')
  })

  it('gives none for an encrypted file or no file', () => {
    expect(
      attachmentStreamUrl(client, event({ file: { url: 'mxc://hs/abc' } }))
    ).toBeNull()
    expect(attachmentStreamUrl(client, event({}))).toBeNull()
  })
})

// Sentry 384: matrix-js-sdk rejects an upload with an AbortError (XHR status
// 0) or a ConnectionError when the connection drops. That is no bug: only a
// breadcrumb. The caller still gets the rejection.
describe('sendAttachment when the upload fails', () => {
  const errors: string[] = []
  const warnings: string[] = []
  beforeEach(() => {
    errors.length = 0
    warnings.length = 0
    setSdkErrorSink(message => {
      errors.push(message)
    })
    setSdkWarnSink(message => {
      warnings.push(message)
    })
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
    jest.spyOn(console, 'warn').mockImplementation(() => undefined)
  })
  afterEach(() => {
    setSdkErrorSink(() => undefined)
    setSdkWarnSink(() => undefined)
    jest.restoreAllMocks()
  })

  const failWith = async (reason: unknown): Promise<unknown> => {
    const client = createClient({ baseUrl: 'http://localhost' })
    jest.spyOn(client, 'uploadContent').mockRejectedValue(reason)
    return await sendAttachment(client, '!a', FILE, false).then(
      () => null,
      (error: unknown) => error
    )
  }

  it.each<[string, () => unknown]>([
    [
      'an AbortError of the dropped connection',
      () => new DOMException('The operation was aborted.', 'AbortError')
    ],
    [
      'a ConnectionError',
      () => new ConnectionError('fetch failed', new Error('down'))
    ]
  ])(
    'keeps %s out of the error reports, as a warning that names the send, and still rejects',
    async (_name, make) => {
      const reason = make()

      const rejected = await failWith(reason)

      expect(rejected).toBe(reason)
      expect(errors).toEqual([])
      expect(warnings).toHaveLength(1)
      expect(warnings[0]).toMatch(/attachment/i)
    }
  )

  it.each<[string, () => unknown]>([
    [
      'a refusal of the server (403)',
      () => new MatrixError({ errcode: 'M_FORBIDDEN' }, 403)
    ],
    [
      'a file too large (413)',
      () => new MatrixError({ errcode: 'M_TOO_LARGE' }, 413)
    ],
    ['a plain error', () => new Error('boom')]
  ])('still reports %s as Error sending attachment', async (_name, make) => {
    const reason = make()

    const rejected = await failWith(reason)

    expect(rejected).toBe(reason)
    expect(errors).toEqual(['Error sending attachment'])
  })
})
