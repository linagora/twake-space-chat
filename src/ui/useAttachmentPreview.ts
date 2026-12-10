import { useQuery } from '@tanstack/react-query'
import { useEffect, useState, useSyncExternalStore } from 'react'

import {
  blobSafeMimeType,
  isGif,
  isPlayableAudio,
  isPreviewable,
  isSvg,
  svgCanvasSize,
  type Attachment
} from '@/domain/attachment'

import { useChatApp } from './chatAppContext'
import {
  canStreamMedia,
  isStreamFailed,
  subscribeStreamFailures
} from './mediaWorker'
import { chatKeys, MEDIA_GC_MS } from './queries'

const SVG_TIMEOUT_MS = 5000

/**
 * A PNG URL drawn from an SVG. The SVG only ever lives in an <img>, where no
 * script runs, and its blob URL is revoked at once: what the page keeps (and
 * what « open image in a new tab » reaches) is a raster, never the SVG.
 */
async function svgToPngUrl(data: Uint8Array): Promise<string | null> {
  const svgUrl = URL.createObjectURL(
    new Blob([new Uint8Array(data)], { type: 'image/svg+xml' })
  )
  try {
    const image = new Image()
    image.src = svgUrl
    // A file that never loads falls back to the file chip (null)
    await Promise.race([
      image.decode(),
      new Promise<never>((_resolve, reject) =>
        setTimeout(() => {
          reject(new Error('svg timeout'))
        }, SVG_TIMEOUT_MS)
      )
    ])
    const size = svgCanvasSize(image.naturalWidth, image.naturalHeight)
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height)
    const png = await new Promise<Blob | null>(resolve => {
      canvas.toBlob(resolve, 'image/png')
    })
    return png ? URL.createObjectURL(png) : null
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(svgUrl)
  }
}

/**
 * The image of a message as a URL an <img> can show, decrypted in an
 * encrypted room. Undefined while loading; null for what is not an image, or
 * when it fails: the message then offers the file to download. A video is
 * downloaded only once `isWanted` (the viewer plays it), never before. In
 * an unencrypted room the video is not downloaded here: its URL is the
 * media URL of the homeserver, which the browser streams through the media
 * worker (`isStreamOff`: it failed, download it instead).
 */
export function useAttachmentPreview(
  roomId: string,
  messageId: string,
  attachment: Attachment | null,
  isWanted = true,
  isStreamOff = false
): string | null | undefined {
  const { app, accountKey } = useChatApp()
  // A voice message and an audio file too: their <audio> plays the
  // decrypted file (D54)
  const isImage =
    attachment !== null &&
    (isPreviewable(attachment) ||
      attachment.voice !== undefined ||
      isPlayableAudio(attachment))
  // A streamed image whose <img> failed: download it instead
  const [isImageStreamOff, setImageStreamOff] = useState(false)
  const isOff = isStreamOff || isImageStreamOff
  // eslint-disable-next-line @tanstack/query/exhaustive-deps -- The type of the file of a message never changes
  const { data, isError } = useQuery({
    // Under « media »: live updates do not refetch it (LiveUpdates)
    queryKey: chatKeys.mediaAttachmentStream(
      accountKey,
      roomId,
      messageId,
      isOff
    ),
    enabled: isImage && (isWanted || attachment.kind !== 'video'),
    staleTime: Infinity,
    // The blob URL is revoked with the query (revokeMediaUrls)
    gcTime: MEDIA_GC_MS,
    queryFn: async () => {
      // An unencrypted video or image (not an SVG, redrawn as a PNG) streams
      const isStreamable =
        attachment?.kind === 'video' ||
        (attachment?.kind === 'image' && !isSvg(attachment.mimeType))
      if (isStreamable && !isOff && canStreamMedia()) {
        const url = await app.attachments.fetchAttachmentStreamUrl(
          roomId,
          messageId
        )
        if (url) return url
      }
      const result = await app.attachments.fetchAttachmentPreview(
        roomId,
        messageId
      )
      if (result.ok && attachment && isSvg(attachment.mimeType)) {
        return svgToPngUrl(result.data)
      }
      return result.ok
        ? URL.createObjectURL(
            new Blob([new Uint8Array(result.data)], {
              type: blobSafeMimeType(attachment?.mimeType ?? '')
            })
          )
        : null
    }
  })
  useEffect(() => {
    if (typeof data !== 'string') return
    const check = (): void => {
      if (isStreamFailed(data)) setImageStreamOff(true)
    }
    check()
    return subscribeStreamFailures(check)
  }, [data])
  return isImage && !isError ? data : null
}

