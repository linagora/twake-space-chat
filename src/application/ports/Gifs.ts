import { type GifFile, type GifPage } from '@/domain/gif'

/**
 * GIFs, served by the ToM server which proxies Klipy (DECISION.md D63): the
 * browser never calls Klipy. Absent when the homeserver has no ToM.
 */
export interface Gifs {
  /** False when ToM has no GIFs (no key, switched off, old ToM, outage). */
  isEnabled(): Promise<boolean>
  /** Null when ToM does not answer. */
  trending(page: number, locale: string): Promise<GifPage | null>
  search(query: string, page: number, locale: string): Promise<GifPage | null>
  /**
   * The bytes behind a `url` of a page. `expired`: the signature of ToM is
   * past (403), search again.
   */
  fetchFile(
    url: string
  ): Promise<
    | { ok: true; file: GifFile }
    | { ok: false; error: 'expired' | 'download_failed' }
  >
}
