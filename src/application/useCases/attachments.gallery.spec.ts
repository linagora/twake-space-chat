// Need of 2026-12-15 (Bob, designer): the files of one gallery go up first;
// the messages are sent once every file is up, back to back, so that the
// recipient gets one ready gallery. `uploadAttachment` puts a file on the
// server and sends nothing; `sendUploadedAttachments` sends what was
// uploaded, in order. The caption and its mentions are given at send time,
// not at upload: they go with the last file actually sent, so that dropping
// the last file of a gallery keeps the caption (feedback of 2026-12-15).
import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import {
  makeSendUploadedAttachments,
  makeUploadAttachment
} from './attachments'

const PHOTO = {
  name: 'photo.png',
  mimeType: 'image/png',
  data: new Uint8Array([1, 2, 3]),
  batch: 'trip'
}
const CLIP = {
  name: 'clip.mp4',
  mimeType: 'video/mp4',
  data: new Uint8Array([4, 5, 6]),
  batch: 'trip'
}

function setup(): {
  chatRepository: InMemoryChatRepository
  analytics: InMemoryAnalytics
  upload: ReturnType<typeof makeUploadAttachment>
  sendUploaded: ReturnType<typeof makeSendUploadedAttachments>
} {
  const chatRepository = new InMemoryChatRepository({})
  const analytics = new InMemoryAnalytics()
  const ports = chatPorts(chatRepository)
  return {
    chatRepository,
    analytics,
    upload: makeUploadAttachment({ ...ports, analytics }),
    sendUploaded: makeSendUploadedAttachments({ ...ports, analytics })
  }
}

describe('uploadAttachment, a file of a gallery goes up', () => {
  it('sends nothing: the room shows no message of it', async () => {
    const { chatRepository, upload } = setup()

    const result = await upload('!a', PHOTO, { input: 'pointer' })

    expect(result.ok).toBe(true)
    expect(chatRepository.sentAttachments).toEqual([])
  })

  it('tells how far the upload is', async () => {
    const { upload } = setup()
    const progress: unknown[] = []

    await upload('!a', PHOTO, {
      input: 'pointer',
      onProgress: step => progress.push(step)
    })

    expect(progress).toEqual([{ loaded: 3, total: 3 }])
  })

  it('refuses an empty file without calling the server', async () => {
    const { upload } = setup()

    expect(
      await upload(
        '!a',
        { ...PHOTO, data: new Uint8Array() },
        { input: 'pointer' }
      )
    ).toEqual({ ok: false, error: 'empty_file' })
  })

  it('refuses a file over the limit of the homeserver, telling the limit', async () => {
    const { chatRepository, upload } = setup()
    chatRepository.maxUploadSize = 2

    expect(await upload('!a', PHOTO, { input: 'pointer' })).toEqual({
      ok: false,
      error: 'too_large',
      maxSize: 2
    })
  })

  it('accepts a file exactly as large as the limit of the homeserver', async () => {
    const { chatRepository, upload } = setup()
    chatRepository.maxUploadSize = PHOTO.data.length

    expect((await upload('!a', PHOTO, { input: 'pointer' })).ok).toBe(true)
  })

  it('reports a failure other than too_large as it is, without a limit', async () => {
    const chatRepository = new InMemoryChatRepository({})
    chatRepository.maxUploadSize = 10_000_000
    const upload = makeUploadAttachment({
      ...chatPorts(chatRepository),
      messageSender: {
        uploadAttachment: jest
          .fn()
          .mockResolvedValue({ ok: false, error: 'request_failed' })
      },
      analytics: new InMemoryAnalytics()
    })

    expect(await upload('!a', PHOTO, { input: 'pointer' })).toEqual({
      ok: false,
      error: 'request_failed'
    })
  })

  it('tracks the failure by its code, never the name of the file', async () => {
    const { chatRepository, analytics, upload } = setup()
    chatRepository.maxUploadSize = 2

    await upload('!a', PHOTO, { input: 'pointer' })

    expect(analytics.events).toContainEqual({
      name: 'attachment_send_failed',
      roomId: '!a',
      errorCode: 'too_large'
    })
    expect(JSON.stringify(analytics.events)).not.toContain('photo.png')
  })
})

