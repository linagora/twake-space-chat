import { type Mention } from './mention'

export type AttachmentKind = 'image' | 'video' | 'audio' | 'file'

export interface Attachment {
  kind: AttachmentKind
  name: string
  mimeType: string
  size: number | null
  isEncrypted: boolean
  dimensions: { width: number; height: number } | null
  duration: number | null
  hasThumbnail?: boolean
  voice?: VoiceInfo
  batch?: string
}

export interface VoiceInfo {
  waveform: readonly number[]
}

export const MAX_VOICE_MS = 30 * 60 * 1000
export const WAVEFORM_POINTS = 100
export const MAX_WAVEFORM_VALUE = 1024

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

export const MAX_PREVIEW_BYTES = 20 * 1024 * 1024
export const MAX_VIDEO_PREVIEW_BYTES = 100 * 1024 * 1024

export function isPlayableAudio(attachment: Attachment): boolean {
  return (
    attachment.kind === 'audio' &&
    attachment.voice === undefined &&
    (attachment.size === null || attachment.size <= MAX_PREVIEW_BYTES)
  )
}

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

export interface AttachmentUpload {
  name: string
  mimeType: string
  data: Uint8Array
  dimensions?: { width: number; height: number } | null
  duration?: number | null
  thumbnail?: { data: Uint8Array; width: number; height: number } | null
  caption?: string
  captionMentions?: readonly Mention[]
  voice?: VoiceInfo
  batch?: string
}

export interface UploadProgress {
  loaded: number
  total: number
}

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

function typesByExtension(mimeType: string): Record<string, string> | null {
  if (mimeType === 'file/image') return IMAGE_TYPES_BY_EXTENSION
  return mimeType === '' ||
    mimeType === UNKNOWN_TYPE ||
    mimeType === 'file/video'
    ? VIDEO_TYPES_BY_EXTENSION
    : null
}

export function inferMimeType(name: string, mimeType: string): string {
  const types = typesByExtension(mimeType)
  if (!types) return mimeType
  const extension = name.split('.').pop()?.toLowerCase() ?? ''
  return types[extension] ?? UNKNOWN_TYPE
}

function baseType(mimeType: string): string {
  return (mimeType.split(';')[0] ?? '').trim().toLowerCase()
}

export function imageExtension(mimeType: string): string | null {
  const base = baseType(mimeType)
  const entry = Object.entries(IMAGE_TYPES_BY_EXTENSION).find(
    ([, type]) => type === base
  )
  return entry ? entry[0] : null
}

export function isSvg(mimeType: string): boolean {
  return baseType(mimeType) === 'image/svg+xml'
}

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

export function blobSafeMimeType(mimeType: string): string {
  const base = baseType(mimeType)
  return BLOB_SAFE_TYPES.has(base) ? base : 'application/octet-stream'
}

const SVG_MIN_SIDE = 512
const SVG_MAX_SIDE = 4096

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
