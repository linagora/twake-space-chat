import { useState, type ReactElement } from 'react'

import { type Message } from '@/domain/message'
import { AlbumGrid } from '@/ds/AlbumGrid/AlbumGrid'
import { MessageBubble } from '@/ds/MessageBubble/MessageBubble'
import { ReadTicks } from '@/ds/ReadTicks/ReadTicks'

import { AlbumCaption } from './AlbumCaption'
import { AlbumTile, reactionChips } from './AlbumTile'
import { AVATAR_SIZE, isOnRight, useSeenPlacement } from './MessageItem'
import { TranslationMark, useMessageTranslation } from './MessageTranslation'
import { PersonAvatar } from './PersonAvatar'
import { albumToolbar, useMenuReport } from './albumToolbar'
import { useDisplayPreferences } from './displayPreferences'
import { formatTime } from './format'
import { replyCaption } from './replyCaption'
import { useI18n } from './useI18n'
import { type MessageActions } from './useMessageActions'
import { useIsMyAssistant } from './useMyBot'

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
  showsTicks = true,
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
  /** The album holds the newest own sent message: it alone has ticks. */
  showsTicks?: boolean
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
  // Who holds the open menu: the album's own toolbar or a tile (its row is tinted)
  const [menuOwner, setMenuOwner] = useState<string | null>(null)
  const onAlbumMenuChange = useMenuReport(setMenuOwner, 'album')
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
      isMenuOpen={menuOwner !== null}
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
        onTranslate: translation.pick,
        onMenuOpenChange: onAlbumMenuChange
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
      // The caption is the last image's body (D89): a reaction to it is a
      // reaction to that image, shown under the text, not on its tile
      reactions={last.text ? reactionChips(last, lastActions) : undefined}
      time={formatTime(last.sentAt, lang, display.clock)}
      isDense={display.density === 'compact'}
      isAllLeft={display.bubbleAlign === 'left'}
      footer={seenPlacement.footer}
      seen={seenPlacement.seen}
      status={
        // Avatars and names replace the ticks, the sent one included
        showsTicks && last.isOwn && display.seenStyle === 'ticks' ? (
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
            isReactionsUnderBubble={message === last && last.text !== ''}
            actions={allActions[index]}
            onOpenThread={onOpenThread}
            onOpenProfile={onOpenProfile}
            onTranslate={translation.pick}
            setMenuOwner={setMenuOwner}
          />
        ))}
      </AlbumGrid>
    </MessageBubble>
  )
}
