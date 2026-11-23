import { type Mention } from './mention'

export type AttachmentKind = 'image' | 'video' | 'audio' | 'file'

export interface Attachment {
  kind: AttachmentKind
  name: string
  mimeType: string
  /** Bytes; null when the sender did not say. */
  size: number | null
  /** The file is encrypted on the server, as in an encrypted room. */
  isEncrypted: boolean
  /** Of an image or a video, in pixels, when the sender said. */
  dimensions: { width: number; height: number } | null
  /** Of a video or an audio, in milliseconds, when the sender said. */
  duration: number | null
  /** The sender gave a still of a video or a thumbnail of an image (`info.thumbnail_url` or `_file`). */
  hasThumbnail?: boolean
  /** A voice message (MSC3245); absent for any other file. */
  voice?: VoiceInfo
  /** Names the files sent together by this app (#567); absent from other clients. */
  batch?: string
}

/** What a voice message carries besides its sound (D54). */
export interface VoiceInfo {
  /** Integers from 0 to `MAX_WAVEFORM_VALUE`; empty when the sender gave none. */
  waveform: readonly number[]
}

/** A voice message stops by itself after 30 minutes (D54). */
export const MAX_VOICE_MS = 30 * 60 * 1000
export const WAVEFORM_POINTS = 100
export const MAX_WAVEFORM_VALUE = 1024

/**
 * The loudest sample of each of `points` equal slices, scaled so that the
 * loudest slice reaches `MAX_WAVEFORM_VALUE` (MSC1767 audio). Also fits the
 * waveform of another client to fewer bars.
 */
export function computeWaveform(
  samples: Float32Array,
  points = WAVEFORM_POINTS
): number[] {
  if (samples.length === 0) return []
  const size = Math.ceil(samples.length / points)
  const peaks: number[] = []
  for (let start = 0; start < samples.length; start += size) {
    let peak = 0
    for (const sample of samples.subarray(start, start + size)) {
      peak = Math.max(peak, Math.abs(sample))
    }
    peaks.push(peak)
  }
  const loudest = Math.max(...peaks)
  return peaks.map(peak =>
    loudest > 0 ? Math.round((peak / loudest) * MAX_WAVEFORM_VALUE) : 0
  )
}

/** Larger images and videos show as a file to download, not inline. */
export const MAX_PREVIEW_BYTES = 20 * 1024 * 1024
/** Videos are longer: a screen recording is tens of megabytes. */
export const MAX_VIDEO_PREVIEW_BYTES = 100 * 1024 * 1024

/** An audio file (not a voice message) the timeline plays. */
export function isPlayableAudio(attachment: Attachment): boolean {
  return (
    attachment.kind === 'audio' &&
    attachment.voice === undefined &&
    (attachment.size === null || attachment.size <= MAX_PREVIEW_BYTES)
  )
}

/**
 * A PDF the browser shows itself: opened in the viewer, not
 * downloaded. `canShowPdf` is `navigator.pdfViewerEnabled`, false on phones.
 */
export function isViewablePdf(
  attachment: Attachment,
  canShowPdf: boolean
): boolean {
  return (
    canShowPdf &&
    attachment.kind === 'file' &&
    (baseType(attachment.mimeType) === 'application/pdf' ||
      attachment.name.toLowerCase().endsWith('.pdf'))
  )
}

/** An image or a video shown in the timeline, not as a file to download. */
export function isPreviewable(attachment: Attachment): boolean {
  return (
    (attachment.kind === 'image' || attachment.kind === 'video') &&
    (attachment.size === null ||
      attachment.size <=
        (attachment.kind === 'video'
          ? MAX_VIDEO_PREVIEW_BYTES
          : MAX_PREVIEW_BYTES))
  )
}

/** What the user picks to send. */
export interface AttachmentUpload {
  name: string
  mimeType: string
  data: Uint8Array
  /** Of an image or a video, so that every client reserves its place before loading it. */
  dimensions?: { width: number; height: number } | null
  /** Of a video or a voice message, in milliseconds. */
  duration?: number | null
  /** A small JPEG of an image or a video, so that other clients need not load the whole file. */
  thumbnail?: { data: Uint8Array; width: number; height: number } | null
  /** What the user wrote under the file; empty or absent: none. */
  caption?: string
  /** The people picked while writing the caption; only those it still names are notified. */
  captionMentions?: readonly Mention[]
  /** Sends the file as a voice message (D54). */
  voice?: VoiceInfo
  /** Names the files sent together, so that they show as one album (#567). */
  batch?: string
}

/** How far an upload is; `total` is the size of the file. */
export interface UploadProgress {
  loaded: number
  total: number
}

/** A GIF, from the picker or sent as a file: hidden where GIFs are off. */
export function isGif(attachment: { mimeType: string }): boolean {
  return attachment.mimeType === 'image/gif'
}

