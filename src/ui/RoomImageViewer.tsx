import { useQuery } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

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
import { useAttachmentPreview, useVideoPoster } from './useAttachmentPreview'
import { useI18n } from './useI18n'

interface GalleryImage {
  messageId: string
  attachment: Attachment
}

/**
 * The media viewer of a room: it steps through the images and videos of
 * this room only, oldest first, as an album reads: « 1 of 5 » is the oldest
 * and → goes to the next newer one. Those it knows are the messages the
 * client holds.
 *
 * How it works: the list comes from the shared-content query of the room
 * (TanStack Query); the shown item is an id in state, so a step never
 * remounts the dialog. A video streams first (unencrypted room), then plays
 * its downloaded file once the stream fails, and says it cannot be played
 * when that fails too (D587): it never turns into a file to download.
 *
 * Used by: MessageItem, SharedContent (both through lazyPanels).
 */
export function RoomImageViewer({
  roomId,
  start,
  alt,
  onClose
}: {
  roomId: string
  start: GalleryImage
  /** What the image of `start` says, when the message has a caption. */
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

/**
 * The images and videos of the room, oldest first (the Media tab lists the
 * newest first), without the GIFs of a room that has them off (D146). The
 * one opened is always there, even before the list is.
 */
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

/**
 * How far a video fell back: its stream failed (it plays its file), its
 * file failed (it plays nothing). Only the stream changes the query key: a
 * file judged unplayable is never downloaded again.
 */
interface Fallback {
  isStreamOff: boolean
  isUnplayable: boolean
}
const NO_FALLBACK: Fallback = { isStreamOff: false, isUnplayable: false }

/** A downloaded file (a blob URL), not the stream of the homeserver. */
const isFile = (src: string | null | undefined): boolean =>
  src?.startsWith('blob:') === true

/**
 * The arrows of the viewer, absent for a lone item: older to the left.
 * Each step is tracked (`attachment_stepped`).
 */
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

/** The video goes on in the corner player, from where it is now (D394). */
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

/**
 * Whether the viewer skips the stream URL. An image is always a blob here,
 * never the media URL of the homeserver: its token comes from the service
 * worker, which « Save image as… » bypasses and would save the JSON error
 * (#1254). A video keeps its stream until it fails.
 */
function isStreamOff(attachment: Attachment, fallback: Fallback): boolean {
  return fallback.isStreamOff || attachment.kind === 'image'
}

/**
 * The file of the item shown and, for a video, how it plays: its stream
 * first, its downloaded file once the stream fails, then « cannot be played
 * here » once that fails too (D587). What failed is kept by message id, so
 * each item has its own fallback without an Effect to reset it.
 */
function useShownMedia(
  roomId: string,
  item: GalleryImage,
  onClose: () => void
): Pick<ImageViewerProps, 'src' | 'video'> {
  const { t } = useI18n()
  // How far each video of this viewer fell back, by message id
  const [failures, setFailures] = useState<Record<string, Fallback>>({})
  const fallback = failures[item.messageId] ?? NO_FALLBACK
  const src = useAttachmentPreview(
    roomId,
    item.messageId,
    item.attachment,
    true,
    isStreamOff(item.attachment, fallback)
  )
  // The still of the timeline bubble, same query: usually already cached
  const poster = useVideoPoster(roomId, item.messageId, item.attachment)
  if (item.attachment.kind !== 'video') return { src, video: undefined }
  return {
    src,
    video: {
      // Null is a file that did not download; undefined still loads
      unplayableLabel:
        src === null || fallback.isUnplayable
          ? t('chat.videoUnplayable')
          : null,
      poster,
      compactLabel: t('chat.videoPlayer.compact'),
      onError: player => {
        // The MediaError code tells a codec (3, 4) from the network (2)
        console.warn('[video] playback failed', {
          code: player.error?.code,
          message: player.error?.message,
          stream: !isFile(src)
        })
        // A failed stream falls back to the file, a failed file stops there
        setFailures({
          ...failures,
          [item.messageId]: isFile(src)
            ? { ...fallback, isUnplayable: true }
            : { isStreamOff: true, isUnplayable: false }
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
