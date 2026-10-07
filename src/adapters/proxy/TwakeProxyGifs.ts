import { type Gifs } from '@/application/ports/Gifs'
import { type Gif, type GifPage } from '@/domain/gif'

const REQUEST_TIMEOUT_MS = 15_000
const PAGE_SIZE = 24
// A new token a minute before the homeserver says this one expires
const TOKEN_MARGIN_MS = 60_000
// The proxy does not expose Retry-After to the browser (CORS): a short wait
const RETRY_AFTER_MS = 2_000
const MAX_RETRY_AFTER_MS = 10_000

/** The answer of `POST /_matrix/client/v3/user/{userId}/openid/request_token`. */
export interface OpenIdToken {
  access_token: string
  expires_in: number
  matrix_server_name: string
}

/**
 * GIFs through twake-common-proxy, which calls Klipy for us (DECISION.md
 * D63): the browser never reaches Klipy. The proxy takes a Matrix OpenID
 * token, never the access token, and the name of the homeserver, since it
 * serves several. The media URLs of a page need no header and expire within
 * one or two hours.
 */
export class TwakeProxyGifs implements Gifs {
  readonly #baseUrl: string
  readonly #requestOpenIdToken: () => Promise<OpenIdToken>
  #token: { promise: Promise<OpenIdToken>; expiresAt: number } | null = null

  constructor(baseUrl: string, requestOpenIdToken: () => Promise<OpenIdToken>) {
    this.#baseUrl = baseUrl.replace(/\/+$/, '')
    this.#requestOpenIdToken = requestOpenIdToken
  }

  async searchPlaceholder(): Promise<string | null> {
    const body = await this.#get('/v1/modules')
    const gif =
      isRecord(body) && isRecord(body.modules) ? body.modules.gif : null
    if (!isRecord(gif) || !isRecord(gif.attribution)) return null
    const { searchPlaceholder, name } = gif.attribution
    if (typeof searchPlaceholder === 'string') return searchPlaceholder
    return typeof name === 'string' ? `Search ${name}` : null
  }

  async trending(
    cursor: string | null,
    locale: string
  ): Promise<GifPage | null> {
    return parseGifPage(
      await this.#get(`/v1/gif/trending?${pageQuery({ cursor, locale })}`),
      this.#baseUrl
    )
  }

  async search(
    query: string,
    cursor: string | null,
    locale: string
  ): Promise<GifPage | null> {
    return parseGifPage(
      await this.#get(
        `/v1/gif/search?${pageQuery({ q: query, cursor, locale })}`
      ),
      this.#baseUrl
    )
  }

  async fetchFile(url: string): ReturnType<Gifs['fetchFile']> {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
      if (response.status === 403) return { ok: false, error: 'expired' }
      if (!response.ok) return { ok: false, error: 'download_failed' }
      const type = response.headers.get('content-type') ?? ''
      return {
        ok: true,
        file: {
          data: new Uint8Array(await response.arrayBuffer()),
          mimeType: type.startsWith('image/') ? type : 'image/gif'
        }
      }
    } catch {
      return { ok: false, error: 'download_failed' }
    }
  }

  /** The token, asked once and kept until it is about to expire. */
  #openIdToken(): Promise<OpenIdToken> {
    if (this.#token && Date.now() < this.#token.expiresAt)
      return this.#token.promise
    const entry = {
      promise: this.#requestOpenIdToken(),
      expiresAt: Number.POSITIVE_INFINITY
    }
    this.#token = entry
    entry.promise = entry.promise
      .then(token => {
        entry.expiresAt = Date.now() + token.expires_in * 1000 - TOKEN_MARGIN_MS
        return token
      })
      .catch((error: unknown) => {
        if (this.#token === entry) this.#token = null
        throw error
      })
    return entry.promise
  }

  /**
   * The JSON body, null on any failure (the picker says to try later; the
   * session is never touched). Tried a second time on a 401, with a new
   * token, and on a 429, after a wait.
   */
  async #get(path: string): Promise<unknown> {
    for (const isRetry of [false, true]) {
      try {
        const token = await this.#openIdToken()
        const response = await fetch(`${this.#baseUrl}${path}`, {
          headers: {
            authorization: `Bearer ${token.access_token}`,
            'x-matrix-server-name': token.matrix_server_name
          },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
        })
        if (!isRetry && response.status === 401) {
          this.#token = null
          continue
        }
        if (!isRetry && response.status === 429) {
          await wait(retryAfterMs(response.headers.get('retry-after')))
          continue
        }
        return response.ok ? ((await response.json()) as unknown) : null
      } catch {
        return null
      }
    }
    return null
  }
}

