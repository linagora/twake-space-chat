import {
  useState,
  type Dispatch,
  type ReactElement,
  type SetStateAction
} from 'react'

import { type Message } from '@/domain/message'
import { type ScribePrompt } from '@/domain/scribe'
import {
  AlbumTile as AlbumTileFrame,
  albumTileSize
} from '@/ds/AlbumGrid/AlbumGrid'
import { ImagePreview } from '@/ds/ImagePreview/ImagePreview'
import { VideoPreview } from '@/ds/VideoPreview/VideoPreview'

import { MessageToolbarFor } from './MessageItem'
import { MessageReactions } from './MessageReactions'
import { useMenuReport } from './albumToolbar'
import { useChatApp } from './chatAppContext'
import { RoomImageViewer } from './lazyPanels'
import { useSmallPreview, useVideoPoster } from './useAttachmentPreview'
import { useAutoplay } from './useAutoplay'
import { useI18n } from './useI18n'
import { type MessageActions } from './useMessageActions'
import { useStillFrame } from './useStillFrame'

export function reactionChips(
  message: Message,
  actions: MessageActions | undefined,
  isHidden = false
): ReactElement | undefined {
  return actions && !isHidden && message.reactions.length > 0 ? (
    <MessageReactions reactions={message.reactions} onReact={actions.onReact} />
  ) : undefined
}

function VideoTile({
  roomId,
  message,
  isWide,
  onOpen
}: {
  roomId: string
  message: Message
  isWide: boolean
  onOpen: () => void
}): ReactElement {
  const { t } = useI18n()
  const poster = useVideoPoster(roomId, message.id, message.attachment)
  return (
    <VideoPreview
      isTile
      poster={poster}
      {...albumTileSize(isWide)}
      durationLabel={null}
      playLabel={t('chat.videoPlayer.play', {
        name: message.attachment?.name ?? ''
      })}
      onOpen={onOpen}
    />
  )
}

export function AlbumTile({
  roomId,
  message,
  isWide,
  column,
  isHighlighted,
  isReactionsUnderBubble,
  actions,
  onOpenThread,
  onOpenProfile,
  onTranslate,
  setMenuOwner
}: {
  roomId: string
  message: Message
  isWide: boolean
  column: 'left' | 'right'
  isHighlighted: boolean
  isReactionsUnderBubble: boolean
  actions?: MessageActions
  onOpenThread?: (threadId: string) => void
  onOpenProfile?: (userId: string, source: 'author') => void
  onTranslate?: (prompt: ScribePrompt) => void
  setMenuOwner: Dispatch<SetStateAction<string | null>>
}): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  const { attachment } = message
  const onMenuOpenChange = useMenuReport(setMenuOwner, message.id)
  const preview = useSmallPreview(roomId, message.id, attachment, false)
  const [isViewerOpen, setIsViewerOpen] = useState(false)
  const isAutoplay = useAutoplay()
  const still = useStillFrame(
    preview ?? null,
    !isAutoplay && attachment?.mimeType === 'image/gif'
  )
  if (!attachment) return null
  const isVideo = attachment.kind === 'video'
  const openViewer = (): void => {
    setIsViewerOpen(true)
    app.tracking.trackUiAction({
      name: 'attachment_viewed',
      roomId,
      input: 'pointer'
    })
  }
  return (
    <AlbumTileFrame
      anchorId={`message-${message.id}`}
      isWide={isWide}
      isHighlighted={isHighlighted}
      image={
        isVideo ? (
          <VideoTile
            roomId={roomId}
            message={message}
            isWide={isWide}
            onOpen={openViewer}
          />
        ) : (
          <ImagePreview
            src={still}
            alt={attachment.name}
            {...albumTileSize(isWide)}
            isFlush
            isTipBelow
            label={t('chat.openImage', { name: attachment.name })}
            failedLabel={t('chat.imageUndisplayable')}
            onClick={() => {
              if (preview) openViewer()
            }}
          />
        )
      }
      menu={
        actions ? (
          <MessageToolbarFor
            roomId={roomId}
            messageId={message.id}
            actions={actions}
            reactions={message.reactions}
            onOpenProfile={onOpenProfile}
            onTranslate={onTranslate}
            onMenuOpenChange={onMenuOpenChange}
            hoverAlign={column}
            onStartThread={
              onOpenThread && actions.onReply
                ? () => {
                    onOpenThread(message.id)
                  }
                : undefined
            }
          />
        ) : undefined
      }
      reactions={reactionChips(message, actions, isReactionsUnderBubble)}
      footer={
        isViewerOpen ? (
          <RoomImageViewer
            roomId={roomId}
            start={{ messageId: message.id, attachment }}
            alt={attachment.name}
            onClose={() => {
              setIsViewerOpen(false)
            }}
          />
        ) : null
      }
    />
  )
}
