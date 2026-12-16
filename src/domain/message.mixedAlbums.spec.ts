// Need of 2026-12-15 (Bob, designer): « I still can't send mixed media files
// in gallery mode. When I select images and videos, I expect them to be
// grouped into a gallery rather than sent one after another. » D89 joins the
// images one person sent together; a video of the same send joins them too.
import { aMessage, aThread } from '@/test/builders'

import { groupAlbums, type Message } from './message'

const T = new Date('2026-12-15T10:00:00').getTime()

const FILES = {
  image: { kind: 'image', mimeType: 'image/png', ext: 'png' },
  video: { kind: 'video', mimeType: 'video/mp4', ext: 'mp4' }
} as const

function media(
  kind: keyof typeof FILES,
  id: string,
  overrides: Partial<Message> = {},
  batch = 'one'
): Message {
  const { mimeType, ext } = FILES[kind]
  return aMessage({
    id,
    text: '',
    sentAt: T,
    attachment: {
      kind,
      name: `${id}.${ext}`,
      mimeType,
      size: null,
      isEncrypted: false,
      dimensions: null,
      duration: kind === 'video' ? 5000 : null,
      batch
    },
    ...overrides
  })
}

const ids = (runs: Message[][]): string[][] =>
  runs.map(run => run.map(message => message.id))

describe('groupAlbums, images and videos sent together', () => {
  it('joins images and videos of one send into one album, in the order sent', () => {
    expect(
      ids(
        groupAlbums([
          media('image', 'a'),
          media('video', 'b'),
          media('image', 'c', { text: 'Our trip' })
        ])
      )
    ).toEqual([['a', 'b', 'c']])
  })

  it('joins videos alone into an album too', () => {
    expect(
      ids(groupAlbums([media('video', 'a'), media('video', 'b')]))
    ).toEqual([['a', 'b']])
  })

  it('keeps the rules of the images: the caption closes the album, only the first answers', () => {
    const quote = { messageId: '$q', senderName: 'Bob', text: 'Photos?' }
    expect(
      ids(
        groupAlbums([
          media('video', 'reply', { replyTo: quote }),
          media('image', 'b'),
          media('video', 'caption', { text: 'Our trip' }),
          media('image', 'after')
        ])
      )
    ).toEqual([['reply', 'b', 'caption'], ['after']])
    expect(
      ids(
        groupAlbums([
          media('image', 'a'),
          media('video', 'late reply', { replyTo: quote })
        ])
      )
    ).toEqual([['a'], ['late reply']])
  })

  it('keeps two sends apart, whatever their media', () => {
    expect(
      ids(
        groupAlbums([
          media('image', 'a', {}, 'one'),
          media('video', 'b', {}, 'one'),
          media('video', 'c', {}, 'two'),
          media('image', 'd', {}, 'two')
        ])
      )
    ).toEqual([
      ['a', 'b'],
      ['c', 'd']
    ])
  })

  it.each<[string, Partial<Message>]>([
    ['another author', { senderId: '@bob:twake.app' }],
    ['a pause of more than a minute', { sentAt: T + 61_000 }],
    ['a thread', { thread: aThread() }],
    ['a message still being sent', { sendStatus: 'sending' as const }]
  ])('does not join a video after %s', (_why, overrides) => {
    expect(
      ids(groupAlbums([media('image', 'a'), media('video', 'b', overrides)]))
    ).toEqual([['a'], ['b']])
  })

  it('never joins a video to a message that is not a medium', () => {
    expect(
      ids(
        groupAlbums([
          media('video', 'a'),
          aMessage({ id: 'text', text: 'hello', sentAt: T }),
          media('video', 'b')
        ])
      )
    ).toEqual([['a'], ['text'], ['b']])
  })

  it('keeps ten media at most in one album', () => {
    const many = Array.from({ length: 11 }, (_, index) =>
      media(index % 2 === 0 ? 'image' : 'video', `m${String(index)}`)
    )

    expect(groupAlbums(many).map(run => run.length)).toEqual([10, 1])
  })
})
