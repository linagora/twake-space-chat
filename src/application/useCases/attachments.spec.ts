import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { aMessage } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import {
  makeFetchAttachmentPreview,
  makeFetchSharedContent,
  makeOpenAttachment,
  makeSendAttachment
} from './attachments'

const FILE = {
  name: 'secret plan.pdf',
  mimeType: 'application/pdf',
  data: new Uint8Array([1, 2, 3])
}

describe('sendAttachment', () => {
  it('sends the file and tracks its kind, never its name', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const analytics = new InMemoryAnalytics()

    const result = await makeSendAttachment({
      ...chatPorts(chatRepository),
      analytics
    })('!a', FILE, { input: 'pointer' })

    expect(result).toEqual({ ok: true })
    expect(chatRepository.sentAttachments).toEqual([
      { roomId: '!a', file: FILE, threadId: null, replyToId: null }
    ])
    expect(analytics.events).toEqual([
      {
        name: 'attachment_sent',
        roomId: '!a',
        kind: 'file',
        hasCaption: false,
        input: 'pointer'
      },
      { name: 'attachment_send_succeeded', roomId: '!a', kind: 'file' }
    ])
    expect(JSON.stringify(analytics.events)).not.toContain('secret plan')
  })

  it('tells how far the upload is', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const progress: unknown[] = []

    await makeSendAttachment({
      ...chatPorts(chatRepository),
      analytics: new InMemoryAnalytics()
    })('!a', FILE, {
      input: 'pointer',
      onProgress: step => progress.push(step)
    })

    expect(progress).toEqual([{ loaded: 3, total: 3 }])
  })

  it('refuses an empty file without calling the server', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const analytics = new InMemoryAnalytics()

    const result = await makeSendAttachment({
      ...chatPorts(chatRepository),
      analytics
    })('!a', { ...FILE, data: new Uint8Array() }, { input: 'pointer' })

    expect(result).toEqual({ ok: false, error: 'empty_file' })
    expect(chatRepository.sentAttachments).toEqual([])
  })

  it('refuses a file over the limit of the homeserver before uploading it', async () => {
    const chatRepository = new InMemoryChatRepository({})
    chatRepository.maxUploadSize = 2

    const result = await makeSendAttachment({
      ...chatPorts(chatRepository),
      analytics: new InMemoryAnalytics()
    })('!a', FILE, { input: 'pointer' })

    expect(result).toEqual({ ok: false, error: 'too_large', maxSize: 2 })
    expect(chatRepository.sentAttachments).toEqual([])
  })

  it('sends a file of 4.5 MB when the homeserver accepts 50 MB', async () => {
    const chatRepository = new InMemoryChatRepository({})
    chatRepository.maxUploadSize = 50_000_000

    const result = await makeSendAttachment({
      ...chatPorts(chatRepository),
      analytics: new InMemoryAnalytics()
    })('!a', { ...FILE, data: new Uint8Array(4_500_000) }, { input: 'pointer' })

    expect(result).toEqual({ ok: true })
    expect(chatRepository.sentAttachments).toHaveLength(1)
  })

  it('still sends a file when the homeserver does not tell its limit', async () => {
    const chatRepository = new InMemoryChatRepository({})
    chatRepository.maxUploadSize = null

    const result = await makeSendAttachment({
      ...chatPorts(chatRepository),
      analytics: new InMemoryAnalytics()
    })('!a', { ...FILE, data: new Uint8Array(4_500_000) }, { input: 'pointer' })

    expect(result).toEqual({ ok: true })
  })

  it('accepts a file exactly as large as the limit of the homeserver', async () => {
    const chatRepository = new InMemoryChatRepository({})
    chatRepository.maxUploadSize = FILE.data.length

    const result = await makeSendAttachment({
      ...chatPorts(chatRepository),
      analytics: new InMemoryAnalytics()
    })('!a', FILE, { input: 'pointer' })

    expect(result).toEqual({ ok: true })
  })

  it('reports a failure other than too_large as it is, without a limit', async () => {
    const chatRepository = new InMemoryChatRepository({})
    chatRepository.maxUploadSize = 10_000_000

    const result = await makeSendAttachment({
      ...chatPorts(chatRepository),
      messageSender: {
        saveAttachment: jest
          .fn()
          .mockResolvedValue({ ok: false, error: 'request_failed' })
      },
      analytics: new InMemoryAnalytics()
    })('!a', FILE, { input: 'pointer' })

    expect(result).toEqual({ ok: false, error: 'request_failed' })
  })

  it('tells the limit of the homeserver when the server itself refuses the upload (413)', async () => {
    const chatRepository = new InMemoryChatRepository({})
    chatRepository.maxUploadSize = 10_000_000

    const result = await makeSendAttachment({
      ...chatPorts(chatRepository),
      messageSender: {
        saveAttachment: jest
          .fn()
          .mockResolvedValue({ ok: false, error: 'too_large' })
      },
      analytics: new InMemoryAnalytics()
    })('!a', FILE, { input: 'pointer' })

    expect(result).toEqual({
      ok: false,
      error: 'too_large',
      maxSize: 10_000_000
    })
  })

  it('sends a file as a reply to a message', async () => {
    const chatRepository = new InMemoryChatRepository({})

    await makeSendAttachment({
      ...chatPorts(chatRepository),
      analytics: new InMemoryAnalytics()
    })('!a', FILE, { input: 'pointer', replyToId: '$quoted' })

    expect(chatRepository.sentAttachments[0]?.replyToId).toBe('$quoted')
  })

  it('sends a file in a thread', async () => {
    const chatRepository = new InMemoryChatRepository({})

    await makeSendAttachment({
      ...chatPorts(chatRepository),
      analytics: new InMemoryAnalytics()
    })('!a', FILE, { input: 'pointer', threadId: '$root' })

    expect(chatRepository.sentAttachments[0]?.threadId).toBe('$root')
  })

  it('keeps only the mentions the caption still names', async () => {
    const chatRepository = new InMemoryChatRepository({})

    await makeSendAttachment({
      ...chatPorts(chatRepository),
      analytics: new InMemoryAnalytics()
    })(
      '!a',
      {
        ...FILE,
        caption: 'For Alice',
        captionMentions: [
          { userId: '@alice:x', name: 'Alice' },
          { userId: '@bob:x', name: 'Bob' }
        ]
      },
      { input: 'pointer' }
    )

    expect(chatRepository.sentAttachments[0]?.file.captionMentions).toEqual([
      { userId: '@alice:x', name: 'Alice' }
    ])
  })
})

