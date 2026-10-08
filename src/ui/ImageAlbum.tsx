import { useState, type ReactElement } from 'react'

import { type Message } from '@/domain/message'
import {
  AlbumGrid,
  AlbumTile as AlbumTileFrame,
  albumTileSize
} from '@/ds/AlbumGrid/AlbumGrid'
import { ImagePreview } from '@/ds/ImagePreview/ImagePreview'
import { ImageViewer } from '@/ds/ImageViewer/ImageViewer'
import { MessageBubble } from '@/ds/MessageBubble/MessageBubble'
import { ReactionChips } from '@/ds/ReactionChips/ReactionChips'
import { ReadTicks } from '@/ds/ReadTicks/ReadTicks'

import { AVATAR_SIZE, MessageToolbarFor } from './MessageItem'
import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { useDisplayPreferences } from './displayPreferences'
import { downloadAttachment } from './downloadAttachment'
import { formatTime } from './format'
import { useAttachmentPreview } from './useAttachmentPreview'
import { useI18n } from './useI18n'
import { type MessageActions } from './useMessageActions'
import { useIsMyAssistant } from './useMyBot'

/**
 * One image of an album, still a message of its own: its menu of actions,
 * its reactions, its place for a link (`message-<id>`).
 */
function AlbumTile({
  roomId,
  message,
  isWide,
  isHighlighted,
  actions
}: {
  roomId: string
  message: Message
  /** The last of an odd count takes both columns. */
  isWide: boolean
  isHighlighted: boolean
  actions?: MessageActions
}): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  const { attachment } = message
  const preview = useAttachmentPreview(roomId, message.id, attachment)
  const [isViewerOpen, setIsViewerOpen] = useState(false)
  if (!attachment) return null
  return (
    <AlbumTileFrame
      anchorId={`message-${message.id}`}
      isWide={isWide}
      isHighlighted={isHighlighted}
      image={
        <ImagePreview
          src={preview ?? null}
          alt={attachment.name}
          {...albumTileSize(isWide)}
          label={t('chat.openImage', { name: attachment.name })}
          onClick={() => {
            if (!preview) return
            setIsViewerOpen(true)
            app.trackUiAction({
              name: 'attachment_viewed',
              roomId,
              input: 'pointer'
            })
          }}
        />
      }
      menu={actions ? <MessageToolbarFor actions={actions} /> : undefined}
      footer={
        <>
          {actions && message.reactions.length > 0 ? (
            <ReactionChips
              reactions={message.reactions.map(reaction => ({
                key: reaction.key,
                count: reaction.count,
                isOwn: reaction.ownReactionId !== null,
                label: t('chat.reaction', {
                  emoji: reaction.key,
                  smart_count: reaction.count
                }),
                names: reaction.senderNames.join(', ')
              }))}
              onToggle={actions.onReact}
            />
          ) : null}
          {preview && isViewerOpen ? (
            <ImageViewer
              src={preview}
              alt={attachment.name}
              title={attachment.name}
              downloadLabel={t('chat.download', { name: attachment.name })}
              closeLabel={t('common.close')}
              onDownload={() => {
                void downloadAttachment(app, roomId, message.id, attachment)
              }}
              onClose={() => {
                setIsViewerOpen(false)
              }}
            />
          ) : null}
        </>
      }
    />
  )
}

/**
 * Images one person sent together, in one bubble as a grid (`groupAlbums`):
 * the author, time and ticks of the last one, each tile its own message.
 */
export function ImageAlbum({
  roomId,
  messages,
  isFirstOfGroup,
  focusEventId,
  actionsFor,
  onOpenProfile
}: {
  roomId: string
  /** Two or more. */
  messages: readonly Message[]
  isFirstOfGroup: boolean
  focusEventId?: string | null
  actionsFor: (message: Message) => MessageActions | undefined
  onOpenProfile?: (userId: string, source: 'author' | 'mention') => void
}): ReactElement | null {
  const { t, lang } = useI18n()
  const display = useDisplayPreferences()
  const assistant = useIsMyAssistant()
  const first = messages[0]
  const last = messages.at(-1)
  if (!first || !last) return null
  return (
    <MessageBubble
      data-testid="image-album"
      isOwn={first.isOwn}
      isFirstOfGroup={isFirstOfGroup}
      author={first.senderName}
      isHighlighted={messages.some(message => message.id === focusEventId)}
      onAuthorClick={
        onOpenProfile
          ? () => {
              onOpenProfile(first.senderId, 'author')
            }
          : undefined
      }
      authorLabel={t('profile.open', { name: first.senderName })}
      botLabel={first.isFromBot ? t('profile.bot') : null}
      avatar={
        <PersonAvatar
          name={first.senderName}
          mxcUrl={first.senderAvatarUrl}
          size={AVATAR_SIZE}
          isAssistant={assistant.isUser(first.senderId)}
        />
      }
      content={null}
      time={formatTime(last.sentAt, lang, display.clock)}
      isDense={display.density === 'compact'}
      isAllLeft={display.bubbleAlign === 'left'}
      textSize={display.textSize}
      status={
        last.isOwn ? (
          <ReadTicks
            isRead={last.isReadByOthers}
            label={t(last.isReadByOthers ? 'chat.read' : 'chat.sent')}
          />
        ) : null
      }
    >
      <AlbumGrid>
        {messages.map((message, index) => (
          <AlbumTile
            key={message.id}
            roomId={roomId}
            message={message}
            isWide={index === messages.length - 1 && messages.length % 2 === 1}
            isHighlighted={message.id === focusEventId}
            actions={actionsFor(message)}
          />
        ))}
      </AlbumGrid>
    </MessageBubble>
  )
}
