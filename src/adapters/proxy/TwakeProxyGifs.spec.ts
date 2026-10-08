import { type OpenIdToken } from '@/application/ports/Gifs'

import { parseGifPage, TwakeProxyGifs } from './TwakeProxyGifs'

const PROXY = 'https://proxy.example'

const token = (value: string): OpenIdToken => ({
  access_token: value,
  expires_in: 3600,
  matrix_server_name: 'hs.example'
})

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status })

describe('TwakeProxyGifs', () => {
  const realFetch = global.fetch
  afterEach(() => {
    global.fetch = realFetch
  })

  it('sends the OpenID token and the homeserver, and keeps the token', async () => {
    const fetchMock = jest.fn(() =>
      Promise.resolve(json({ results: [], next: null }))
    )
    global.fetch = fetchMock
    const requestToken = jest.fn(() => Promise.resolve(token('openid-1')))
    const gifs = new TwakeProxyGifs(`${PROXY}/`, requestToken)

    await gifs.search('cat', '2', 'fr')
    await gifs.trending(null, 'fr')

    expect(requestToken).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      `${PROXY}/v1/gif/search?limit=24&q=cat&cursor=2&locale=fr`,
      expect.objectContaining({
        headers: {
          authorization: 'Bearer openid-1',
          'x-matrix-server-name': 'hs.example'
        }
      })
    )
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      `${PROXY}/v1/gif/trending?limit=24&locale=fr`,
      expect.anything()
    )
  })

  it('asks a new token on a 401, and tries once more', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(json({ title: 'Unauthorized', status: 401 }, 401))
      .mockResolvedValueOnce(json({ results: [], next: null }))
    global.fetch = fetchMock
    const requestToken = jest
      .fn()
      .mockResolvedValueOnce(token('old'))
      .mockResolvedValueOnce(token('new'))
    const gifs = new TwakeProxyGifs(PROXY, requestToken)

    expect(await gifs.trending(null, 'en')).toEqual({ results: [], next: null })
    expect(fetchMock).toHaveBeenLastCalledWith(
      `${PROXY}/v1/gif/trending?limit=24&locale=en`,
      expect.objectContaining({
        headers: {
          authorization: 'Bearer new',
          'x-matrix-server-name': 'hs.example'
        }
      })
    )
  })

  it('answers null when the proxy is down, never more than one retry', async () => {
    const fetchMock = jest.fn(() =>
      Promise.resolve(json({ title: 'Unavailable', status: 503 }, 503))
    )
    global.fetch = fetchMock
    const gifs = new TwakeProxyGifs(PROXY, () => Promise.resolve(token('t')))

    expect(await gifs.trending(null, 'en')).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('reads the placeholder, null without GIFs', async () => {
    const modules = (gif: unknown): Response => json({ modules: { gif } })
    const attribution = { name: 'KLIPY', searchPlaceholder: 'Search KLIPY' }
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(modules({ attribution }))
      .mockResolvedValueOnce(json({ modules: {} }))
    global.fetch = fetchMock
    const gifs = new TwakeProxyGifs(PROXY, () => Promise.resolve(token('t')))

    expect(await gifs.searchPlaceholder()).toBe('Search KLIPY')
    expect(await gifs.searchPlaceholder()).toBeNull()
  })
})

describe('parseGifPage', () => {
  it('takes a small preview and a GIF for the message', () => {
    const media = (
      size: string,
      format: string,
      width = 0
    ): Record<string, unknown> => ({
      size,
      format,
      url: `/v1/media/1/sig/${size}.${format}`,
      width,
      height: width
    })
    const page = parseGifPage(
      {
        next: 'abc',
        results: [
          {
            id: 'a',
            title: 'Cat',
            media: [
              media('hd', 'gif', 498),
              media('md', 'mp4', 300),
              media('md', 'gif', 300),
              media('sm', 'webp', 220)
            ]
          },
          // A video alone cannot be an m.image
          { id: 'b', title: 'Clip', media: [media('md', 'mp4')] },
          // Media not proxied: the browser would reach Klipy
          {
            id: 'c',
            title: 'Direct',
            media: [
              { size: 'sm', format: 'webp', url: 'https://klipy.example/c' },
              { size: 'md', format: 'gif', url: 'https://klipy.example/c.gif' }
            ]
          },
          { id: 5 }
        ]
      },
      PROXY
    )
    expect(page).toEqual({
      next: 'abc',
      results: [
        {
          id: 'a',
          title: 'Cat',
          previewUrl: `${PROXY}/v1/media/1/sig/sm.webp`,
          url: `${PROXY}/v1/media/1/sig/md.gif`,
          width: 300,
          height: 300
        }
      ]
    })
  })

  it('takes the lightest animated preview wide enough for a tile', () => {
    const media = (
      size: string,
      format: string,
      width: number,
      bytes: number
    ): Record<string, unknown> => ({
      size,
      format,
      url: `/v1/media/1/sig/${size}.${format}`,
      width,
      height: width,
      bytes
    })
    const previewOf = (list: Record<string, unknown>[]): string | undefined =>
      parseGifPage({ results: [{ id: 'a', title: '', media: list }] }, PROXY)
        ?.results[0]?.previewUrl
    expect(
      previewOf([
        media('xs', 'webp', 120, 20_000),
        media('sm', 'webp', 320, 900_000),
        media('md', 'webp', 480, 400_000),
        media('md', 'gif', 480, 3_000_000),
        media('sm', 'jpg', 320, 10_000)
      ])
    ).toBe(`${PROXY}/v1/media/1/sig/md.webp`)
    // None wide enough: the former order
    expect(
      previewOf([
        media('xs', 'gif', 120, 20_000),
        media('sm', 'webp', 220, 90_000),
        media('md', 'gif', 220, 1_000)
      ])
    ).toBe(`${PROXY}/v1/media/1/sig/sm.webp`)
  })

  it('answers null for anything else, and no cursor on the last page', () => {
    expect(parseGifPage({}, PROXY)).toBeNull()
    expect(parseGifPage({ results: [], next: null }, PROXY)).toEqual({
      results: [],
      next: null
    })
  })
})