describe('sendUploadedAttachments, the gallery goes out', () => {
  async function uploaded(
    upload: ReturnType<typeof makeUploadAttachment>
  ): Promise<Parameters<ReturnType<typeof makeSendUploadedAttachments>>[1]> {
    const first = await upload('!a', PHOTO, { input: 'pointer' })
    const second = await upload('!a', CLIP, { input: 'pointer' })
    if (!first.ok || !second.ok) throw new Error('upload failed')
    return [first.uploaded, second.uploaded]
  }

  it('sends the files in the order of the list, once all are uploaded', async () => {
    const { chatRepository, upload, sendUploaded } = setup()
    const files = await uploaded(upload)
    expect(chatRepository.sentAttachments).toEqual([])

    const result = await sendUploaded('!a', files, { caption: 'Our trip' })

    expect(result).toEqual({ ok: true })
    expect(chatRepository.sentAttachments.map(sent => sent.file.name)).toEqual([
      'photo.png',
      'clip.mp4'
    ])
    expect(chatRepository.sentAttachments.map(sent => sent.file.batch)).toEqual(
      ['trip', 'trip']
    )
    expect(chatRepository.sentAttachments[1]?.file.caption).toBe('Our trip')
  })

  it('sends into the thread, and answers the quoted message with the first file only', async () => {
    const { chatRepository, upload, sendUploaded } = setup()
    const files = await uploaded(upload)

    await sendUploaded('!a', files, { threadId: '$root', replyToId: '$quoted' })

    expect(
      chatRepository.sentAttachments.map(({ threadId, replyToId }) => ({
        threadId,
        replyToId
      }))
    ).toEqual([
      { threadId: '$root', replyToId: '$quoted' },
      { threadId: '$root', replyToId: null }
    ])
  })

  it('puts the caption on the last file only', async () => {
    const { chatRepository, upload, sendUploaded } = setup()
    const files = await uploaded(upload)

    await sendUploaded('!a', files, { caption: 'Our trip' })

    expect(
      chatRepository.sentAttachments.map(sent => sent.file.caption || '')
    ).toEqual(['', 'Our trip'])
  })

  it('puts the caption on the new last file when the captioned one is left out', async () => {
    const { chatRepository, upload, sendUploaded } = setup()
    const files = await uploaded(upload)

    await sendUploaded('!a', files.slice(0, 1), { caption: 'Our trip' })

    expect(chatRepository.sentAttachments).toHaveLength(1)
    expect(chatRepository.sentAttachments[0]?.file.caption).toBe('Our trip')
  })

  it('keeps only the mentions its caption still names, on the last file', async () => {
    const { chatRepository, upload, sendUploaded } = setup()
    const files = await uploaded(upload)

    await sendUploaded('!a', files, {
      caption: 'Hello Ada',
      mentions: [
        { userId: '@ada:x', name: 'Ada' },
        { userId: '@bob:x', name: 'Bob' }
      ]
    })

    expect(
      chatRepository.sentAttachments[0]?.file.captionMentions ?? []
    ).toEqual([])
    expect(chatRepository.sentAttachments[1]?.file.captionMentions).toEqual([
      { userId: '@ada:x', name: 'Ada' }
    ])
  })

  it('tracks that a caption was sent once, with the last file', async () => {
    const { analytics, upload, sendUploaded } = setup()
    const files = await uploaded(upload)

    await sendUploaded('!a', files, { caption: 'Our trip' })

    expect(
      analytics.events
        .filter(event => event.name === 'attachment_sent')
        .map(event => ('hasCaption' in event ? event.hasCaption : null))
    ).toEqual([false, true])
  })

  it('tracks each file sent, by its kind, never its name', async () => {
    const { analytics, upload, sendUploaded } = setup()
    const files = await uploaded(upload)

    await sendUploaded('!a', files, { caption: 'Our trip' })

    expect(
      analytics.events.filter(
        event => event.name === 'attachment_send_succeeded'
      )
    ).toEqual([
      { name: 'attachment_send_succeeded', roomId: '!a', kind: 'image' },
      { name: 'attachment_send_succeeded', roomId: '!a', kind: 'video' }
    ])
    expect(JSON.stringify(analytics.events)).not.toContain('clip.mp4')
  })
})
