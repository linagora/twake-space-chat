import { useState, type ReactElement } from 'react'

import { type Message } from '@/domain/message'
import {
  AlbumGrid,
  AlbumTile as AlbumTileFrame,
  albumTileSize
} from '@/ds/AlbumGrid/AlbumGrid'
import { ImagePreview } from '@/ds/ImagePreview/ImagePreview'
import { MessageBubble } from '@/ds/MessageBubble/MessageBubble'
import { ReactionChips } from '@/ds/ReactionChips/ReactionChips'
import { ReadTicks } from '@/ds/ReadTicks/ReadTicks'
import { RichText } from '@/ds/RichText/RichText'

import {
  AVATAR_SIZE,
  MessageSeenBy,
  MessageToolbarFor,
  isOnRight
} from './MessageItem'
import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { useDisplayPreferences } from './displayPreferences'
import { formatTime } from './format'
import { RoomImageViewer } from './lazyPanels'
import { useAttachmentPreview } from './useAttachmentPreview'
import { useAutoplay } from './useAutoplay'
import { useI18n } from './useI18n'
import { type MessageActions } from './useMessageActions'
import { useIsMyAssistant } from './useMyBot'
import { useStillFrame } from './useStillFrame'

/**
 * One image of an album, still a message of its own: its menu of actions,
 * its reactions, its place for a link (`message-<id>`).
 */
