import { useQuery } from '@tanstack/react-query'
import { useEffect, useState, type ReactElement } from 'react'

import { reportDiagnostic } from '@/app/errorReporting'
import { isGif, type Attachment } from '@/domain/attachment'
import {
  ImageViewer,
  type ImageViewerProps
} from '@/ds/ImageViewer/ImageViewer'
import { setMiniVideo } from '@/ds/VideoPreview/MiniPlayer'

import { useGifsOff } from './RoomGifsSection'
import { useChatApp } from './chatAppContext'
import { downloadAttachment } from './downloadAttachment'
import { sharedContentQuery } from './queries'
import {
  useAttachmentPreviewResult,
  useVideoPoster,
  type PreviewFailure
} from './useAttachmentPreview'
import { useI18n } from './useI18n'

interface GalleryImage {
  messageId: string
  attachment: Attachment
}

export function RoomImageViewer({
  roomId,
  start,
  alt,
  onClose
}: {
  roomId: string
  start: GalleryImage
  alt?: string
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data } = useQuery(sharedContentQuery(app, accountKey, roomId))
  const [currentId, setCurrentId] = useState(start.messageId)
  const gifsOff = useGifsOff(roomId)
  const images = galleryOf(data?.media ?? [], start, gifsOff)
  const index = Math.max(
    0,
    images.findIndex(image => image.messageId === currentId)
  )
  const current = images[index] ?? start
  const { src, video } = useShownMedia(roomId, current, onClose)
  const steps = useGallerySteps(roomId, images, index, setCurrentId)
  const { name } = current.attachment
  return (
    <ImageViewer
      src={src}
      video={video}
      alt={current.messageId === start.messageId && alt ? alt : name}
      title={name}
      downloadLabel={t('chat.download', { name })}
      closeLabel={t('common.close')}
      loadingLabel={t('common.loading')}
      failedLabel={t('chat.imageUndisplayable')}
      onDownload={() => {
        void downloadAttachment(
          app,
          roomId,
          current.messageId,
          current.attachment
        )
      }}
      onClose={onClose}
      steps={steps}
    />
  )
}

function galleryOf(
  media: GalleryImage[],
  start: GalleryImage,
  gifsOff: boolean
): GalleryImage[] {
  const items = media.filter(item => !(gifsOff && isGif(item.attachment)))
  items.reverse()
  if (!items.some(item => item.messageId === start.messageId)) items.push(start)
  return items
}

interface Fallback {
  isStreamOff: boolean
  isUnplayable: boolean
}
const NO_FALLBACK: Fallback = { isStreamOff: false, isUnplayable: false }

const isFile = (src: string | null | undefined): boolean =>
  src?.startsWith('blob:') === true

function useGallerySteps(
  roomId: string,
  images: GalleryImage[],
  index: number,
  show: (messageId: string) => void
): ImageViewerProps['steps'] {
  const { t } = useI18n()
  const { app } = useChatApp()
  if (images.length < 2) return undefined
  const step = (
    to: GalleryImage | undefined,
    direction: 'previous' | 'next'
  ): NonNullable<ImageViewerProps['steps']>['onNext'] =>
    to
      ? (input: 'pointer' | 'keyboard'): void => {
          show(to.messageId)
          app.tracking.trackUiAction({
            name: 'attachment_stepped',
            roomId,
            direction,
            input
          })
        }
      : null
  return {
    previousLabel: t('chat.previousImage'),
    nextLabel: t('chat.nextImage'),
    positionLabel: t('chat.imagePosition', {
      index: index + 1,
      count: images.length
    }),
    onPrevious: step(images[index - 1], 'previous'),
    onNext: step(images[index + 1], 'next')
  }
}

function foldToCorner(
  src: string,
  attachment: Attachment,
  player: HTMLVideoElement,
  closeLabel: string
): void {
  const { dimensions } = attachment
  setMiniVideo({
    src,
    label: attachment.name,
    ratio: dimensions ? dimensions.width / dimensions.height : 16 / 9,
    time: player.currentTime,
    playing: !player.paused,
    closeLabel
  })
}

function isStreamOff(attachment: Attachment, fallback: Fallback): boolean {
  return fallback.isStreamOff || attachment.kind === 'image'
}

function reportUnplayable(
  mimeType: string,
  operation: 'play' | 'download',
  failure?: { code?: number; message?: string },
  errorClass = failure?.code !== undefined
    ? `MEDIA_ERR_${String(failure.code)}`
    : undefined
): void {
  // Never the file name: it is the user's content.
  const detail = [failure?.message, mimeType].filter(Boolean)
  reportDiagnostic(
    new Error(`video ${operation} failed: ${detail.join(' ')}`),
    {
      area: 'video',
      operation,
      ...(errorClass !== undefined && { cause: { errorClass } })
    }
  )
}

function useReportFailedDownload(
  failure: PreviewFailure | undefined,
  attachment: Attachment
): void {
  // Keyed on the mime type, not the attachment: the shared list may hand the
  // viewer an equal copy, which must not report the same failure again.
  const { mimeType, kind } = attachment
  useEffect(() => {
    if (failure && kind === 'video') {
      reportUnplayable(mimeType, 'download', undefined, failure)
    }
  }, [failure, kind, mimeType])
}

/** Logs and reports a playback failure, and returns the fallback to try next. */
function nextFallback(
  src: string | null | undefined,
  attachment: Attachment,
  player: HTMLVideoElement,
  fallback: Fallback
): Fallback {
  console.warn('[video] playback failed', {
    code: player.error?.code,
    message: player.error?.message,
    stream: !isFile(src)
  })
  if (!isFile(src)) return { isStreamOff: true, isUnplayable: false }
  reportUnplayable(attachment.mimeType, 'play', player.error ?? undefined)
  return { ...fallback, isUnplayable: true }
}

function useShownMedia(
  roomId: string,
  item: GalleryImage,
  onClose: () => void
): Pick<ImageViewerProps, 'src' | 'video'> {
  const { t } = useI18n()
  const [failures, setFailures] = useState<Record<string, Fallback>>({})
  const fallback = failures[item.messageId] ?? NO_FALLBACK
  const { src, failure } = useAttachmentPreviewResult(
    roomId,
    item.messageId,
    item.attachment,
    true,
    isStreamOff(item.attachment, fallback)
  )
  const poster = useVideoPoster(roomId, item.messageId, item.attachment)
  useReportFailedDownload(failure, item.attachment)
  if (item.attachment.kind !== 'video') return { src, video: undefined }
  return {
    src,
    video: {
      unplayableLabel:
        src === null || fallback.isUnplayable
          ? t('chat.videoUnplayable')
          : null,
      poster,
      compactLabel: t('chat.videoPlayer.compact'),
      onError: player => {
        setFailures({
          ...failures,
          [item.messageId]: nextFallback(src, item.attachment, player, fallback)
        })
      },
      onCompact: player => {
        if (!src) return
        foldToCorner(src, item.attachment, player, t('common.close'))
        onClose()
      }
    }
  }
}
