import { aMessage } from '@/test/builders'

import { type Attachment } from './attachment'
import { type Message } from './message'
import { computeSharedContent, extractLinks } from './sharedContent'

const makeMessage = (id: string, overrides: Partial<Message> = {}): Message =>
  aMessage({ id, text: '', sentAt: Number(id.slice(1)), ...overrides })

const makeAttachment = (
  kind: Attachment['kind'],
  name: string
): Attachment => ({
  kind,
  name,
  mimeType: 'x/y',
  size: 1,
  isEncrypted: true,
  dimensions: null,
  duration: null
})

describe('extractLinks', () => {
  it('finds links and drops the punctuation that ends a sentence', () => {
    expect(
      extractLinks('see https://twake.app/docs, and (http://a.b/c?d=1). Bye')
    ).toEqual(['https://twake.app/docs', 'http://a.b/c?d=1'])
  })

  it('finds www. addresses, as the timeline does', () => {
    expect(extractLinks('go to www.twake.app/docs.')).toEqual([
      'https://www.twake.app/docs'
    ])
  })

  it('finds nothing in a text without link', () => {
    expect(extractLinks('no link here, report.pdf is not one')).toEqual([])
  })

  it('gives a bare domain its https, for the Links tab and the preview', () => {
    expect(extractLinks('see facebook.com')).toEqual(['https://facebook.com'])
  })
})

describe('computeSharedContent', () => {
  it('sorts the messages into media, links and files, newest first', () => {
    const content = computeSharedContent([
      makeMessage('$1', { attachment: makeAttachment('image', 'a.png') }),
      makeMessage('$2', { attachment: makeAttachment('file', 'b.pdf') }),
      makeMessage('$3', {
        text: 'read https://twake.app and https://twake.app'
      }),
      makeMessage('$4', { attachment: makeAttachment('video', 'c.mp4') })
    ])

    expect(content.media.map(item => item.attachment.name)).toEqual([
      'c.mp4',
      'a.png'
    ])
    expect(content.files.map(item => item.attachment.name)).toEqual(['b.pdf'])
    expect(content.links.map(link => link.url)).toEqual(['https://twake.app'])
  })

  it('is empty for a room without any of them', () => {
    expect(computeSharedContent([makeMessage('$1', { text: 'hi' })])).toEqual({
      media: [],
      links: [],
      files: []
    })
  })
})