describe('openAttachment', () => {
  it('gives the bytes of the file of a message', async () => {
    const chatRepository = new InMemoryChatRepository({})
    chatRepository.attachmentContents.set('$1', new Uint8Array([9]))
    const analytics = new InMemoryAnalytics()

    const result = await makeOpenAttachment({
      ...chatPorts(chatRepository),
      analytics
    })('!a', '$1', 'keyboard')

    expect(result).toEqual({ ok: true, data: new Uint8Array([9]) })
  })

  it('tracks a file that cannot be opened', async () => {
    const analytics = new InMemoryAnalytics()

    const result = await makeOpenAttachment({
      ...chatPorts(new InMemoryChatRepository({})),
      analytics
    })('!a', '$missing', 'pointer')

    expect(result).toEqual({ ok: false, error: 'not_found' })
    expect(analytics.events.at(-1)).toEqual({
      name: 'attachment_open_failed',
      roomId: '!a',
      errorCode: 'not_found'
    })
  })
})

describe('fetchAttachmentPreview', () => {
  it('gives the bytes of an image without tracking: the user did nothing', async () => {
    const chatRepository = new InMemoryChatRepository({})
    chatRepository.attachmentContents.set('$1', new Uint8Array([7]))

    const result = await makeFetchAttachmentPreview({
      ...chatPorts(chatRepository)
    })('!a', '$1')

    expect(result).toEqual({ ok: true, data: new Uint8Array([7]) })
  })
})

describe('fetchSharedContent', () => {
  it('sorts what the room shares into its three tabs', async () => {
    const chatRepository = new InMemoryChatRepository({
      messages: {
        '!a': [aMessage({ text: 'see https://twake.app' })]
      }
    })

    const shared = await makeFetchSharedContent({
      ...chatPorts(chatRepository)
    })('!a')

    expect(shared.links.map(link => link.url)).toEqual(['https://twake.app'])
    expect(shared.media).toEqual([])
  })
})
