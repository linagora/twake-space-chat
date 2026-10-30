import {
  type UseQueryResult,
  useQuery,
  useQueryClient
} from '@tanstack/react-query'
import { memo, useState, type ReactElement } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

import {
  Assistant,
  CalendarToday,
  Check,
  Comment,
  Copy,
  Dots,
  Download,
  File,
  Flag,
  History,
  Icon,
  Label,
  LabelOutlined,
  Link,
  Email,
  Pen,
  Pin,
  Reply,
  Task,
  Trash
} from '@linagora/twake-icons'
import { Button, Chip, Popover, Tooltip, Typography } from '@linagora/twake-mui'

import { openCallInTwakeSpace } from '@/app/twakeSpace'
import { type OpenQuestion } from '@/domain/assistantQuestion'
import {
  computeWaveform,
  isGif,
  isPlayableAudio,
  isViewablePdf,
  MAX_WAVEFORM_VALUE
} from '@/domain/attachment'
import { undecryptableHelpKey } from '@/domain/encryption'
import { fitPreview, formatDuration } from '@/domain/format'
import { isJumboEmoji } from '@/domain/jumboEmoji'
import { openStreetMapUrl } from '@/domain/location'
import {
  describeEmote,
  type Message,
  type MessageReader
} from '@/domain/message'
import { parsePermalink, type ParsedPermalink } from '@/domain/permalink'
import { extractLinks } from '@/domain/sharedContent'
import { AudioPlayer } from '@/ds/AudioPlayer/AudioPlayer'
import { AvatarStack } from '@/ds/AvatarStack/AvatarStack'
import { IconAction } from '@/ds/IconAction/IconAction'
import { ImagePreview } from '@/ds/ImagePreview/ImagePreview'
import { toPlainText } from '@/ds/InlineMarkdown/parseInlineMarkdown'
import { MessageBubble } from '@/ds/MessageBubble/MessageBubble'
import {
  MessageHoverReactions,
  MessageToolbar,
  MessageToolbarMenu,
  type MessageToolbarAction,
  type MessageToolbarMenuItem,
  type MessageToolbarSubmenuRow
} from '@/ds/MessageToolbar/MessageToolbar'
import { Notice } from '@/ds/Notice/Notice'
import { ReactionChips } from '@/ds/ReactionChips/ReactionChips'
import { ReadTicks } from '@/ds/ReadTicks/ReadTicks'
import { RichText } from '@/ds/RichText/RichText'
import { SeenBy, type SeenByProps } from '@/ds/SeenBy/SeenBy'
import { Stack } from '@/ds/Stack/Stack'
import { ThreadCard } from '@/ds/ThreadCard/ThreadCard'
import { VideoPreview } from '@/ds/VideoPreview/VideoPreview'
import { VoicePlayer } from '@/ds/VoicePlayer/VoicePlayer'
import { DoneAll, ExpandMore, Forward } from '@/ds/icons'

import { EmojiPickerPanel } from './EmojiPickerPanel'
import { LinkPreview } from './LinkPreview'
import { PersonAvatar } from './PersonAvatar'
import { PollMessage } from './PollMessage'
import { QuestionAnswers } from './QuestionAnswers'
import { RoomImageViewer } from './RoomImageViewer'
import { RoomPdfViewer } from './RoomPdfViewer'
import { useChatApp } from './chatAppContext'
import { useDisplayPreferences } from './displayPreferences'
import { downloadAttachment } from './downloadAttachment'
import { formatAge, formatFileSize, formatTime } from './format'
import { messageLabel, shortQuote } from './messageLabel'
import {
  chatKeys,
  contactNamesQuery,
  deviceSecurityQuery,
  roomListQuery
} from './queries'
import { readRecentEmojis, rememberEmoji } from './recentEmojis'
import { useSendTiming } from './sendTiming'
import { useAttachmentPreview } from './useAttachmentPreview'
import { useAutoplay } from './useAutoplay'
import { useI18n } from './useI18n'
import { type MessageActions } from './useMessageActions'
import { useIsMyAssistant } from './useMyBot'
import { useStillFrame } from './useStillFrame'

