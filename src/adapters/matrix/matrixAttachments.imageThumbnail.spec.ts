// An image says it has a thumbnail, as a video does, and an unencrypted one
// gives the media URL of that thumbnail: the file the sender uploaded
// (`info.thumbnail_url`), never a thumbnail asked from the server.
import { createClient, MatrixEvent, type MatrixClient } from 'matrix-js-sdk'

import { attachmentStreamUrl, readAttachment } from './matrixAttachments'

const image = (
  info: Record<string, unknown>,
  content: Record<string, unknown> = { url: 'mxc://hs/full' }
): MatrixEvent =>
  new MatrixEvent({
    type: 'm.room.message',
    event_id: '$i',
    content: {
      msgtype: 'm.image',
      body: 'photo.jpg',
      info: { mimetype: 'image/jpeg', w: 4000, h: 3000, ...info },
      ...content
    }
  })

describe('readAttachment, an image', () => {
  it('tells that an image has a thumbnail in an unencrypted room', () => {
    expect(
      readAttachment(image({ thumbnail_url: 'mxc://hs/thumb' }))?.hasThumbnail
    ).toBe(true)
  })

  it('tells that an image has a thumbnail in an encrypted room', () => {
    expect(
      readAttachment(
        image(
          { thumbnail_file: { url: 'mxc://hs/thumb' } },
          { file: { url: 'mxc://hs/full' } }
        )
      )?.hasThumbnail
    ).toBe(true)
  })

  it('tells none for an image sent without one', () => {
    expect(readAttachment(image({}))?.hasThumbnail).toBeUndefined()
  })
})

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
    const url = thumbnailUrl(image({ thumbnail_url: 'mxc://hs/thumb' }))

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
          { thumbnail_file: { url: 'mxc://hs/thumb' } },
          { file: { url: 'mxc://hs/full' } }
        )
      )
    ).toBeNull()
  })
})
