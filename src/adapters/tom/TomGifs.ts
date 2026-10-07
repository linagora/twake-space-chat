import { type Gifs } from '@/application/ports/Gifs'
import { type Gif, type GifPage } from '@/domain/gif'

const REQUEST_TIMEOUT_MS = 15_000
const BASE_PATH = '/_twake/v1/gifs'

/**
 * GIFs through ToM, which proxies Klipy (DECISION.md D63): the Matrix token
 * for the status, the search and the trending; the URLs of a page are signed
 * by ToM and need no header. A URL may be relative to ToM.
 */
export class TomGifs implements Gifs {
  readonly #baseUrl: string
  readonly #getAuthorizationHeader: () => string | null

  constructor(baseUrl: string, getAuthorizationHeader: () => string | null) {
    this.#baseUrl = baseUrl
    this.#getAuthorizationHeader = getAuthorizationHeader
  }

  async isEnabled(): Promise<boolean> {
    const body = await this.#get('/status')
    return (
      typeof body === 'object' &&
      body !== null &&
      (body as { enabled?: unknown }).enabled === true
    )
  }

  async trending(page: number, locale: string): Promise<GifPage | null> {
    return parseGifPage(
      await this.#get(
        `/trending?${new URLSearchParams({ page: String(page), locale })}`
      ),
      this.#baseUrl
    )
  }

  async search(
    query: string,
    page: number,
    locale: string
  ): Promise<GifPage | null> {
    return parseGifPage(
      await this.#get(
        `/search?${new URLSearchParams({ q: query, page: String(page), locale })}`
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

  /** The JSON body, null on any failure (404: GIFs are off). */
  async #get(path: string): Promise<unknown> {
    try {
      const response = await fetch(`${this.#baseUrl}${BASE_PATH}${path}`, {
        headers: { authorization: this.#getAuthorizationHeader() ?? '' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
      return response.ok ? ((await response.json()) as unknown) : null
    } catch {
      return null
    }
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

export function parseGifPage(body: unknown, baseUrl: string): GifPage | null {
  if (!isRecord(body) || !Array.isArray(body.results)) return null
  const results: Gif[] = []
  for (const item of body.results as unknown[]) {
    if (!isRecord(item)) continue
    const { id, title, preview_url, url, width, height } = item
    if (
      typeof id !== 'string' ||
      typeof preview_url !== 'string' ||
      typeof url !== 'string'
    )
      continue
    results.push({
      id,
      title: typeof title === 'string' ? title : '',
      previewUrl: new URL(preview_url, baseUrl).href,
      url: new URL(url, baseUrl).href,
      width: typeof width === 'number' ? width : 0,
      height: typeof height === 'number' ? height : 0
    })
  }
  return {
    results,
    nextPage: typeof body.next_page === 'number' ? body.next_page : null
  }
}
