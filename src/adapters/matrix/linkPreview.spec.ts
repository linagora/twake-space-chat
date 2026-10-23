import { readLinkPreview } from './linkPreview'

describe('readLinkPreview', () => {
  it('reads the Open Graph tags of the homeserver', () => {
    expect(
      readLinkPreview({
        'og:title': ' Twake ',
        'og:description': 'Open source workplace',
        'og:site_name': 'Linagora',
        'og:image': 'mxc://localhost/abc',
        'og:image:width': 1200,
        'og:image:height': '600'
      })
    ).toEqual({
      title: 'Twake',
      description: 'Open source workplace',
      siteName: 'Linagora',
      imageMxc: 'mxc://localhost/abc',
      imageWidth: 1200,
      imageHeight: 600
    })
  })

  it('leaves out a size the page does not give or gives wrong', () => {
    expect(
      readLinkPreview({
        'og:title': 'A',
        'og:image': 'mxc://localhost/abc',
        'og:image:width': 'wide',
        'og:image:height': 0
      })
    ).toMatchObject({ imageWidth: null, imageHeight: null })
  })

  it('keeps only a picture of the homeserver', () => {
    expect(
      readLinkPreview({ 'og:title': 'A', 'og:image': 'https://site/a.png' })
        ?.imageMxc
    ).toBeNull()
  })

  it('gives nothing for an empty preview', () => {
    expect(readLinkPreview({ 'og:site_name': 'Site', 'og:title': ' ' })).toBe(
      null
    )
  })
})