const wait = (ms: number): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, ms))

function retryAfterMs(header: string | null): number {
  const seconds = Number(header)
  return header && Number.isFinite(seconds) && seconds >= 0
    ? Math.min(seconds * 1000, MAX_RETRY_AFTER_MS)
    : RETRY_AFTER_MS
}

function pageQuery(params: Record<string, string | null>): URLSearchParams {
  const query = new URLSearchParams({ limit: String(PAGE_SIZE) })
  for (const [name, value] of Object.entries(params))
    if (value !== null) query.set(name, value)
  return query
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

interface Media {
  size: string
  format: string
  url: string
  width?: unknown
  height?: unknown
  bytes?: unknown
}

// A tile of the picker is 140 px wide at least: twice that for sharp screens
const PREVIEW_MIN_WIDTH = 280

const isMedia = (value: unknown): value is Media =>
  isRecord(value) &&
  typeof value.size === 'string' &&
  typeof value.format === 'string' &&
  typeof value.url === 'string'

/** The first media of the sizes, then the formats, in order of preference. */
function pick(
  media: readonly Media[],
  sizes: readonly string[],
  formats: readonly string[]
): Media | undefined {
  for (const size of sizes)
    for (const format of formats) {
      const found = media.find(m => m.size === size && m.format === format)
      if (found) return found
    }
  return undefined
}

/**
 * The lightest animated image wide enough for a tile, by the bytes the proxy
 * gives: Klipy sizes vary a lot from one GIF to another, and a small webp can
 * weigh more than a medium one. A still image only when nothing moves.
 */
function pickPreview(all: readonly Media[]): Media | undefined {
  // Ties go to the former order: sm, xs, md, hd, webp before gif
  const media = ['sm', 'xs', 'md', 'hd'].flatMap(size =>
    ['webp', 'gif', 'jpg'].flatMap(format =>
      all.filter(m => m.size === size && m.format === format)
    )
  )
  const animated = media.filter(m => m.format === 'webp' || m.format === 'gif')
  const candidates =
    animated.length > 0 ? animated : media.filter(m => m.format === 'jpg')
  const width = (m: Media): number =>
    typeof m.width === 'number' ? m.width : 0
  const bytes = (m: Media): number =>
    typeof m.bytes === 'number' ? m.bytes : Number.POSITIVE_INFINITY
  const wide = candidates.filter(m => width(m) >= PREVIEW_MIN_WIDTH)
  // Without one wide enough, or without sizes, the first of that order
  if (wide.length === 0 || !wide.every(m => typeof m.bytes === 'number'))
    return candidates[0]
  return wide.reduce((best, m) => (bytes(m) < bytes(best) ? m : best))
}

/**
 * A page of the proxy: a small still or animated image for the grid, a GIF
 * of medium size for the message. Video formats are left out: the message is
 * an `m.image`.
 */
export function parseGifPage(body: unknown, baseUrl: string): GifPage | null {
  if (!isRecord(body) || !Array.isArray(body.results)) return null
  const { origin } = new URL(baseUrl)
  const results: Gif[] = []
  for (const item of body.results as unknown[]) {
    if (
      !isRecord(item) ||
      typeof item.id !== 'string' ||
      !Array.isArray(item.media)
    )
      continue
    // Only media of the proxy: anything else would reach Klipy from the browser
    const media = item.media
      .filter(isMedia)
      .map(m => ({ ...m, url: new URL(m.url, baseUrl).href }))
      .filter(m => new URL(m.url).origin === origin)
    const preview = pickPreview(media)
    const file = pick(media, ['md', 'sm', 'hd', 'xs'], ['gif', 'webp'])
    if (!preview || !file) continue
    results.push({
      id: item.id,
      title: typeof item.title === 'string' ? item.title : '',
      previewUrl: preview.url,
      url: file.url,
      width: typeof file.width === 'number' ? file.width : 0,
      height: typeof file.height === 'number' ? file.height : 0
    })
  }
  return { results, next: typeof body.next === 'string' ? body.next : null }
}
