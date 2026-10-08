import { type GifFile, type GifPage } from '@/domain/gif'

/** The answer of `POST /_matrix/client/v3/user/{userId}/openid/request_token`. */
export interface OpenIdToken {
  access_token: string
  expires_in: number
  matrix_server_name: string
}

/**
 * GIFs, served by twake-common-proxy which calls Klipy (DECISION.md D63): the
 * browser never calls Klipy. Absent when the app has no proxy.
 */
export interface Gifs {
  /**
   * What the search field must say (Klipy requires it); null when the proxy
   * has no GIFs or does not answer.
   */
  searchPlaceholder(): Promise<string | null>
  /** Null when the proxy does not answer. `cursor`: null for the first page. */
  trending(cursor: string | null, locale: string): Promise<GifPage | null>
  search(
    query: string,
    cursor: string | null,
    locale: string
  ): Promise<GifPage | null>
  /**
   * The bytes behind a `url` of a page. `expired`: the link is past (403),
   * search again.
   */
  fetchFile(
    url: string
  ): Promise<
    | { ok: true; file: GifFile }
    | { ok: false; error: 'expired' | 'download_failed' }
  >
}
