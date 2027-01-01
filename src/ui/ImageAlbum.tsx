import { memo, useState, type ComponentProps, type ReactElement } from 'react'

import { type Message } from '@/domain/message'
import { AlbumGrid } from '@/ds/AlbumGrid/AlbumGrid'
import { MessageBubble } from '@/ds/MessageBubble/MessageBubble'
import { ReadTicks } from '@/ds/ReadTicks/ReadTicks'

import { AlbumCaption } from './AlbumCaption'
import { AlbumTile, reactionChips } from './AlbumTile'
import { AVATAR_SIZE, isOnRight, useSeenPlacement } from './MessageItem'
import { translationMarkOf, useMessageTranslation } from './MessageTranslation'
import { PersonAvatar } from './PersonAvatar'
import { albumToolbar, useMenuReport } from './albumToolbar'
import { useDisplayPreferences } from './displayPreferences'
import { formatTime } from './format'
import { replyCaption } from './replyCaption'
import { useI18n } from './useI18n'
import { type MessageActions } from './useMessageActions'
import { useIsMyAssistant } from './useMyBot'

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

function ImageAlbumView({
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
  messages: readonly Message[]
  isFirstOfGroup: boolean
  isLastOfGroup: boolean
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
  const [menuOwner, setMenuOwner] = useState<string | null>(null)
  const onAlbumMenuChange = useMenuReport(setMenuOwner, 'album')
  const first = messages[0]
  const last = messages.at(-1)
  const allActions = messages.map(message =>
    forwardingAlbum(actionsFor(message), messages)
  )
  const lastActions = allActions.at(-1)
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
      content={
        last.text ? (
          <AlbumCaption
            last={last}
            translation={translation.shown}
            onOpenProfile={onOpenProfile}
          />
        ) : null
      }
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
      beforeTime={translationMarkOf(translation)}
      reactions={last.text ? reactionChips(last, lastActions) : undefined}
      time={formatTime(last.sentAt, lang, display.clock)}
      isDense={display.density === 'compact'}
      isAllLeft={display.bubbleAlign === 'left'}
      footer={seenPlacement.footer}
      seen={seenPlacement.seen}
      status={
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

type AlbumProps = ComponentProps<typeof ImageAlbumView>

// The run of an album is grouped again at each render of the timeline.
function isSameAlbum(before: AlbumProps, after: AlbumProps): boolean {
  const { messages: old, ...rest } = before
  const { messages, ...next } = after
  return (
    old.length === messages.length &&
    old.every((message, index) => message === messages[index]) &&
    (Object.keys({ ...rest, ...next }) as (keyof typeof next)[]).every(key =>
      Object.is(rest[key], next[key])
    )
  )
}

export const ImageAlbum = memo(ImageAlbumView, isSameAlbum)
