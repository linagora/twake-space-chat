import {
  inferMimeType,
  thumbnailSize,
  type AttachmentUpload
} from '@/domain/attachment'

export type MediaInfo = Pick<
  AttachmentUpload,
  'dimensions' | 'duration' | 'thumbnail'
> & {
  mimeType?: string
}

const PROBE_TIMEOUT_MS = 10_000

export async function makeThumbnail(
  source: ImageBitmap | HTMLVideoElement,
  file: File,
  dimensions: { width: number; height: number }
): Promise<MediaInfo['thumbnail']> {
  const size = thumbnailSize(
    { mimeType: inferMimeType(file.name, file.type), size: file.size },
    dimensions
  )
  if (!size) return null
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  canvas.getContext('2d')?.drawImage(source, 0, 0, size.width, size.height)
  const blob = await new Promise<Blob | null>(resolve => {
    canvas.toBlob(resolve, 'image/jpeg', 0.8)
  })
  return blob
    ? { data: new Uint8Array(await blob.arrayBuffer()), ...size }
    : null
}

export async function readImageInfo(file: File): Promise<MediaInfo> {
  try {
    const bitmap = await createImageBitmap(file)
    const dimensions = { width: bitmap.width, height: bitmap.height }
    const thumbnail = await makeThumbnail(bitmap, file, dimensions)
    bitmap.close()
    return { dimensions, duration: null, thumbnail }
  } catch {
    return { dimensions: null, duration: null, thumbnail: null }
  }
}

export function readVideoInfo(file: File): Promise<MediaInfo> {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    const timer = setTimeout(() => {
      done({ dimensions: null, duration: null, thumbnail: null })
    }, PROBE_TIMEOUT_MS)
    const done = (info: MediaInfo): void => {
      clearTimeout(timer)
      URL.revokeObjectURL(url)
      resolve(info)
    }
    video.preload = 'auto'
    video.onloadeddata = () => {
      const dimensions =
        video.videoWidth > 0
          ? { width: video.videoWidth, height: video.videoHeight }
          : null
      const duration = Number.isFinite(video.duration)
        ? Math.round(video.duration * 1000)
        : null
      void (async () => {
        const thumbnail = dimensions
          ? await makeThumbnail(video, file, dimensions).catch(() => null)
          : null
        done({ dimensions, duration, thumbnail })
      })()
    }
    video.onerror = () => {
      done({ dimensions: null, duration: null, thumbnail: null })
    }
    video.src = url
  })
}

async function readOggInfo(file: File): Promise<MediaInfo> {
  const info = await readVideoInfo(file)
  return info.dimensions
    ? { ...info, mimeType: 'video/ogg' }
    : { dimensions: null, duration: null, thumbnail: null }
}

const OGG_AUDIO_TYPES = new Set(['', 'audio/ogg'])

export function readMediaInfo(file: File): Promise<MediaInfo> {
  const type = inferMimeType(file.name, file.type)
  if (type.startsWith('image/')) return readImageInfo(file)
  if (type.startsWith('video/')) return readVideoInfo(file)
  if (/\.og[ga]$/i.test(file.name) && OGG_AUDIO_TYPES.has(file.type))
    return readOggInfo(file)
  return Promise.resolve({ dimensions: null, duration: null, thumbnail: null })
}
