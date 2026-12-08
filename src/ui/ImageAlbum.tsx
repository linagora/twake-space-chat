import { useState, type ReactElement } from 'react'

import { type Message } from '@/domain/message'
import { type ScribePrompt } from '@/domain/scribe'
import {
  AlbumGrid,
  AlbumTile as AlbumTileFrame,
  albumTileSize
} from '@/ds/AlbumGrid/AlbumGrid'
import { ImagePreview } from '@/ds/ImagePreview/ImagePreview'
import { MessageBubble } from '@/ds/MessageBubble/MessageBubble'
import { ReactionChips } from '@/ds/ReactionChips/ReactionChips'
import { ReadTicks } from '@/ds/ReadTicks/ReadTicks'

import { AlbumCaption } from './AlbumCaption'
import {
  AVATAR_SIZE,
  MessageToolbarFor,
  isOnRight,
  showsReaders,
  useSeenPlacement
} from './MessageItem'
import { TranslationMark, useMessageTranslation } from './MessageTranslation'
import { PersonAvatar } from './PersonAvatar'
import { albumToolbar } from './albumToolbar'
import { useChatApp } from './chatAppContext'
import { useDisplayPreferences } from './displayPreferences'
import { formatTime } from './format'
import { RoomImageViewer } from './lazyPanels'
import { replyCaption } from './replyCaption'
import { useSmallPreview } from './useAttachmentPreview'
import { useAutoplay } from './useAutoplay'
import { useI18n } from './useI18n'
import { type MessageActions } from './useMessageActions'
import { useIsMyAssistant } from './useMyBot'
import { useStillFrame } from './useStillFrame'

/** « Forward » on a tile forwards the whole album: one message to its sender. */
function forwardingAlbum(
  actions: MessageActions | undefined,
  messages: readonly Message[]
): MessageActions | undefined {
  const { onForwardMany } = actions ?? {}
  return actions && onForwardMany
    ? {
        ...actions,
        onForward: () => {
          onForwardMany(messages)
        }
      }
    : actions
}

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
  onOpenProfile,
  onTranslate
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
  /** Translates the caption of the album, whichever tile is clicked. */
  onTranslate?: (prompt: ScribePrompt) => void
}): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  const { attachment } = message
  const preview = useSmallPreview(roomId, message.id, attachment)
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
            reactions={message.reactions}
            onOpenProfile={onOpenProfile}
            onTranslate={onTranslate}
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
              reactors: reaction.senders.map(sender => ({
                id: sender.userId ?? sender.name,
                name: sender.name
              }))
            }))}
            onToggle={actions.onReact}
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

/**
 * Images one person sent together, in one bubble as a grid (`groupAlbums`):
 * the author, time and ticks of the last one, each tile its own message. Its
 * caption is translated as a text (useMessageTranslation), from any tile.
 *
 * Used by: MessageRun.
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
  const readers = messages.flatMap(message => message.lastReadBy ?? [])
  const seenPlacement = useSeenPlacement(readers, messages[0]?.isOwn ?? false)
  const assistant = useIsMyAssistant()
  const first = messages[0]
  const last = messages.at(-1)
  // Asked once per image: the bubble and the tile of the last one share it
  const allActions = messages.map(message =>
    forwardingAlbum(actionsFor(message), messages)
  )
  const lastActions = allActions.at(-1)
  // One for the album, on the last image: it carries the caption (D89). Before
  // the early return: React needs the same hooks at every render
  const translation = useMessageTranslation(
    last?.text ?? '',
    lastActions?.translate,
    last?.id,
    lastActions?.autoTranslate
  )
  if (!first || !last) return null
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
      // the caption (D89, D699); the tiles keep their own menu
      toolbar={albumToolbar({
        roomId,
        last,
        actions: lastActions,
        isOnRight: isOnRight(first.isOwn, display.bubbleAlign),
        onOpenProfile,
        onOpenThread,
        onTranslate: translation.pick
      })}
      // The caption of the album goes with its last image (D89)
      content={
        last.text ? (
          <AlbumCaption
            last={last}
            translation={translation.shown}
            onOpenProfile={onOpenProfile}
          />
        ) : null
      }
      // Once for the album, never per tile: its images are all forwarded or none is (`groupAlbums`)
      forwardedLabel={
        messages.every(message => message.isForwarded)
          ? t('chat.forwardedMessage')
          : null
      }
      quote={
        first.replyTo
          ? {
              ...replyCaption(t, first.replyTo.senderName ?? ''),
              text: first.replyTo.text || t('chat.quoteUnavailable')
            }
          : null
      }
      beforeTime={
        <TranslationMark
          translation={translation.shown}
          onShowOriginal={translation.showOriginal}
          onShowTranslation={translation.showTranslation}
        />
      }
      time={formatTime(last.sentAt, lang, display.clock)}
      isDense={display.density === 'compact'}
      isAllLeft={display.bubbleAlign === 'left'}
      footer={seenPlacement.footer}
      seen={seenPlacement.seen}
      status={
        // The seen readers already say it was read: no ticks beside them
        last.isOwn && !showsReaders(readers, display.seenStyle) ? (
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
            onTranslate={translation.pick}
          />
        ))}
      </AlbumGrid>
    </MessageBubble>
  )
}