export const AVATAR_SIZE = 32

/** The largest side of an image in the timeline, in pixels. */
const PREVIEW_SIDE = 320

/** The quick row of the message menu (mockup 4): fixed. */
const QUICK_REACTIONS = ['❤️', '👍', '👎', '😂', '😮', '😢']

/** The bars of a voice message: 40, flat when the sender gave none. */
const VOICE_BARS = 40
const voiceBars = (waveform: readonly number[]): number[] =>
  waveform.length === 0
    ? new Array<number>(VOICE_BARS).fill(0)
    : computeWaveform(Float32Array.from(waveform), VOICE_BARS).map(
        value => value / MAX_WAVEFORM_VALUE
      )

export function MessageToolbarFor({
  roomId,
  messageId,
  actions,
  onStartThread,
  onOpenProfile
}: {
  roomId: string
  messageId: string
  actions: MessageActions
  /** A message with no thread yet, in a room the user may post in. */
  onStartThread?: () => void
  onOpenProfile?: (userId: string, source: 'author') => void
}): ReactElement {
  const { t, lang } = useI18n()
  const display = useDisplayPreferences()
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null)
  const [moreAnchor, setMoreAnchor] = useState<HTMLElement | null>(null)
  // Where a right click opened the menu: under the pointer (D234)
  const [point, setPoint] = useState<{ top: number; left: number } | null>(null)
  // Who has read it, asked once the menu is open (D-seen)
  const { data: readers = [] } = useMessageReaders(
    roomId,
    messageId,
    moreAnchor !== null || point !== null
  )
  const seen: MessageToolbarMenuItem[] =
    readers.length > 0
      ? [
          {
            label: t('chat.seen', { smart_count: readers.length }),
            icon: <Icon icon={DoneAll} size={16} />,
            onClick: () => undefined,
            'data-testid': 'message-seen',
            submenu: {
              label: t('chat.seenBy'),
              trailing: (
                <AvatarStack>
                  {readers.slice(0, 3).map(reader => (
                    <PersonAvatar
                      key={reader.userId}
                      name={reader.name}
                      mxcUrl={reader.avatarUrl}
                      size={16}
                    />
                  ))}
                </AvatarStack>
              ),
              rows: readerRows(
                readers,
                time => formatTime(time, lang, display.clock),
                onOpenProfile
              )
            }
          }
        ]
      : []
  const item = (
    label: string,
    icon: typeof Pen,
    testId: string,
    onClick: (() => void) | undefined,
    extra: { isDestructive?: boolean } = {}
  ): MessageToolbarMenuItem[] =>
    onClick
      ? [
          {
            label,
            icon: <Icon icon={icon} size={16} />,
            'data-testid': testId,
            onClick,
            ...extra
          }
        ]
      : []
  // What the assistant can do with the message (D201): in the menu, its
  // placement is to discuss (D234)
  const ask = actions.onAskAssistant
  const assistantItems: MessageToolbarMenuItem[] = ask
    ? [
        ...item(
          t('chat.askAssistant'),
          Assistant,
          'message-ask-assistant',
          ask
        ),
        ...item(t('chat.assistantEmail'), Email, 'assistant-email', () => {
          ask('email')
        }),
        ...item(t('chat.assistantTask'), Task, 'assistant-task', () => {
          ask('task')
        }),
        ...item(
          t('chat.assistantMeeting'),
          CalendarToday,
          'assistant-meeting',
          () => {
            ask('meeting')
          }
        )
      ]
    : []

  // What happens in the chat first, then the assistant, then the message
  // itself, what takes it away last (design review V3, item 4)
  const sections: MessageToolbarMenuItem[][] = [
    [
      ...item(t('chat.reply'), Reply, 'message-reply', actions.onReply),
      ...item(t('chat.copyMessage'), Copy, 'message-copy', actions.onCopy),
      ...item(
        actions.pin?.isPinned ? t('chat.unpin') : t('chat.pin'),
        Pin,
        'message-pin',
        actions.pin?.onToggle
      ),
      ...item(t('chat.forward'), Forward, 'message-forward', actions.onForward),
      ...item(
        t('chat.downloadFile'),
        Download,
        'message-download',
        actions.onDownload
      ),
      ...item(t('chat.select'), Check, 'message-select', actions.onSelect)
    ],
    [
      ...item(
        t('chat.startThread'),
        Comment,
        'message-start-thread',
        onStartThread
      ),
      ...item(t('chat.edit'), Pen, 'message-edit', actions.onEdit)
    ],
    assistantItems,
    [
      ...item(
        t('chat.copyLink'),
        Link,
        'message-copy-link',
        actions.onCopyLink
      ),
      ...item(
        actions.save.isSaved ? t('chat.unsave') : t('chat.save'),
        actions.save.isSaved ? LabelOutlined : Label,
        'message-save',
        actions.save.onToggle
      ),
      ...item(
        t('chat.versions'),
        History,
        'message-versions-open',
        actions.onShowVersions
      )
    ],
    seen,
    [
      ...item(t('chat.report'), Flag, 'message-report', actions.onReport),
      ...item(t('chat.delete'), Trash, 'message-delete', actions.onDelete, {
        isDestructive: true
      })
    ]
  ]
  const more = sections
    .filter(section => section.length > 0)
    .flatMap((section, index) =>
      section.map((entry, at) => ({
        ...entry,
        startsSection: index > 0 && at === 0
      }))
    )

  const recent = readRecentEmojis()
  const react = (emoji: string): void => {
    rememberEmoji(emoji)
    actions.onReact(emoji)
  }
  // An action of the menu closes it first
  const closing =
    (run: () => void): (() => void) =>
    () => {
      setMoreAnchor(null)
      // A right click opened it at the pointer: that point keeps it open
      setPoint(null)
      run()
    }
  // The quick reactions, then a chevron for the whole picker (mockup 4)
  // The fixed list, not the recent ones (D234)
  const quick: MessageToolbarAction[] = QUICK_REACTIONS.map(emoji => ({
    label: t('chat.react', { emoji }),
    icon: emoji,
    onClick: closing(() => {
      react(emoji)
    })
  }))
  const moreReactions = (
    testId: string,
    onClick: MessageToolbarAction['onClick']
  ): MessageToolbarAction => ({
    label: t('chat.moreReactions'),
    icon: <Icon icon={ExpandMore} size={16} />,
    'data-testid': testId,
    onClick
  })
  const toolbarActions = [
    ...quick,
    // The picker takes the place of the menu, under the same « … »
    moreReactions('more-reactions', () => {
      setMenuAnchor(moreAnchor)
      setMoreAnchor(null)
      setPoint(null)
    })
  ]
  // The same row on hover, above the top right of the message, its chevron
  // opening the picker on itself; hidden while the menu that holds it is open
  const hoverReactions = [
    ...quick,
    moreReactions('hover-more-reactions', anchor => {
      setMenuAnchor(anchor)
    })
  ]

  return (
    <>
      {moreAnchor === null ? (
        <MessageHoverReactions
          label={t('chat.quickReactions')}
          actions={hoverReactions}
        />
      ) : null}
      {/* Beside the bubble on hover: reply, then « … » which holds the
          rest, the assistant too (D234) */}
      {actions.onReply ? (
        <IconAction
          size="small"
          label={t('chat.reply')}
          data-testid="message-reply-quick"
          onClick={actions.onReply}
        >
          <Icon icon={Reply} size={16} />
        </IconAction>
      ) : null}
      <IconAction
        size="small"
        label={t('chat.actions')}
        data-testid="message-more"
        aria-haspopup="menu"
        aria-expanded={moreAnchor !== null || menuAnchor !== null}
        onClick={event => {
          setPoint(null)
          setMoreAnchor(event.currentTarget)
        }}
        // A right click on the message is sent here by the bubble
        onContextMenu={event => {
          event.preventDefault()
          event.stopPropagation()
          setPoint({ top: event.clientY, left: event.clientX })
          setMoreAnchor(event.currentTarget)
        }}
      >
        <Icon icon={Dots} size={16} />
      </IconAction>
      <MessageToolbarMenu
        label={t('chat.actions')}
        anchor={moreAnchor}
        point={point}
        header={
          <MessageToolbar label={t('chat.actions')} actions={toolbarActions} />
        }
        items={more}
        onClose={() => {
          setMoreAnchor(null)
          setPoint(null)
        }}
      />
      <Popover
        anchorEl={menuAnchor}
        open={menuAnchor !== null}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        onClose={() => {
          setMenuAnchor(null)
        }}
        slotProps={{
          transition: {
            // The search field has the keyboard once the popover has entered
            onEntered: (element: HTMLElement) => {
              element.querySelector('input')?.focus()
            }
          }
        }}
      >
        <EmojiPickerPanel
          label={t('chat.moreReactions')}
          recent={recent}
          labelFor={emoji => t('chat.react', { emoji })}
          onPick={emoji => {
            setMenuAnchor(null)
            react(emoji)
          }}
        />
      </Popover>
    </>
  )
}

