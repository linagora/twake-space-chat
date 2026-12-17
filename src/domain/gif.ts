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
  next: string | null
}

export interface GifFile {
  data: Uint8Array
  mimeType: string
}
