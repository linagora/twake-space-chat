import { useState, type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'

import { isTeamsTab } from '@/app/teamsTab'
import { type Attachment } from '@/domain/attachment'
import { fitPreview } from '@/domain/format'
import { FileChip } from '@/ds/FileChip/FileChip'
import { fileTypeIcon } from '@/ds/FileChip/fileTypeIcon'
import { ImagePreview } from '@/ds/ImagePreview/ImagePreview'

import { useChatApp } from '../chatAppContext'
import { downloadAttachment } from '../downloadAttachment'
import { formatFileSize } from '../format'
import { RoomImageViewer } from '../lazyPanels'
import { useSmallPreview } from '../useAttachmentPreview'
import { useI18n } from '../useI18n'

const PREVIEW_SIDE = 320

/**
 * The picture or the file of a post or of a reply: the same small preview and
 * viewer as the timeline of a room (`useSmallPreview`, `RoomImageViewer`); any
 * other file is a chip that downloads it.
 *
 * Used by: ForumPostCard, ForumReplies.
 */
export function ForumAttachment({
  roomId,
  messageId,
  attachment,
  caption,
  isBelowText
}: {
  roomId: string
  messageId: string
  attachment: Attachment
  caption: string
  isBelowText: boolean
}): ReactElement {
  const { t, lang } = useI18n()
  const { app } = useChatApp()
  const [isViewerOpen, setIsViewerOpen] = useState(false)
  const isImage = attachment.kind === 'image'
  // Only an image is fetched for display; the others wait for a click.
  const preview = useSmallPreview(
    roomId,
    messageId,
    isImage ? attachment : null,
    isImage
  )
  if (!isImage) {
    return (
      <FileChip
        isBelowText={isBelowText}
        action={t('chat.download', { name: attachment.name })}
        isDownload={isTeamsTab()}
        icon={
          <Icon
            icon={fileTypeIcon(attachment.name, attachment.mimeType)}
            size={14}
          />
        }
        label={attachment.name}
        size={
          attachment.size === null
            ? undefined
            : formatFileSize(attachment.size, lang)
        }
        onClick={() => {
          void downloadAttachment(app, roomId, messageId, attachment)
        }}
      />
    )
  }
  return (
    <>
      <ImagePreview
        src={preview ?? null}
        alt={caption || attachment.name}
        {...fitPreview(attachment.dimensions, PREVIEW_SIDE)}
        label={t('chat.openImage', { name: attachment.name })}
        failedLabel={t('chat.imageUndisplayable')}
        onClick={() => {
          setIsViewerOpen(true)
        }}
      />
      {isViewerOpen ? (
        <RoomImageViewer
          roomId={roomId}
          start={{ messageId, attachment }}
          alt={caption || attachment.name}
          onClose={() => {
            setIsViewerOpen(false)
          }}
        />
      ) : null}
    </>
  )
}
