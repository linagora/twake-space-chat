// An image says it has a thumbnail only when its event states one large
// enough for the timeline (`info.thumbnail_info`: the longer side at least
// 600 px); a smaller one, or one of unknown size, would show blurred: the
// file shows. A video keeps any thumbnail as its poster. An unencrypted image
// gives the media URL of that thumbnail: the file the sender uploaded
// (`info.thumbnail_url`), never a thumbnail asked from the server.
import { createClient, MatrixEvent, type MatrixClient } from 'matrix-js-sdk'

import { attachmentStreamUrl, readAttachment } from './matrixAttachments'

const message = (
  msgtype: string,
  info: Record<string, unknown>,
  content: Record<string, unknown>
): MatrixEvent =>
  new MatrixEvent({
    type: 'm.room.message',
    event_id: '$i',
    content: { msgtype, body: 'file', info, ...content }
  })

const image = (
  info: Record<string, unknown>,
  content: Record<string, unknown> = { url: 'mxc://hs/full' }
): MatrixEvent =>
  message(
    'm.image',
    { mimetype: 'image/jpeg', w: 4000, h: 3000, ...info },
    content
  )

/** The size the event states for its thumbnail (`info.thumbnail_info`). */
const sized = (w: number, h: number): Record<string, unknown> => ({
  thumbnail_info: { mimetype: 'image/jpeg', size: 40_000, w, h }
})
// What Chat sends for a large image (D429): 800×600 at most, ratio kept
const LARGE = sized(800, 600)

// In an unencrypted room the thumbnail is `thumbnail_url`, in an encrypted
// one `thumbnail_file`, beside the `file` of the image
const ROOMS = [
  [
    'an unencrypted',
    { thumbnail_url: 'mxc://hs/thumb' },
    { url: 'mxc://hs/full' }
  ],
  [
    'an encrypted',
    { thumbnail_file: { url: 'mxc://hs/thumb' } },
    { file: { url: 'mxc://hs/full' } }
  ]
] as const

describe.each(ROOMS)(
  'readAttachment, an image of %s room',
  (_room, thumbnail, file) => {
    const hasThumbnail = (size: Record<string, unknown>): boolean | undefined =>
      readAttachment(image({ ...thumbnail, ...size }, file))?.hasThumbnail

    // Sharp in the box of the timeline (about 320 CSS px, twice that on a 2x
    // screen): the longer side reaches 600 px
    it.each([
      ['800×600, what Chat sends', 800, 600],
      ['450×600, a portrait', 450, 600],
      ['600×338, the longer side just large enough', 600, 338]
    ])('tells that it has a thumbnail of %s', (_what, w, h) => {
      expect(hasThumbnail(sized(w, h))).toBe(true)
    })

    // Another client or a bridge: it would show blurred, the file shows instead
    it.each([
      ['320×240', 320, 240],
      ['96×96', 96, 96],
      ['599×449, the longer side just too small', 599, 449]
    ])('tells none for a thumbnail of %s, too small to show', (_what, w, h) => {
      expect(hasThumbnail(sized(w, h))).toBeUndefined()
    })

    it('tells none for a thumbnail whose event does not say its size', () => {
      expect(hasThumbnail({})).toBeUndefined()
    })

    it('tells none for a thumbnail whose size is not two numbers', () => {
      expect(
        hasThumbnail({ thumbnail_info: { mimetype: 'image/jpeg', w: '800' } })
      ).toBeUndefined()
    })

    it('tells none for an image sent without one, whatever size is stated', () => {
      expect(readAttachment(image(LARGE, file))?.hasThumbnail).toBeUndefined()
    })

    it('keeps the poster of a video, whatever the size of its thumbnail', () => {
      const video = (size: Record<string, unknown>): MatrixEvent =>
        message(
          'm.video',
          { mimetype: 'video/mp4', ...thumbnail, ...size },
          file
        )

      expect(readAttachment(video(sized(320, 240)))?.hasThumbnail).toBe(true)
      expect(readAttachment(video({}))?.hasThumbnail).toBe(true)
    })
  }
)

describe('attachmentStreamUrl, the thumbnail', () => {
  const client = createClient({ baseUrl: 'https://hs.test' })
  // As `downloadAttachment`: a third argument asks for the thumbnail
  const streamUrl: (
    client: MatrixClient,
    event: MatrixEvent,
    thumbnail?: boolean
  ) => string | null = attachmentStreamUrl
  const thumbnailUrl = (event: MatrixEvent): string | null =>
    streamUrl(client, event, true)

  it('gives the media URL of the thumbnail the sender uploaded', () => {
    const url = thumbnailUrl(
      image({ thumbnail_url: 'mxc://hs/thumb', ...LARGE })
    )

    expect(url).toContain(
      'https://hs.test/_matrix/client/v1/media/download/hs/thumb'
    )
    expect(url).not.toContain('/hs/full')
  })

  it('gives none for an image without a thumbnail, never the URL of its file', () => {
    expect(thumbnailUrl(image({}))).toBeNull()
  })

  it('gives none for an encrypted thumbnail, decrypted in the page', () => {
    expect(
      thumbnailUrl(
        image(
          { thumbnail_file: { url: 'mxc://hs/thumb' }, ...LARGE },
          { file: { url: 'mxc://hs/full' } }
        )
      )
    ).toBeNull()
  })
})
