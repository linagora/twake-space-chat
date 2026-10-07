/**
 * A GIF of the picker (D63): both URLs come from twake-common-proxy and
 * expire within one or two hours.
 */
export interface Gif {
  id: string
  title: string
  previewUrl: string
  url: string
  width: number
  height: number
}

export interface GifPage {
  results: readonly Gif[]
  /** The cursor of the next page, null on the last page. */
  next: string | null
}

/** The bytes of a GIF, as the proxy served them. */
export interface GifFile {
  data: Uint8Array
  mimeType: string
}
