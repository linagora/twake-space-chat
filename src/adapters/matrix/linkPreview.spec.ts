import { readLinkPreview } from './linkPreview'

describe('readLinkPreview', () => {
  it('reads the Open Graph tags of the homeserver', () => {
    expect(
      readLinkPreview({
        'og:title': ' Twake ',
        'og:description': 'Open source workplace',
        'og:site_name': 'Linagora',
        'og:image': 'mxc://localhost/abc'
      })
    ).toEqual({
      title: 'Twake',
      description: 'Open source workplace',
      siteName: 'Linagora',
      imageMxc: 'mxc://localhost/abc'
    })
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