function useMessageReaders(
  roomId: string,
  messageId: string,
  enabled: boolean
): UseQueryResult<MessageReader[]> {
  const { app, accountKey } = useChatApp()
  return useQuery({
    queryKey: chatKeys.messageReaders(accountKey, roomId, messageId),
    queryFn: () =>
      app.messages.fetchMessageReaders(roomId, messageId, 'pointer'),
    enabled
  })
}

function readerRows(
  readers: readonly MessageReader[],
  formatReadAt: (time: number) => string,
  onOpenProfile?: (userId: string, source: 'author') => void
): MessageToolbarSubmenuRow[] {
  return readers.map(reader => ({
    key: reader.userId,
    label: reader.name,
    secondary: reader.readAt === null ? undefined : formatReadAt(reader.readAt),
    avatar: (
      <PersonAvatar name={reader.name} mxcUrl={reader.avatarUrl} size={24} />
    ),
    onClick: () => {
      onOpenProfile?.(reader.userId, 'author')
    }
  }))
}

/**
 * Who stopped reading at this message, in the style chosen (D470); a press
 * lists everyone who read it, with the time, when the user asked for it in
 * the settings (D501), else the « Seen » submenu of the message does (D486).
 */
export function MessageSeenBy({
  roomId,
  messageId,
  readers,
  isOwn,
  onOpenProfile
}: {
  roomId: string
  messageId: string
  readers: readonly MessageReader[]
  isOwn: boolean
  onOpenProfile?: (userId: string, source: 'author') => void
}): ReactElement | null {
  const display = useDisplayPreferences()
  if (display.seenStyle === 'ticks' || readers.length === 0) return null
  return (
    <SeenByLine
      variant={display.seenStyle}
      roomId={roomId}
      messageId={messageId}
      readers={readers}
      isOwn={isOwn}
      onOpenProfile={onOpenProfile}
    />
  )
}