function AlbumTile({
  roomId,
  message,
  isWide,
  column,
  isHighlighted,
  actions,
  onOpenThread,
  onOpenProfile
}: {
  roomId: string
  message: Message
  /** The last of an odd count takes both columns. */
  isWide: boolean
  /** Its column: the edge of the tile its hover row holds, the inner one,
   * so that the row grows over the album and never out of it (D622). The
   * wide tile, as wide as the album, keeps the left one. */
  column: 'left' | 'right'
  isHighlighted: boolean
  actions?: MessageActions
  /** Absent in a thread. */
  onOpenThread?: (threadId: string) => void
  onOpenProfile?: (userId: string, source: 'author') => void
}): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  const { attachment } = message
  const preview = useAttachmentPreview(roomId, message.id, attachment)
  const [isViewerOpen, setIsViewerOpen] = useState(false)
  const isAutoplay = useAutoplay()
  const still = useStillFrame(
    preview ?? null,
    !isAutoplay && attachment?.mimeType === 'image/gif'
  )
  if (!attachment) return null
  return (
    <AlbumTileFrame
      anchorId={`message-${message.id}`}
      isWide={isWide}
      isHighlighted={isHighlighted}
      image={
        <ImagePreview
          src={still}
          alt={attachment.name}
          {...albumTileSize(isWide)}
          isFlush
          isTipBelow
          label={t('chat.openImage', { name: attachment.name })}
          failedLabel={t('chat.imageUndisplayable')}
          onClick={() => {
            if (!preview) return
            setIsViewerOpen(true)
            app.tracking.trackUiAction({
              name: 'attachment_viewed',
              roomId,
              input: 'pointer'
            })
          }}
        />
      }
      menu={
        actions ? (
          <MessageToolbarFor
            roomId={roomId}
            messageId={message.id}
            actions={actions}
            onOpenProfile={onOpenProfile}
            hoverAlign={column}
            onStartThread={
              // The image leaves the album for its thread card
              onOpenThread && actions.onReply
                ? () => {
                    onOpenThread(message.id)
                  }
                : undefined
            }
          />
        ) : undefined
      }
      reactions={
        actions && message.reactions.length > 0 ? (
          <ReactionChips
            reactions={message.reactions.map(reaction => ({
              key: reaction.key,
              count: reaction.count,
              isOwn: reaction.ownReactionId !== null,
              label: t('chat.reaction', {
                emoji: reaction.key,
                smart_count: reaction.count
              }),
              names: reaction.senders.map(sender => sender.name),
              avatars: reaction.senders.map((sender, index) => (
                <PersonAvatar
                  key={index}
                  name={sender.name}
                  mxcUrl={sender.avatarUrl}
                  size={18}
                  inButton
                />
              ))
            }))}
            onToggle={actions.onReact}
            moreLabel={t('chat.whoReacted')}
          />
        ) : undefined
      }
      footer={
        preview && isViewerOpen ? (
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

/** The hover toolbar of the bubble, on its last image; none if unsent or deleted. */
function albumToolbar({
  roomId,
  last,
  actions,
  isOnRight: onRight,
  onOpenProfile,
  onOpenThread
}: {
  roomId: string
  last: Message
  actions?: MessageActions
  isOnRight: boolean
  onOpenProfile?: (userId: string, source: 'author' | 'mention') => void
  onOpenThread?: (threadId: string) => void
}): ReactElement | undefined {
  if (!actions || last.sendStatus !== 'sent' || last.notice === 'deleted')
    return undefined
  return (
    <MessageToolbarFor
      roomId={roomId}
      messageId={last.id}
      actions={actions}
      hoverAlign={onRight ? 'bubble' : 'safe-bubble'}
      onOpenProfile={onOpenProfile}
      onStartThread={
        onOpenThread && actions.onReply
          ? () => {
              onOpenThread(last.id)
            }
          : undefined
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
  isLastOfGroup,
  focusEventId,
  actionsFor,
  onOpenProfile,
  onOpenThread
}: {
  roomId: string
  /** Two or more. */
  messages: readonly Message[]
  isFirstOfGroup: boolean
  isLastOfGroup: boolean
  focusEventId?: string | null
  actionsFor: (message: Message) => MessageActions | undefined
  onOpenProfile?: (userId: string, source: 'author' | 'mention') => void
  onOpenThread?: (threadId: string) => void
}): ReactElement | null {
  const { t, lang } = useI18n()
  const display = useDisplayPreferences()
  const assistant = useIsMyAssistant()
  const first = messages[0]
  const last = messages.at(-1)
  if (!first || !last) return null
  // Asked once per image: the bubble and the tile of the last one share it
  const allActions = messages.map(actionsFor)
  return (
    <MessageBubble
      data-testid="image-album"
      isOwn={first.isOwn}
      isFirstOfGroup={isFirstOfGroup}
      isLastOfGroup={isLastOfGroup}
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
      // The hover actions of the bubble act on the last image, which carries
      // the caption (D89, D698); the tiles keep their own menu
      toolbar={albumToolbar({
        roomId,
        last,
        actions: allActions.at(-1),
        isOnRight: isOnRight(first.isOwn, display.bubbleAlign),
        onOpenProfile,
        onOpenThread
      })}
      // The caption of the album goes with its last image (D89)
      content={
        last.text ? (
          <RichText
            html={last.html}
            text={last.text}
            expandCode={{
              buttonLabel: t('chat.expandCode'),
              title: t('chat.codeBlock'),
              closeLabel: t('common.close')
            }}
            onUserLinkClick={
              onOpenProfile
                ? userId => {
                    onOpenProfile(userId, 'mention')
                  }
                : undefined
            }
          />
        ) : null
      }
      quote={
        first.replyTo
          ? {
              author: first.replyTo.senderName ?? '',
              text: first.replyTo.text || t('chat.quoteUnavailable')
            }
          : null
      }
      time={formatTime(last.sentAt, lang, display.clock)}
      isDense={display.density === 'compact'}
      isAllLeft={display.bubbleAlign === 'left'}
      footer={
        <MessageSeenBy
          readers={messages.flatMap(message => message.lastReadBy ?? [])}
          isOwn={first.isOwn}
        />
      }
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
            column={index % 2 === 0 ? 'left' : 'right'}
            isHighlighted={message.id === focusEventId}
            actions={allActions[index]}
            onOpenThread={onOpenThread}
            onOpenProfile={onOpenProfile}
          />
        ))}
      </AlbumGrid>
    </MessageBubble>
  )
}