/** A blob URL of the JPEG thumbnail a sender gave (D429), revoked with its query. */
const jpegUrl = (data: Uint8Array): string =>
  URL.createObjectURL(new Blob([new Uint8Array(data)], { type: 'image/jpeg' }))

/**
 * Whether an image is shown from the thumbnail its event carries (D429)
 * where it is drawn small. Not a GIF (its thumbnail is a still frame), not
 * an SVG (redrawn as a PNG), not a PNG (a JPEG has no transparency).
 */
function showsThumbnail(attachment: Attachment | null): boolean {
  return (
    attachment?.kind === 'image' &&
    attachment.hasThumbnail === true &&
    !isGif(attachment) &&
    !isSvg(attachment.mimeType) &&
    attachment.mimeType !== 'image/png'
  )
}

/**
 * The thumbnail of an image, as a URL an <img> can show: the media URL of
 * the homeserver in an unencrypted room (D536), a decrypted blob otherwise.
 * Undefined while loading or not asked; null once it cannot be shown.
 *
 * How it works: a TanStack Query under its own key (the one of the video
 * poster, never the file's, which the viewer shares). An <img> that fails
 * on the media URL is told by the media worker module, read with
 * useSyncExternalStore so that no Effect copies it into state.
 */
function useImageThumbnail(
  roomId: string,
  messageId: string,
  isEnabled: boolean
): string | null | undefined {
  const { app, accountKey } = useChatApp()
  const { data, isError } = useQuery({
    queryKey: chatKeys.mediaAttachment(accountKey, roomId, messageId, true),
    enabled: isEnabled,
    staleTime: Infinity,
    gcTime: MEDIA_GC_MS,
    queryFn: async () => {
      const url = canStreamMedia()
        ? await app.attachments.fetchAttachmentStreamUrl(
            roomId,
            messageId,
            true
          )
        : null
      if (url) return url
      const result = await app.attachments.fetchAttachmentPreview(
        roomId,
        messageId,
        true
      )
      return result.ok ? jpegUrl(result.data) : null
    }
  })
  const hasStreamFailed = useSyncExternalStore(subscribeStreamFailures, () =>
    typeof data === 'string' ? isStreamFailed(data) : false
  )
  return isError || hasStreamFailed ? null : data
}

/**
 * The picture of a message where it is drawn small: its thumbnail when the
 * event carries one (D429), so that a 320 px box never downloads a file of
 * megabytes; the file itself for a GIF, an SVG, a PNG, an image without a
 * thumbnail, anything that is not an image, and when the thumbnail fails.
 * Same result as `useAttachmentPreview`, which the viewer keeps: there the
 * full file shows.
 *
 * How it works: two queries with two keys. The query of the file gets no
 * attachment (it stays idle) until the thumbnail is known to have failed.
 *
 * Used by: MessageItem, ImageAlbum (tiles), SharedContent (Media tab).
 */
export function useSmallPreview(
  roomId: string,
  messageId: string,
  attachment: Attachment | null,
  isWanted = true
): string | null | undefined {
  const hasThumbnail = showsThumbnail(attachment)
  const thumbnail = useImageThumbnail(roomId, messageId, hasThumbnail)
  const isThumbnail = hasThumbnail && thumbnail !== null
  const file = useAttachmentPreview(
    roomId,
    messageId,
    isThumbnail ? null : attachment,
    isWanted
  )
  return isThumbnail ? thumbnail : file
}

/**
 * The still of a video, as a URL an <img> can show; null while loading,
 * without one, or when it fails.
 *
 * Used by: MessageItem, RoomImageViewer.
 */
export function useVideoPoster(
  roomId: string,
  messageId: string,
  attachment: Attachment | null
): string | null {
  const { app, accountKey } = useChatApp()
  const { data } = useQuery({
    queryKey: chatKeys.mediaAttachment(accountKey, roomId, messageId, true),
    enabled: attachment?.kind === 'video' && attachment.hasThumbnail === true,
    staleTime: Infinity,
    gcTime: MEDIA_GC_MS,
    queryFn: async () => {
      const result = await app.attachments.fetchAttachmentPreview(
        roomId,
        messageId,
        true
      )
      return result.ok ? jpegUrl(result.data) : null
    }
  })
  return data ?? null
}
