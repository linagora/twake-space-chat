import { avatarThumbnailSize, thumbnailMediaUrl } from './mediaUrl'

describe('avatarThumbnailSize', () => {
  it('has two buckets, so one person is fetched once for every list size', () => {
    const sizes = [24, 28, 32, 48].map(avatarThumbnailSize)
    expect(new Set(sizes)).toEqual(new Set([96]))
    expect([72, 80, 192].map(avatarThumbnailSize)).toEqual([320, 320, 320])
  })
})

describe('thumbnailMediaUrl', () => {
  it('builds the authenticated thumbnail URL', () => {
    expect(
      thumbnailMediaUrl('https://hs.test/', 'mxc://hs.test/abc', 96, 'crop')
    ).toBe(
      'https://hs.test/_matrix/client/v1/media/thumbnail/hs.test/abc?width=96&height=96&method=crop&allow_redirect=true'
    )
  })

  it('refuses what is not an mxc URL', () => {
    expect(
      thumbnailMediaUrl('https://hs.test', 'https://x/y', 96, 'crop')
    ).toBeNull()
    expect(
      thumbnailMediaUrl('https://hs.test', 'mxc://hs/a/../b', 96, 'crop')
    ).toBeNull()
  })
})
