import { buildForumPostContent, parseForumRoot } from './forum'

const FIELD = 'app.twake.chat.forum_post'

const image = {
  name: 'crash.png',
  mimeType: 'image/png',
  data: new Uint8Array([1, 2, 3])
}
const media = {
  url: 'mxc://hs.test/abc',
  info: { mimetype: 'image/png', size: 3, w: 320, h: 180 }
}

describe('buildForumPostContent with an image', () => {
  it('makes the root an m.image whose caption is « Title », a blank line, the text (Matrix 1.10 captions)', () => {
    expect(
      buildForumPostContent(
        { title: 'Crash', kind: 'bug', text: 'On start.', image },
        media
      )
    ).toEqual({
      msgtype: 'm.image',
      body: 'Crash\n\nOn start.',
      filename: 'crash.png',
      url: 'mxc://hs.test/abc',
      info: media.info,
      [FIELD]: { title: 'Crash', kind: 'bug' }
    })
  })

  it('takes the title alone as the caption of a post with no text', () => {
    expect(
      buildForumPostContent(
        { title: 'Crash', kind: 'idea', text: '', image },
        media
      )
    ).toMatchObject({
      msgtype: 'm.image',
      body: 'Crash',
      filename: 'crash.png'
    })
  })

  it('stays an m.text without image, as before', () => {
    expect(
      buildForumPostContent({ title: 'Crash', kind: 'bug', text: 'x' })
    ).toEqual({
      msgtype: 'm.text',
      body: 'Crash\n\nx',
      [FIELD]: { title: 'Crash', kind: 'bug' }
    })
  })
})

describe('parseForumRoot on a post with an image', () => {
  it('gives the title, the kind and the body without the title', () => {
    expect(
      parseForumRoot({
        msgtype: 'm.image',
        body: 'Crash\n\nOn start.',
        filename: 'crash.png',
        url: 'mxc://hs.test/abc',
        info: media.info,
        [FIELD]: { title: 'Crash', kind: 'bug' }
      })
    ).toEqual({ title: 'Crash', kind: 'bug', body: 'On start.' })
  })

  it('gives an empty body to an image post that is only a title', () => {
    expect(
      parseForumRoot({
        msgtype: 'm.image',
        body: 'Crash',
        filename: 'crash.png',
        url: 'mxc://hs.test/abc',
        [FIELD]: { title: 'Crash', kind: 'idea' }
      })
    ).toEqual({ title: 'Crash', kind: 'idea', body: '' })
  })
})

describe('buildForumPostContent with media but no file name', () => {
  it('keeps the upload result as it is, with no filename, instead of failing', () => {
    expect(
      buildForumPostContent(
        { title: 'Crash', kind: 'bug', text: '' },
        { file: { url: 'mxc://hs.test/enc' }, info: { size: 3 } }
      )
    ).toEqual({
      msgtype: 'm.image',
      body: 'Crash',
      file: { url: 'mxc://hs.test/enc' },
      info: { size: 3 },
      [FIELD]: { title: 'Crash', kind: 'bug' }
    })
  })

  it('carries the encrypted file of the upload beside the filename', () => {
    expect(
      buildForumPostContent(
        { title: 'Crash', kind: 'bug', text: '', image },
        { file: { url: 'mxc://hs.test/enc' }, info: { size: 3 } }
      )
    ).toMatchObject({
      filename: 'crash.png',
      file: { url: 'mxc://hs.test/enc' }
    })
  })
})
