/** A GIF of the picker (D63): both URLs are signed by ToM, good for an hour. */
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
  /** The next page number, null on the last page. */
  nextPage: number | null
}

/** The bytes of a GIF, as ToM served them. */
export interface GifFile {
  data: Uint8Array
  mimeType: string
}
