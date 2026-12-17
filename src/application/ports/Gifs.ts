import { type GifFile, type GifPage } from '@/domain/gif'

export interface Gifs {
  searchPlaceholder(): Promise<string | null>
  trending(cursor: string | null, locale: string): Promise<GifPage | null>
  search(
    query: string,
    cursor: string | null,
    locale: string
  ): Promise<GifPage | null>
  fetchFile(
    url: string
  ): Promise<
    | { ok: true; file: GifFile }
    | { ok: false; error: 'expired' | 'download_failed' }
  >
}
