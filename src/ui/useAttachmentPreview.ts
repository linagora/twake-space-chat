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

async function svgToPngUrl(data: Uint8Array): Promise<string | null> {
  const svgUrl = URL.createObjectURL(
    new Blob([new Uint8Array(data)], { type: 'image/svg+xml' })
  )
  try {
    const image = new Image()
    image.src = svgUrl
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

export type PreviewFailure = 'not_found' | 'request_failed'

export function useAttachmentPreviewResult(
  roomId: string,
  messageId: string,
  attachment: Attachment | null,
  isWanted = true,
  isStreamOff = false
): { src: string | null | undefined; failure: PreviewFailure | undefined } {
  const { app, accountKey } = useChatApp()
  const isImage =
    attachment !== null &&
    (isPreviewable(attachment) ||
      attachment.voice !== undefined ||
      isPlayableAudio(attachment))
  const [isImageStreamOff, setImageStreamOff] = useState(false)
  const isOff = isStreamOff || isImageStreamOff
  // eslint-disable-next-line @tanstack/query/exhaustive-deps -- The type of the file of a message never changes
  const { data, isError } = useQuery({
    queryKey: chatKeys.mediaAttachmentStream(
      accountKey,
      roomId,
      messageId,
      isOff
    ),
    enabled: isImage && (isWanted || attachment.kind !== 'video'),
    staleTime: Infinity,
    gcTime: MEDIA_GC_MS,
    queryFn: async () => {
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
        : { failure: result.error }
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
  if (!isImage) return { src: null, failure: undefined }
  if (isError) return { src: null, failure: 'request_failed' }
  if (typeof data === 'object' && data !== null) {
    return { src: null, failure: data.failure }
  }
  return { src: data, failure: undefined }
}

export function useAttachmentPreview(
  roomId: string,
  messageId: string,
  attachment: Attachment | null,
  isWanted = true,
  isStreamOff = false
): string | null | undefined {
  return useAttachmentPreviewResult(
    roomId,
    messageId,
    attachment,
    isWanted,
    isStreamOff
  ).src
}

const jpegUrl = (data: Uint8Array): string =>
  URL.createObjectURL(new Blob([new Uint8Array(data)], { type: 'image/jpeg' }))

function showsThumbnail(attachment: Attachment | null): boolean {
  return (
    attachment?.kind === 'image' &&
    attachment.hasThumbnail === true &&
    !isGif(attachment) &&
    !isSvg(attachment.mimeType) &&
    attachment.mimeType !== 'image/png'
  )
}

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
