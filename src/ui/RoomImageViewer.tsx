import { useQuery } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { isGif, type Attachment } from '@/domain/attachment'
import { ImageViewer } from '@/ds/ImageViewer/ImageViewer'

import { useGifsOff } from './RoomGifsSection'
import { useChatApp } from './chatAppContext'
import { downloadAttachment } from './downloadAttachment'
import { sharedContentQuery } from './queries'
import { useAttachmentPreview } from './useAttachmentPreview'
import { useI18n } from './useI18n'

interface GalleryImage {
  messageId: string
  attachment: Attachment
}

/**
 * The image viewer of a room: it steps through the images of this room only,
 * oldest first, as an album reads: « 1 of 5 » is the oldest and → goes to the
 * next newer one. Those it knows are the messages the client holds.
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
  // Oldest first (the Media tab lists the newest first). The one opened is always there, even before the list is
  const images: GalleryImage[] = (data?.media ?? []).filter(
    item =>
      item.attachment.kind === 'image' && !(gifsOff && isGif(item.attachment))
  )
  images.reverse()
  if (!images.some(image => image.messageId === start.messageId)) {
    images.push(start)
  }
  const index = Math.max(
    0,
    images.findIndex(image => image.messageId === currentId)
  )
  const current = images[index] ?? start
  const src = useAttachmentPreview(
    roomId,
    current.messageId,
    current.attachment
  )
  const step = (to: number, direction: 'previous' | 'next') => {
    return (input: 'pointer' | 'keyboard') => {
      setCurrentId(images[to]?.messageId ?? start.messageId)
      app.tracking.trackUiAction({
        name: 'attachment_stepped',
        roomId,
        direction,
        input
      })
    }
  }
  const { name } = current.attachment
  return (
    <ImageViewer
      src={src ?? null}
      alt={current.messageId === start.messageId && alt ? alt : name}
      title={name}
      downloadLabel={t('chat.download', { name })}
      closeLabel={t('common.close')}
      onDownload={() => {
        void downloadAttachment(
          app,
          roomId,
          current.messageId,
          current.attachment
        )
      }}
      onClose={onClose}
      steps={
        images.length > 1
          ? {
              previousLabel: t('chat.previousImage'),
              nextLabel: t('chat.nextImage'),
              positionLabel: t('chat.imagePosition', {
                index: index + 1,
                count: images.length
              }),
              // Older to the left
              onPrevious: index > 0 ? step(index - 1, 'previous') : null,
              onNext: index < images.length - 1 ? step(index + 1, 'next') : null
            }
          : undefined
      }
    />
  )
}
