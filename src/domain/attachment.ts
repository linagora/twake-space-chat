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
  /** A voice message (MSC3245); absent for any other file. */
  voice?: VoiceInfo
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

/** An image or a video shown in the timeline, not as a file to download. */
export function isPreviewable(attachment: Attachment): boolean {
  return (
    (attachment.kind === 'image' || attachment.kind === 'video') &&
    (attachment.size === null || attachment.size <= MAX_PREVIEW_BYTES)
  )
}

/** « 1:05 » for 65 000 ms; hours only past one. */
export function formatDuration(milliseconds: number): string {
  const total = Math.max(0, Math.round(milliseconds / 1000))
  const seconds = String(total % 60).padStart(2, '0')
  const minutes = Math.floor(total / 60) % 60
  const hours = Math.floor(total / 3600)
  return hours > 0
    ? `${String(hours)}:${String(minutes).padStart(2, '0')}:${seconds}`
    : `${String(minutes)}:${seconds}`
}

/**
 * The size an image takes in the timeline: its own, shrunk to fit the box,
 * never enlarged. A square box when the sender gave no dimensions. A very
 * thin image keeps a quarter of the box on its short side, cropped to fill
 * it, rather than a sliver of a few pixels.
 */
export function fitPreview(
  dimensions: Attachment['dimensions'],
  maxSide: number
): { width: number; height: number } {
  if (!dimensions || dimensions.width <= 0 || dimensions.height <= 0) {
    return { width: maxSide, height: maxSide }
  }
  const scale = Math.min(
    1,
    maxSide / dimensions.width,
    maxSide / dimensions.height
  )
  const minSide = Math.round(maxSide / 4)
  const fit = (side: number): number =>
    Math.max(Math.round(side * scale), Math.min(side, minSide))
  return { width: fit(dimensions.width), height: fit(dimensions.height) }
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
  /** What the user wrote under the file; empty or absent: none. */
  caption?: string
  /** Sends the file as a voice message (D54). */
  voice?: VoiceInfo
}

/** How far an upload is; `total` is the size of the file. */
export interface UploadProgress {
  loaded: number
  total: number
}

export function computeAttachmentKind(mimeType: string): AttachmentKind {
  if (mimeType.startsWith('image/')) return 'image'
  if (mimeType.startsWith('video/')) return 'video'
  if (mimeType.startsWith('audio/')) return 'audio'
  return 'file'
}