// Apart from MessageSeenBy so that a message nobody stopped at holds no query
function SeenByLine({
  variant,
  roomId,
  messageId,
  readers,
  isOwn,
  onOpenProfile
}: {
  variant: SeenByProps['variant']
  roomId: string
  messageId: string
  readers: readonly MessageReader[]
  isOwn: boolean
  onOpenProfile?: (userId: string, source: 'author') => void
}): ReactElement {
  const { t, lang } = useI18n()
  const display = useDisplayPreferences()
  const [isOpen, setIsOpen] = useState(false)
  // Those who stopped here stand in while the full list loads
  const { data: allReaders = readers } = useMessageReaders(
    roomId,
    messageId,
    isOpen
  )
  const names = readers.map(reader => reader.name)
  return (
    <SeenBy
      variant={variant}
      label={
        names.length <= 3
          ? t('chat.seenByNames', {
              names: new Intl.ListFormat(lang).format(names)
            })
          : t('chat.seenByMore', {
              names: names.slice(0, 2).join(', '),
              smart_count: names.length - 2
            })
      }
      avatars={readers.map(reader => (
        <PersonAvatar
          key={reader.userId}
          name={reader.name}
          mxcUrl={reader.avatarUrl}
          size={16}
        />
      ))}
      isEnd={isOwn && display.bubbleAlign !== 'left'}
      list={
        display.seenListOnClick
          ? {
              label: t('chat.seenBy'),
              rows: readerRows(
                allReaders,
                time => formatTime(time, lang, display.clock),
                onOpenProfile
              ),
              // Closed, the query leaves the refetch of each sync, which
              // would also count as an opening (`message_readers_opened`)
              onOpenChange: setIsOpen
            }
          : undefined
      }
    />
  )
}

