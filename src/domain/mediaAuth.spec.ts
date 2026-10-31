import '../../public/media-auth.js'

const {
  planMediaRequest,
  applyMediaTokenMessage,
  MEDIA_TOKEN,
  MEDIA_TOKEN_CLEAR
} = globalThis as typeof globalThis & {
  planMediaRequest: (url: string, method: string) => string | null
  applyMediaTokenMessage: (tokens: Map<string, string>, data: unknown) => void
  MEDIA_TOKEN: string
  MEDIA_TOKEN_CLEAR: string
}

const HS = 'https://matrix.test'

describe('planMediaRequest', () => {
  it('takes the GET of a download or a thumbnail', () => {
    expect(
      planMediaRequest(`${HS}/_matrix/client/v1/media/download/hs/abc`, 'GET')
    ).toBe(HS)
    expect(
      planMediaRequest(
        `${HS}/_matrix/client/v1/media/thumbnail/hs/abc?width=64`,
        'GET'
      )
    ).toBe(HS)
  })

  it('lets everything else through', () => {
    const download = `${HS}/_matrix/client/v1/media/download/hs/abc`
    expect(planMediaRequest(download, 'POST')).toBeNull()
    expect(planMediaRequest(download, 'HEAD')).toBeNull()
    expect(planMediaRequest(`${HS}/_matrix/client/v3/sync`, 'GET')).toBeNull()
    expect(
      planMediaRequest(`${HS}/_matrix/media/v3/download/x/y`, 'GET')
    ).toBeNull()
    // The path must start the pathname: a query or another site's page
    expect(
      planMediaRequest(`${HS}/x?/_matrix/client/v1/media/download/a`, 'GET')
    ).toBeNull()
    expect(planMediaRequest('not a url', 'GET')).toBeNull()
  })
})

describe('applyMediaTokenMessage', () => {
  it('keeps, replaces, forgets and clears tokens by origin', () => {
    const tokens = new Map<string, string>()
    applyMediaTokenMessage(tokens, {
      type: MEDIA_TOKEN,
      origin: HS,
      token: 'a'
    })
    applyMediaTokenMessage(tokens, {
      type: MEDIA_TOKEN,
      origin: HS,
      token: 'b'
    })
    expect(tokens.get(HS)).toBe('b')
    applyMediaTokenMessage(tokens, {
      type: MEDIA_TOKEN,
      origin: HS,
      token: null
    })
    expect(tokens.size).toBe(0)
    applyMediaTokenMessage(tokens, {
      type: MEDIA_TOKEN,
      origin: HS,
      token: 'a'
    })
    applyMediaTokenMessage(tokens, { type: MEDIA_TOKEN_CLEAR })
    expect(tokens.size).toBe(0)
  })

  it('ignores a malformed message or a origin with a path', () => {
    const tokens = new Map<string, string>()
    applyMediaTokenMessage(tokens, null)
    applyMediaTokenMessage(tokens, { type: 'other', origin: HS, token: 'a' })
    applyMediaTokenMessage(tokens, {
      type: MEDIA_TOKEN,
      origin: `${HS}/x`,
      token: 'a'
    })
    applyMediaTokenMessage(tokens, {
      type: MEDIA_TOKEN,
      origin: 'ftp://h',
      token: 'a'
    })
    expect(tokens.size).toBe(0)
  })
})

describe('thumbnail cache rules', () => {
  const { thumbnailCacheKey, isCacheableThumbnail } =
    globalThis as typeof globalThis & {
      thumbnailCacheKey: (url: string, method: string) => string | null
      isCacheableThumbnail: (status: number, length: number) => boolean
    }

  it('keys a thumbnail by its URL, and nothing else', () => {
    const url = `${HS}/_matrix/client/v1/media/thumbnail/hs/abc?width=96&height=96`
    expect(thumbnailCacheKey(url, 'GET')).toBe(url)
    expect(thumbnailCacheKey(`${url}#x`, 'GET')).toBe(url)
    expect(thumbnailCacheKey(url, 'POST')).toBeNull()
    // A full download is never cached
    expect(
      thumbnailCacheKey(`${HS}/_matrix/client/v1/media/download/hs/abc`, 'GET')
    ).toBeNull()
    expect(thumbnailCacheKey('nope', 'GET')).toBeNull()
  })

  it('keeps only small full answers', () => {
    expect(isCacheableThumbnail(200, 30_000)).toBe(true)
    expect(isCacheableThumbnail(200, 500_000)).toBe(false)
    expect(isCacheableThumbnail(206, 30_000)).toBe(false)
    expect(isCacheableThumbnail(404, 100)).toBe(false)
    expect(isCacheableThumbnail(200, 0)).toBe(false)
  })
})
