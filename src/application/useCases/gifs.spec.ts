import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type Gifs } from '@/application/ports/Gifs'
import { type Gif } from '@/domain/gif'

import { type SendAttachment } from './attachments'
import { makeSendGif } from './gifs'

const gif: Gif = {
  id: 'a',
  title: 'Happy cat',
  previewUrl: 'https://proxy/p',
  url: 'https://proxy/full',
  width: 200,
  height: 100
}

const makeGifs = (file: Awaited<ReturnType<Gifs['fetchFile']>>): Gifs => ({
  searchPlaceholder: () => Promise.resolve('Search KLIPY'),
  trending: () => Promise.resolve(null),
  search: () => Promise.resolve(null),
  fetchFile: () => Promise.resolve(file)
})

describe('sendGif', () => {
  it('sends the downloaded bytes as an image named by the title', async () => {
    const sent: unknown[][] = []
    const sendAttachment: SendAttachment = (...args) => {
      sent.push(args)
      return Promise.resolve({ ok: true })
    }
    const analytics = new InMemoryAnalytics()
    const data = new Uint8Array([1, 2, 3])
    const onProgress = (): void => undefined

    const result = await makeSendGif({
      gifs: makeGifs({ ok: true, file: { data, mimeType: 'image/gif' } }),
      sendAttachment,
      analytics
    })('!room', gif, { input: 'pointer', threadId: '$thread', onProgress })

    expect(result).toEqual({ ok: true })
    expect(sent).toEqual([
      [
        '!room',
        {
          name: 'Happy cat.gif',
          mimeType: 'image/gif',
          data,
          dimensions: { width: 200, height: 100 }
        },
        // The progress bar of the composer follows the upload
        { input: 'pointer', threadId: '$thread', onProgress }
      ]
    ])
    expect(analytics.events).toEqual([
      { name: 'gif_sent', roomId: '!room', input: 'pointer' }
    ])
  })

  it('sends nothing when the signature expired', async () => {
    const sendAttachment: SendAttachment = () => {
      throw new Error('must not send')
    }
    const analytics = new InMemoryAnalytics()
    const result = await makeSendGif({
      gifs: makeGifs({ ok: false, error: 'expired' }),
      sendAttachment,
      analytics
    })('!room', gif, { input: 'pointer' })

    expect(result).toEqual({ ok: false, error: 'expired' })
    expect(analytics.events[1]).toEqual({
      name: 'gif_download_failed',
      roomId: '!room',
      errorCode: 'expired'
    })
  })
})