function MessageItemView({
  roomId,
  message,
  gifsOff = false,
  isFirstOfGroup,
  isLastOfGroup,
  onOpenThread,
  onOpenProfile,
  isHighlighted = false,
  actions,
  selection,
  question
}: {
  roomId: string
  message: Message
  /** The owner of the room turned its GIFs off (D146): read by the run. */
  gifsOff?: boolean
  isFirstOfGroup: boolean
  isLastOfGroup: boolean
  /** The open yes/no question this message asks: answered from buttons. */
  question?: OpenQuestion | null
  /** Absent inside a thread: its messages carry no thread card. */
  onOpenThread?: (threadId: string) => void
  actions?: MessageActions
  /** The message a link points to. */
  isHighlighted?: boolean
  /** Selection mode, for a message that can be ticked. */
  selection?: { isChecked: boolean; onToggle: (isRange: boolean) => void }
  /** Opens the profile of a person: the author, or someone mentioned. */
  onOpenProfile?: (userId: string, source: 'author' | 'mention') => void
}): ReactElement {
  // The words searched, marked in the message the search opened (`?q=`)
  const [searchParams] = useSearchParams()
  const highlight = isHighlighted ? (searchParams.get('q') ?? '') : ''
  const assistant = useIsMyAssistant()
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const { data: contactNames } = useQuery(contactNamesQuery(app, accountKey))
  // Asked for an unreadable message only: the help depends on the device
  const { data: security } = useQuery({
    ...deviceSecurityQuery(app, accountKey),
    enabled: message.undecryptable !== null
  })
  const listedRoom = rooms?.find(entry => entry.room.id === roomId)?.room
  const isEncryptedRoom = listedRoom?.isEncrypted === true
  // A link by alias opens a room of the list; an unknown one opens its
  // preview, to join it
  const parseLink = (href: string): ParsedPermalink | null => {
    const link = parsePermalink(href, window.location.origin)
    if (link?.kind !== 'room' || !link.roomId.startsWith('#')) return link
    const room = queryClient
      .getQueryData(roomListQuery(app, accountKey).queryKey)
      ?.find(entry => entry.room.alias === link.roomId)?.room
    return room ? { ...link, roomId: room.id } : link
  }
  const navigate = useNavigate()
  const [, setSearchParams] = useSearchParams()
  const display = useDisplayPreferences()
  const { thread, replyTo } = message
  // The call notice is drawn from its own time, in the zone and clock of the
  // reader; an action (`/me`) as « * alice waves »
  const shown = message.isCallThreadRoot
    ? {
        text: t('call.threadRoot', {
          time: formatTime(message.sentAt, lang, display.clock)
        }),
        html: null
      }
    : message.isEmote
      ? {
          text: describeEmote(message.senderName, message.text),
          html:
            message.html &&
            describeEmote(
              message.senderName.replace(
                /[&<>]/g,
                c => `&#${String(c.charCodeAt(0))};`
              ),
              message.html
            )
        }
      : { text: message.text, html: message.html }
  const previewHref = extractLinks(shown.text).find(
    href => !href.startsWith('https://matrix.to/') && parseLink(href) === null
  )
  // A GIF of a room that has them off (D146): a notice, never downloaded
  const isHiddenGif =
    gifsOff && message.attachment !== null && isGif(message.attachment)
  const attachment = isHiddenGif ? null : message.attachment
  const preview = useAttachmentPreview(roomId, message.id, attachment)
  const [isViewerOpen, setIsViewerOpen] = useState(false)
  // A PDF opens in the viewer where the browser shows one, else downloads
  const isPdf =
    attachment !== null && isViewablePdf(attachment, navigator.pdfViewerEnabled)
  // A video the browser cannot decode shows as the file to download
  const [isVideoBroken, setIsVideoBroken] = useState(false)
  const isAutoplay = useAutoplay()
  const still = useStillFrame(
    preview ?? null,
    !isAutoplay && attachment?.mimeType === 'image/gif'
  )

  const download = async (): Promise<void> => {
    if (attachment) {
      await downloadAttachment(app, roomId, message.id, attachment)
    }
  }

  useSendTiming(message)
  const time = formatTime(message.sentAt, lang, display.clock)
  const label = messageLabel({
    author: message.senderName,
    body: message.undecryptable
      ? t('chat.undecryptable')
      : message.notice
        ? t(`chat.notice.${message.notice}`)
        : [
            ...(attachment && attachment.name !== shown.text
              ? [attachment.name]
              : []),
            toPlainText(shown.text)
          ]
            .filter(Boolean)
            .join(', '),
    time,
    status:
      message.isOwn && message.sendStatus === 'sent'
        ? t(message.isReadByOthers ? 'chat.read' : 'chat.sent')
        : null,
    quote: replyTo
      ? t('chat.quotedMessage', {
          name: replyTo.senderName ?? '',
          text: shortQuote(
            toPlainText(replyTo.text) ||
              t(
                replyTo.isDeleted
                  ? 'chat.notice.deleted'
                  : 'chat.quoteUnavailable'
              )
          )
        })
      : null
  })

  return (
    <MessageBubble
      data-testid="message"
      label={label}
      footer={
        <MessageSeenBy
          roomId={roomId}
          messageId={message.id}
          readers={message.lastReadBy ?? []}
          isOwn={message.isOwn}
          onOpenProfile={onOpenProfile}
        />
      }
      isOwn={message.isOwn}
      isFirstOfGroup={isFirstOfGroup}
      isLastOfGroup={isLastOfGroup}
      isHideAuthor={listedRoom?.kind === 'direct'}
      author={message.senderName}
      anchorId={`message-${message.id}`}
      isHighlighted={isHighlighted}
      selection={selection}
      onAuthorClick={
        onOpenProfile
          ? () => {
              onOpenProfile(message.senderId, 'author')
            }
          : undefined
      }
      authorLabel={t('profile.open', { name: message.senderName })}
      botLabel={message.isFromBot ? t('profile.bot') : null}
      avatar={
        <PersonAvatar
          name={message.senderName}
          mxcUrl={message.senderAvatarUrl}
          size={AVATAR_SIZE}
          isAssistant={assistant.isUser(message.senderId)}
          // In a group only: a direct message has it in its header
          presenceOf={listedRoom?.kind === 'direct' ? null : message.senderId}
        />
      }
      content={
        // A poll draws its question in its card
        message.undecryptable || message.notice || message.poll ? null : (
          <>
            <RichText
              html={shown.html}
              everyone={message.mentionsRoom === true}
              text={shown.text}
              highlight={highlight}
              onWebLinkClick={href => openCallInTwakeSpace(href, app.meetUrl)}
              parseLink={parseLink}
              personName={userId => contactNames?.get(userId)}
              phone={{
                callLabel: number => t('chat.phoneCall', { number }),
                copyLabel: t('chat.phoneCopy'),
                onAction: action => {
                  app.tracking.trackUiAction({
                    name: 'phone_number_used',
                    roomId,
                    action,
                    input: 'pointer'
                  })
                }
              }}
              onUserLinkClick={
                onOpenProfile
                  ? userId => {
                      onOpenProfile(userId, 'mention')
                    }
                  : undefined
              }
              onRoomLinkClick={(roomId, eventId) => {
                void navigate(
                  `/rooms/${encodeURIComponent(roomId)}` +
                    (eventId ? `?event=${encodeURIComponent(eventId)}` : '')
                )
              }}
            />
            {/* The first web link, previewed as in the links of the info
              (#568); an encrypted room never asks the homeserver (D211) */}
            {previewHref && !isEncryptedRoom ? (
              <LinkPreview roomId={roomId} href={previewHref} />
            ) : null}
          </>
        )
      }
      quote={
        replyTo
          ? {
              author: replyTo.senderName ?? '',
              text:
                replyTo.text ||
                t(
                  replyTo.isDeleted
                    ? 'chat.notice.deleted'
                    : 'chat.quoteUnavailable'
                ),
              // Goes to the message answered, loading older history if needed
              onClick: () => {
                setSearchParams(params => {
                  params.set('event', replyTo.messageId)
                  return params
                })
                app.tracking.trackUiAction({
                  name: 'quoted_message_opened',
                  roomId,
                  input: 'pointer'
                })
              }
            }
          : null
      }
      editedLabel={message.isEdited ? t('chat.edited') : null}
      // A message not on the server yet takes no action but its own
      toolbar={
        // A deleted message takes no action
        actions &&
        !selection &&
        message.sendStatus === 'sent' &&
        message.notice !== 'deleted' ? (
          <MessageToolbarFor
            roomId={roomId}
            messageId={message.id}
            actions={actions}
            onOpenProfile={onOpenProfile}
            onStartThread={
              // A thread starts where one may answer, and opens from its
              // card once it has replies
              onOpenThread &&
              actions.onReply &&
              !thread &&
              !message.undecryptable
                ? () => {
                    onOpenThread(message.id)
                  }
                : undefined
            }
          />
        ) : null
      }
      isPinned={actions?.isPinned}
      pinnedLabel={t('chat.pinned')}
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
        ) : null
      }
      time={time}
      isDense={display.density === 'compact'}
      isAllLeft={display.bubbleAlign === 'left'}
      jumboEmoji={
        !message.attachment &&
        !message.location &&
        !message.poll &&
        !message.notice &&
        !message.undecryptable &&
        !message.isEmote &&
        !message.question &&
        isJumboEmoji(shown.text)
      }
      status={
        message.sendStatus === 'sending' ? (
          <span data-testid="message-sending">
            <ReadTicks isRead={false} isSending label={t('chat.sending')} />
          </span>
        ) : message.isOwn && message.sendStatus === 'sent' ? (
          // The ticks of the room list too: one sent, two read
          <ReadTicks
            isRead={message.isReadByOthers}
            label={t(message.isReadByOthers ? 'chat.read' : 'chat.sent')}
          />
        ) : null
      }
    >
      {message.sendStatus === 'failed' && actions ? (
        <Stack
          direction="row"
          align="center"
          gap={1}
          data-testid="message-failed"
        >
          <Typography variant="caption" color="error" role="alert">
            {t('chat.notSent')}
          </Typography>
          <Button size="small" onClick={actions.onRetry}>
            {t('common.retry')}
          </Button>
          <Button size="small" color="error" onClick={actions.onDiscard}>
            {t('chat.discard')}
          </Button>
        </Stack>
      ) : null}
      {message.undecryptable ? (
        <Notice
          title={t('chat.undecryptable')}
          help={t(
            undecryptableHelpKey(
              message.undecryptable,
              security?.isDeviceVerified === true
            )
          )}
          testId="undecryptable"
        />
      ) : null}
      {message.notice ? (
        <Notice
          title={t(`chat.notice.${message.notice}`)}
          testId={`notice-${message.notice}`}
        />
      ) : null}
      {message.location ? (
        <Button
          size="small"
          component="a"
          href={openStreetMapUrl(message.location)}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="message-location"
        >
          {t('chat.openInOpenStreetMap')}
        </Button>
      ) : null}
      {message.poll ? (
        <PollMessage
          roomId={roomId}
          messageId={message.id}
          poll={message.poll}
          isSent={message.sendStatus === 'sent'}
        />
      ) : null}
      {question ? (
        <QuestionAnswers roomId={roomId} question={question} />
      ) : null}
      {isHiddenGif ? (
        <Notice title={t('chat.gifHidden')} testId="gif-hidden" />
      ) : null}
      {attachment?.voice && preview !== null ? (
        <VoicePlayer
          src={preview ?? null}
          duration={attachment.duration ?? 0}
          bars={voiceBars(attachment.voice.waveform)}
          playLabel={t('voice.play')}
          pauseLabel={t('voice.pause')}
          positionLabel={t('voice.position')}
          formatTime={formatDuration}
          onPlay={() => {
            app.tracking.trackUiAction({
              name: 'voice_message_played',
              roomId,
              input: 'pointer'
            })
          }}
        />
      ) : attachment && preview !== null && isPlayableAudio(attachment) ? (
        <AudioPlayer
          src={preview ?? null}
          duration={attachment.duration ?? 0}
          playLabel={t('audio.play', { name: attachment.name })}
          pauseLabel={t('audio.pause')}
          positionLabel={t('audio.position')}
          speedLabel={t('audio.speed')}
          downloadLabel={t('chat.download', { name: attachment.name })}
          formatTime={formatDuration}
          onPlay={() => {
            app.tracking.trackUiAction({
              name: 'audio_played',
              roomId,
              input: 'pointer'
            })
          }}
          onDownload={() => {
            void download()
          }}
        />
      ) : attachment &&
        preview !== null &&
        attachment.kind === 'video' &&
        !isVideoBroken ? (
        <VideoPreview
          src={preview ?? null}
          {...fitPreview(attachment.dimensions, PREVIEW_SIDE, 16 / 9)}
          label={t('chat.video', { name: attachment.name })}
          onError={() => {
            setIsVideoBroken(true)
          }}
          labels={{
            compact: t('chat.videoPlayer.compact'),
            expand: t('chat.videoPlayer.expand'),
            fullscreen: t('chat.videoPlayer.fullscreen'),
            back: t('chat.videoPlayer.back')
          }}
          durationLabel={
            attachment.duration === null
              ? null
              : formatDuration(attachment.duration)
          }
        />
      ) : attachment && preview !== null && !isVideoBroken ? (
        <ImagePreview
          src={still}
          alt={message.text || attachment.name}
          {...fitPreview(attachment.dimensions, PREVIEW_SIDE)}
          label={t('chat.openImage', { name: attachment.name })}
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
      ) : attachment ? (
        <Tooltip
          title={t(isPdf ? 'chat.openImage' : 'chat.download', {
            name: attachment.name
          })}
          describeChild
        >
          <Chip
            icon={<Icon icon={isPdf ? File : Download} size={14} />}
            label={
              attachment.size === null
                ? attachment.name
                : `${attachment.name} · ${formatFileSize(attachment.size, lang)}`
            }
            onClick={() => {
              if (!isPdf) {
                void download()
                return
              }
              setIsViewerOpen(true)
              app.tracking.trackUiAction({
                name: 'attachment_viewed',
                roomId,
                input: 'pointer'
              })
            }}
          />
        </Tooltip>
      ) : null}
      {attachment && isPdf && isViewerOpen ? (
        <RoomPdfViewer
          roomId={roomId}
          messageId={message.id}
          attachment={attachment}
          onClose={() => {
            setIsViewerOpen(false)
          }}
        />
      ) : null}
      {attachment && preview && isViewerOpen ? (
        <RoomImageViewer
          roomId={roomId}
          start={{ messageId: message.id, attachment }}
          alt={message.text || attachment.name}
          onClose={() => {
            setIsViewerOpen(false)
          }}
        />
      ) : null}
      {thread && onOpenThread ? (
        <ThreadCard
          data-testid="thread-card"
          countLabel={t('chat.messageCount', {
            smart_count: thread.replyCount
          })}
          lastAuthor={thread.lastReply?.senderName ?? null}
          lastText={thread.lastReply?.text ?? null}
          lastWhen={
            thread.lastReply
              ? formatAge(thread.lastReply.sentAt, Date.now(), lang)
              : null
          }
          isUnread={thread.unread.unreadCount > 0}
          unreadLabel={t('rooms.unread', {
            smart_count: thread.unread.unreadCount
          })}
          onClick={() => {
            onOpenThread(thread.threadId)
          }}
        />
      ) : null}
    </MessageBubble>
  )
}

/**
 * Memoised: a page of history adds thirty messages, the hundreds already
 * there must not render again. The query keeps the identity of an unchanged
 * message (structural sharing), and `actions` is cached per message.
 */
export const MessageItem = memo(MessageItemView)