export function computeAttachmentKind(mimeType: string): AttachmentKind {
  if (mimeType.startsWith('image/')) return 'image'
  if (mimeType.startsWith('video/')) return 'video'
  if (mimeType.startsWith('audio/')) return 'audio'
  return 'file'
}

const VIDEO_TYPES_BY_EXTENSION: Record<string, string> = {
  mov: 'video/quicktime',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  ogv: 'video/ogg',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo'
}

/** Images a browser shows without running anything: never an SVG. */
const IMAGE_TYPES_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp'
}

const UNKNOWN_TYPE = 'application/octet-stream'

/**
 * Where the extension of a file decides its type, null where its sender said.
 * The Flutter client types `file/video` or `file/image` a media outside its
 * own list; the others leave it empty or send octet-stream.
 */
function typesByExtension(mimeType: string): Record<string, string> | null {
  if (mimeType === 'file/image') return IMAGE_TYPES_BY_EXTENSION
  return mimeType === '' ||
    mimeType === UNKNOWN_TYPE ||
    mimeType === 'file/video'
    ? VIDEO_TYPES_BY_EXTENSION
    : null
}

/**
 * The type of a file whose sender gave none (a browser leaves it empty for
 * a .mov on some systems): a media by its extension, so that it goes as one.
 */
export function inferMimeType(name: string, mimeType: string): string {
  const types = typesByExtension(mimeType)
  if (!types) return mimeType
  const extension = name.split('.').pop()?.toLowerCase() ?? ''
  return types[extension] ?? UNKNOWN_TYPE
}

function baseType(mimeType: string): string {
  return (mimeType.split(';')[0] ?? '').trim().toLowerCase()
}

/**
 * The extension of the files of an image type (`jpg` for `image/jpeg`), null
 * for any other type: read from the table that types a file by its extension.
 * Used by: downloadName.
 */
export function imageExtension(mimeType: string): string | null {
  const base = baseType(mimeType)
  const entry = Object.entries(IMAGE_TYPES_BY_EXTENSION).find(
    ([, type]) => type === base
  )
  return entry ? entry[0] : null
}

/** A script can hide in an SVG: its preview is a PNG drawn from it (D-svg). */
export function isSvg(mimeType: string): boolean {
  return baseType(mimeType) === 'image/svg+xml'
}

/** Types a browser plays or shows without running anything (as Element's list). */
const BLOB_SAFE_TYPES = new Set([
  'image/jpeg',
  'image/gif',
  'image/png',
  'image/apng',
  'image/webp',
  'image/avif',
  'image/bmp',
  'video/mp4',
  'video/webm',
  'video/ogg',
  'video/quicktime',
  'audio/mp4',
  'audio/webm',
  'audio/aac',
  'audio/mpeg',
  'audio/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/flac',
  'audio/x-flac'
])

/**
 * The type a blob of a file from the server or a sender takes: a blob URL is
 * of our origin, so a type the sender picks (SVG, HTML) would run its scripts
 * there. Anything outside the list is an opaque download.
 */
export function blobSafeMimeType(mimeType: string): string {
  const base = baseType(mimeType)
  return BLOB_SAFE_TYPES.has(base) ? base : 'application/octet-stream'
}

const SVG_MIN_SIDE = 512
const SVG_MAX_SIDE = 4096

/**
 * The canvas an SVG is drawn on: its long side at least 512 px and at most
 * 4096, whatever size the file declares (a huge one must not crash the tab).
 */
export function svgCanvasSize(
  width: number,
  height: number
): { width: number; height: number } {
  const w = width > 0 ? width : SVG_MIN_SIDE
  const h = height > 0 ? height : SVG_MIN_SIDE
  const long = Math.max(w, h)
  const scale = Math.min(SVG_MAX_SIDE, Math.max(SVG_MIN_SIDE, long)) / long
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale))
  }
}

const THUMBNAIL_MAX = { width: 800, height: 600 }
const SMALL_IMAGE_BYTES = 100 * 1024

/**
 * The size of the JPEG thumbnail of an image or a video (at most 800x600, the
 * ratio kept), or null when the file needs none: a GIF, or a small image.
 */
export function thumbnailSize(
  media: { mimeType: string; size: number },
  dimensions: { width: number; height: number }
): { width: number; height: number } | null {
  const { width, height } = dimensions
  if (width <= 0 || height <= 0 || isGif(media)) return null
  const scale = Math.min(
    1,
    THUMBNAIL_MAX.width / width,
    THUMBNAIL_MAX.height / height
  )
  if (
    media.mimeType.startsWith('image/') &&
    scale === 1 &&
    media.size < SMALL_IMAGE_BYTES
  ) {
    return null
  }
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale))
  }
}
