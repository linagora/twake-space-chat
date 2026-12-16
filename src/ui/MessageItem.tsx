import { type UseQueryResult, useQuery } from '@tanstack/react-query'
import {
  isValidElement,
  memo,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactElement,
  type ReactNode
} from 'react'
import { useNavigate, useSearchParams } from 'react-router'

import {
  CalendarToday,
  Check,
  Copy,
  Dots,
  Flag,
  Forbidden,
  Globe,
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
import { Button, Typography } from '@linagora/twake-mui'

import { openCallInTwakeSpace } from '@/app/twakeSpace'
import { type OpenQuestion } from '@/domain/assistantQuestion'
import {
  computeWaveform,
  isGif,
  isPlayableAudio,
  isViewablePdf,
  MAX_WAVEFORM_VALUE
} from '@/domain/attachment'
import { type AssistantTask } from '@/domain/bot'
import { driveShareLinksOf } from '@/domain/driveShare'
import { undecryptableHelpKey } from '@/domain/encryption'
import { fitPreview, formatDuration } from '@/domain/format'
import { isJumboEmoji } from '@/domain/jumboEmoji'
import { openStreetMapUrl } from '@/domain/location'
import { EVERYONE_MENTION } from '@/domain/mention'
import {
  bareEmoji,
  describeEmote,
  type Message,
  type MessageReader,
  type Reaction
} from '@/domain/message'
import { TRANSLATE_PROMPTS, type ScribePrompt } from '@/domain/scribe'
import { extractLinks } from '@/domain/sharedContent'
import { taskLinksOf } from '@/domain/task'
import { TILE } from '@/ds/AlbumGrid/AlbumGrid'
import { AssistantIcon } from '@/ds/AssistantIcon/AssistantIcon'
import { AudioPlayer } from '@/ds/AudioPlayer/AudioPlayer'
import { AvatarStack } from '@/ds/AvatarStack/AvatarStack'
import { useShort } from '@/ds/Density/Density'
import { FileChip } from '@/ds/FileChip/FileChip'
import { fileTypeIcon } from '@/ds/FileChip/fileTypeIcon'
import { IconAction } from '@/ds/IconAction/IconAction'
import { ImagePreview } from '@/ds/ImagePreview/ImagePreview'
import { toPlainText } from '@/ds/InlineMarkdown/parseInlineMarkdown'
import { IdleToolbar } from '@/ds/MessageBubble/IdleToolbar'
import { MessageBubble } from '@/ds/MessageBubble/MessageBubble'
import { useHoldEngaged } from '@/ds/MessageBubble/useLazyToolbar'
import {
  type HoverAlign,
  MessageHoverReactions,
  MessageToolbar,
  MessageToolbarMenu,
  type MessageToolbarAction,
  type MessageToolbarMenuItem
} from '@/ds/MessageToolbar/MessageToolbar'
import { type MessageToolbarSubmenuRow } from '@/ds/MessageToolbar/Submenu'
import { Notice } from '@/ds/Notice/Notice'
import { PrimaryIcon } from '@/ds/PrimaryIcon/PrimaryIcon'
import { ReadTicks } from '@/ds/ReadTicks/ReadTicks'
import { RichText } from '@/ds/RichText/RichText'
import { SeenBy } from '@/ds/SeenBy/SeenBy'
import { Stack } from '@/ds/Stack/Stack'
import { VideoPreview } from '@/ds/VideoPreview/VideoPreview'
import { VoicePlayer } from '@/ds/VoicePlayer/VoicePlayer'
import {
  DoneAll,
  ExpandMore,
  Forward,
  Smiley,
  TasksApp,
  ThreadFramed
} from '@/ds/icons'
import { useOpenedOnce } from '@/ds/useOpenedOnce'
import { useLongPressAround } from '@/ds/watchLongPress'

import { CallMessage } from './CallMessage'
import { DriveFileCards } from './DriveFileCards'
import { LinkPreview } from './LinkPreview'
import { findMessageLink, LinkedMessage } from './LinkedMessage'
import { findRoomLink, LinkedRoom } from './LinkedRoom'
import { useMessageEmails } from './MailCompose'
import { notifyMessageFailed } from './MessageDialogs'
import { MessageReactions } from './MessageReactions'
import { MessageThreadCard } from './MessageThreadCard'
import {
  TranslatedText,
  TranslationMark,
  useMessageTranslation
} from './MessageTranslation'
import { PersonAvatar } from './PersonAvatar'
import { PollMessage } from './PollMessage'
import { QuestionAnswers } from './QuestionAnswers'
import { ReactionPickerPopover } from './ReactionPickerPopover'
import { StatusEmoji } from './StatusEmoji'
import { TaskCards } from './TaskCards'
import { useChatApp } from './chatAppContext'
import { useDisplayPreferences } from './displayPreferences'
import { downloadAttachment } from './downloadAttachment'
import { formatFileSize, formatTime } from './format'
import { MeetingMessage, RoomImageViewer, RoomPdfViewer } from './lazyPanels'
import { messageLabel, shortQuote } from './messageLabel'
import { downloadItems, webLinkItems } from './messageMenuItems'
import { moveToThreadItems, useMoveToThread } from './moveToThreadItem'
import {
  chatKeys,
  contactNamesQuery,
  deviceSecurityQuery,
  roomListQuery
} from './queries'
import { rememberEmoji } from './recentEmojis'
import { replyCaption } from './replyCaption'
import { useSendTiming } from './sendTiming'
import { showToast } from './toasts'
import { useSmallPreview, useVideoPoster } from './useAttachmentPreview'
import { useAutoplay } from './useAutoplay'
import { type Translate, useI18n } from './useI18n'
import { type MessageActions } from './useMessageActions'
import { useIsMyAssistant } from './useMyBot'
import { useParseLink } from './useParseLink'
import { useStillFrame } from './useStillFrame'
import { useSummariseThreadItem } from './useSummariseThreadItem'

export const AVATAR_SIZE = 32

/** The largest side of an image in the timeline, in pixels. */
const PREVIEW_SIDE = 320
/** A message shows no more cards than this: it is written by anyone. */
const MAX_LINK_PREVIEWS = 3

/** The quick row of the message menu (mockup 4): fixed. */
const QUICK_REACTIONS = ['💜', '👍', '👎', '😂', '😮', '😢']

/** The emojis the user gave, whatever their spelling (U+FE0F). */
const ownEmojis = (reactions: readonly Reaction[] = []): Set<string> =>
  new Set(
    reactions
      .filter(reaction => reaction.ownReactionId !== null)
      .map(reaction => bareEmoji(reaction.key))
  )

/** The bars of a voice message: 40, flat when the sender gave none. */
const VOICE_BARS = 40
/** « 00:05 »: the clock of a voice bubble (the audio player keeps formatDuration). */
const voiceClock = (milliseconds: number): string => {
  const total = Math.max(0, Math.round(milliseconds / 1000))
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`
}
const voiceBars = (waveform: readonly number[]): number[] =>
  waveform.length === 0
    ? new Array<number>(VOICE_BARS).fill(0)
    : computeWaveform(Float32Array.from(waveform), VOICE_BARS).map(
        value => value / MAX_WAVEFORM_VALUE
      )

/**
 * What a bubble needs of its room. The selection is a small stable object: a
 * message in another room redraws no bubble of this one.
 */
function useRoomFacts(roomId: string): {
  isDirect: boolean
  isEncrypted: boolean
} {
  const { app, accountKey } = useChatApp()
  return (
    useQuery({
      ...roomListQuery(app, accountKey),
      select: rooms => {
        const room = rooms.find(entry => entry.room.id === roomId)?.room
        return {
          isDirect: room?.kind === 'direct',
          isEncrypted: room?.isEncrypted === true
        }
      }
    }).data ?? { isDirect: false, isEncrypted: false }
  )
}

/**
 * « Translate with Scribe » (the product is named, D826) and its languages,
 * those of the Scribe (D53): a language picked shows the message translated
 * in its bubble, for the reader alone. Nothing without `onTranslate`.
 */
function translateItems(
  t: Translate,
  onTranslate: ((prompt: ScribePrompt) => void) | undefined
): MessageToolbarMenuItem[] {
  if (!onTranslate) return []
  return [
    {
      label: t('scribe.translateWith'),
      icon: <Icon icon={Globe} size={16} />,
      'data-testid': 'message-translate',
      onClick: () => undefined,
      submenu: {
        label: t('scribe.translateWith'),
        rows: TRANSLATE_PROMPTS.map(prompt => ({
          key: prompt,
          label: t(`scribe.option.${prompt}`),
          'data-testid': `message-${prompt}`,
          onClick: () => {
            onTranslate(prompt)
          }
        }))
      }
    }
  ]
}

/**
 * The one « AI » item of the menu of a message (D903): its submenu holds the
 * AI actions offered (Translate with Scribe and its languages, the assistant),
 * each with its icon in the primary blue. Nothing when none is offered.
 */
function aiItem(
  t: Translate,
  entries: readonly MessageToolbarMenuItem[]
): MessageToolbarMenuItem[] {
  if (entries.length === 0) return []
  return [
    {
      label: t('chat.aiSection'),
      icon: (
        <PrimaryIcon>
          <AssistantIcon size={16} />
        </PrimaryIcon>
      ),
      'data-testid': 'message-ai',
      onClick: () => undefined,
      submenu: {
        label: t('chat.aiSection'),
        rows: entries.map(entry => ({
          key: entry['data-testid'] ?? entry.label,
          label: entry.label,
          avatar: <PrimaryIcon>{entry.icon}</PrimaryIcon>,
          'data-testid': entry['data-testid'],
          onClick: entry.onClick,
          submenu: entry.submenu
        }))
      }
    }
  ]
}

/**
 * What the encryption did not vouch for in a message (issue #1448), shown in
 * its bubble and said right after its author; own messages too, since
 * another device of the user may have sent it. Null when it vouched for it.
 */
function shieldLabelOf(message: Message, t: Translate): string | null {
  return message.shield ? t(`chat.shield.${message.shield}`) : null
}

/** Whether a message sits on the right of the pane: own messages, unless the
 * user keeps every bubble on the left. Drives the seen line and the hover row. */
export function isOnRight(isOwn: boolean, bubbleAlign: string): boolean {
  return isOwn && bubbleAlign !== 'left'
}

type ToolbarProps = Omit<
  ComponentProps<typeof MessageToolbarForBody>,
  'extraAiEntries'
> & {
  /** The thread the message carries: offers « Summarise the thread » in « AI ». */
  threadId?: string
}

/**
 * The toolbar and menu of a message. Only a message with a thread reads the
 * assistant offer (and the router), through `SummarisingToolbar`.
 */
export function MessageToolbarFor({
  threadId,
  ...props
}: ToolbarProps): ReactElement {
  return threadId === undefined ? (
    <MessageToolbarForBody {...props} />
  ) : (
    <SummarisingToolbar {...props} threadId={threadId} />
  )
}

function SummarisingToolbar({
  threadId,
  ...props
}: ToolbarProps & { threadId: string }): ReactElement {
  const extraAiEntries = useSummariseThreadItem(props.roomId, threadId)
  return <MessageToolbarForBody {...props} extraAiEntries={extraAiEntries} />
}

function MessageToolbarForBody({
  roomId,
  messageId,
  actions,
  onStartThread,
  onMoveToThread,
  onOpenProfile,
  onTranslate,
  hoverAlign,
  onMenuOpenChange,
  reactions,
  extraAiEntries = []
}: {
  roomId: string
  messageId: string
  /** More rows for the « AI » item (« Summarise the thread »). */
  extraAiEntries?: readonly MessageToolbarMenuItem[]
  actions: MessageActions
  /** Who gave what: the « Reactions » row of the menu, under « Seen ». */
  reactions?: readonly Reaction[]
  /** A message with no thread yet, in a room the user may post in: drives
   * both « Start a thread » of the menu and its button on the hover. */
  onStartThread?: () => void
  /** « Move to thread », from `useMoveToThread`: absent where not offered. */
  onMoveToThread?: (event: MouseEvent, trigger: HTMLElement | null) => void
  onOpenProfile?: (userId: string, source: 'author') => void
  /** Translates the bubble: only where `actions.translate` exists. */
  onTranslate?: (prompt: ScribePrompt) => void
  /** The edge the hover row holds: the inner one of an album tile, or
   * `bubble` or `safe-bubble` for a message (see `MessageHoverReactions`). */
  hoverAlign?: HoverAlign
  /** Tells the message row when its menu opens or closes (it is highlighted). */
  onMenuOpenChange?: (isOpen: boolean) => void
}): ReactElement {
  const { t, lang } = useI18n()
  const display = useDisplayPreferences()
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null)
  const isPickerBuilt = useOpenedOnce(menuAnchor !== null)
  const [moreAnchor, setMoreAnchor] = useState<HTMLElement | null>(null)
  // A menu or picker opened with the mouse must not give the focus back to
  // the bar on closing: a restored focus counts as :focus-visible and keeps
  // the hover reactions on screen. The keyboard keeps its restoration.
  const [isPointer, setIsPointer] = useState(false)
  // Where a right click opened the menu: under the pointer (D234)
  const [point, setPoint] = useState<{ top: number; left: number } | null>(null)
  const moreButton = useRef<HTMLButtonElement>(null)
  // A touch screen has no hover and iOS sends no contextmenu: a finger held
  // on the message opens this menu where it is (D634), as on a room row; the
  // menu of an image of an album, on its tile alone
  useLongPressAround(moreButton, `${TILE}, [data-message-hover]`, place => {
    setPoint(place)
    setMoreAnchor(moreButton.current)
  })
  // A direct room has no « Seen » row: its avatar under the bubble says it (D501)
  const { isDirect } = useRoomFacts(roomId)
  // The menu, the picker: the message stays engaged while one is open
  useHoldEngaged(moreAnchor !== null || menuAnchor !== null || point !== null)
  // The row lives above this lazily mounted toolbar: it learns of the menu here
  const isMenuOpen = moreAnchor !== null || point !== null
  useEffect(() => {
    onMenuOpenChange?.(isMenuOpen)
    return () => onMenuOpenChange?.(false)
  }, [isMenuOpen, onMenuOpenChange])
  // Who has read it, asked once the menu is open (D-seen)
  const { data: readers = [] } = useMessageReaders(
    roomId,
    messageId,
    !isDirect && (moreAnchor !== null || point !== null)
  )
  const seen: MessageToolbarMenuItem[] =
    !isDirect && readers.length > 0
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
  // Under « Seen », a direct room too: a row per person
  const reactors = reactions ? reactionRows(reactions) : []
  const reactionsItem: MessageToolbarMenuItem[] =
    reactors.length > 0
      ? [
          {
            label: t('chat.reactions'),
            icon: <Icon icon={Smiley} size={16} />,
            onClick: () => undefined,
            'data-testid': 'message-reactions',
            submenu: { label: t('chat.reactions'), rows: reactors }
          }
        ]
      : []
  const item = (
    label: string,
    icon: typeof Pen | ReactElement,
    testId: string,
    onClick: MessageToolbarMenuItem['onClick'] | undefined,
    extra: { isDestructive?: boolean } = {}
  ): MessageToolbarMenuItem[] =>
    onClick
      ? [
          {
            label,
            icon: isValidElement(icon) ? icon : <Icon icon={icon} size={16} />,
            'data-testid': testId,
            onClick,
            ...extra
          }
        ]
      : []
  // What the assistant can do with the message (D201): in the menu, its
  // placement is to discuss (D234)
  const ask = actions.onAskAssistant
  // The menu gives the click to its item: never as the task asked
  const asking = (task?: AssistantTask): (() => void) | undefined =>
    ask &&
    (() => {
      ask(task)
    })
  // With Twake Tasks too, the assistant's task request is an item of its own
  // (2026-12-09); the Tasks form is in the main menu (ToM-Private#13)
  const assistantItems: MessageToolbarMenuItem[] = [
    ...item(
      t('chat.askAssistant'),
      <AssistantIcon size={16} />,
      'message-ask-assistant',
      asking()
    ),
    ...item(
      t('chat.assistantEmail'),
      Email,
      'assistant-email',
      asking('email')
    ),
    ...item(
      t(actions.onCreateTask ? 'chat.assistantTaskWith' : 'chat.assistantTask'),
      Task,
      'assistant-task',
      asking('task')
    ),
    ...item(
      t('chat.assistantMeeting'),
      CalendarToday,
      'assistant-meeting',
      asking('meeting')
    )
  ]

  // What happens in the chat first, then the AI item (the Scribe, the
  // assistant), then the message itself, what takes it away last (design review V3, item 4)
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
      ...item(
        t('meeting.associateCard'),
        CalendarToday,
        'message-associate-meeting',
        actions.onAssociateMeeting
      ),
      ...item(t('chat.forward'), Forward, 'message-forward', actions.onForward),
      ...downloadItems(t, actions),
      ...item(t('chat.select'), Check, 'message-select', actions.onSelect),
      // Twake Tasks form: a plain item, not an AI action (D903)
      ...item(
        t('chat.assistantTask'),
        TasksApp,
        'message-create-task',
        actions.onCreateTask
      )
    ],
    [
      ...item(
        t('chat.startThread'),
        ThreadFramed,
        'message-start-thread',
        onStartThread
      ),
      // The « … » goes with it: the dialog it may open gives the focus back there
      ...moveToThreadItems(
        t,
        onMoveToThread &&
          (event => {
            onMoveToThread(event, moreButton.current)
          })
      ),
      ...item(t('chat.edit'), Pen, 'message-edit', actions.onEdit)
    ],
    aiItem(t, [
      ...translateItems(t, onTranslate),
      ...assistantItems,
      ...extraAiEntries
    ]),
    [
      ...webLinkItems(t, actions),
      ...item(
        t('chat.copyMessageLink'),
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
    [...seen, ...reactionsItem],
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

  const react = (emoji: string): void => {
    rememberEmoji(emoji)
    actions.onReact?.(emoji)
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
  // Pressed in the quick row, where a click takes them back (same toggle)
  const own = ownEmojis(reactions)
  const quick: MessageToolbarAction[] = QUICK_REACTIONS.map(emoji => ({
    label: t('chat.react', { emoji }),
    icon: emoji,
    isPressed: own.has(bareEmoji(emoji)),
    // One id for the six: the reaction itself is `reaction_toggled`
    'data-testid': 'quick-reaction',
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
    moreReactions('hover-more-reactions', (anchor, byPointer) => {
      setIsPointer(byPointer)
      setMenuAnchor(anchor)
    })
  ]

  return (
    <>
      {moreAnchor === null && actions.onReact ? (
        <MessageHoverReactions
          label={t('chat.quickReactions')}
          actions={hoverReactions}
          align={hoverAlign}
        />
      ) : null}
      {/* Beside the bubble on hover: reply, start a thread where the menu
          offers it (same callback), then « … » which holds the rest, the
          assistant too (D234) */}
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
      {onStartThread ? (
        <IconAction
          size="small"
          label={t('chat.startThread')}
          data-testid="message-start-thread-quick"
          onClick={onStartThread}
        >
          <Icon icon={ThreadFramed} size={16} />
        </IconAction>
      ) : null}
      <IconAction
        size="small"
        label={t('chat.actions')}
        ref={moreButton}
        data-testid="message-more"
        aria-haspopup="menu"
        aria-expanded={moreAnchor !== null || menuAnchor !== null}
        onClick={event => {
          setIsPointer(event.detail > 0)
          setPoint(null)
          setMoreAnchor(event.currentTarget)
        }}
        // A right click on the message is sent here by the bubble
        onContextMenu={event => {
          event.preventDefault()
          event.stopPropagation()
          setIsPointer(true)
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
        disableRestoreFocus={isPointer}
        header={
          actions.onReact ? (
            <MessageToolbar
              label={t('chat.actions')}
              actions={toolbarActions}
            />
          ) : undefined
        }
        items={more}
        onClose={() => {
          setMoreAnchor(null)
          setPoint(null)
        }}
      />
      {isPickerBuilt ? (
        <ReactionPickerPopover
          anchor={menuAnchor}
          disableRestoreFocus={isPointer}
          onClose={() => {
            setMenuAnchor(null)
          }}
          onPick={emoji => {
            setMenuAnchor(null)
            react(emoji)
          }}
        />
      ) : null}
    </>
  )
}

/** Keeps the message engaged while `isHeld`: its dialog open, or giving the focus back (`useHoldEngaged`). */
function HeldDialog({
  isHeld,
  children
}: {
  isHeld: boolean
  children: ReactElement | null
}): ReactElement | null {
  useHoldEngaged(isHeld)
  return children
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

/**
 * One row per person, their avatar first and their emojis at its end (one
 * person may give several), as the rows of « Seen » (`readerRows`).
 */
function reactionRows(
  reactions: readonly Reaction[]
): MessageToolbarSubmenuRow[] {
  const byPerson = new Map<
    string,
    { name: string; avatarUrl: string | null; emojis: string[] }
  >()
  for (const reaction of reactions)
    for (const sender of reaction.senders) {
      // A sender with no id is told apart by name
      const id = sender.userId ?? sender.name
      const person = byPerson.get(id) ?? {
        name: sender.name,
        avatarUrl: sender.avatarUrl,
        emojis: []
      }
      person.emojis.push(reaction.key)
      byPerson.set(id, person)
    }
  return [...byPerson].map(([userId, { name, avatarUrl, emojis }]) => ({
    key: userId,
    label: name,
    avatar: <PersonAvatar name={name} mxcUrl={avatarUrl} size={24} />,
    trailing: <span aria-hidden>{emojis.join('')}</span>,
    'data-testid': 'message-reaction-row',
    onClick: () => undefined
  }))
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
 * A message that is one line of plain text: on a short screen its time sits
 * on that line (amends D782). Anything drawn beside the text (a card, a
 * kind of message that is no text) keeps the time under it.
 */
function isTextAlone(
  message: Message,
  text: string,
  hasCard: boolean
): boolean {
  return (
    !hasCard &&
    !text.includes('\n') &&
    !message.attachment &&
    !message.poll &&
    !message.notice &&
    !message.undecryptable &&
    !message.calendarEvent &&
    !message.location &&
    !message.question
  )
}

/**
 * Whether the seen readers (avatars or names) show for these readers. The one
 * condition shared by `MessageSeenBy` and the status of the bubble: when they
 * show, they already say the message was read, so no ticks are drawn.
 */
export function showsReaders(
  readers: readonly MessageReader[],
  seenStyle: string
): boolean {
  return seenStyle !== 'ticks' && readers.length > 0
}

/**
 * Where the seen avatars go: on a short screen, in the slot of the toolbar
 * beside the bubble (`seen`); everywhere else, and for the names, under the
 * bubble (`footer`). The one place that decides, for messages and albums.
 */
export function useSeenPlacement(
  readers: readonly MessageReader[],
  isOwn: boolean
): { footer: ReactNode; seen: ReactNode } {
  const isShort = useShort()
  const { seenStyle } = useDisplayPreferences()
  const seenBy = <MessageSeenBy readers={readers} isOwn={isOwn} />
  const isBeside =
    isShort && seenStyle === 'avatars' && showsReaders(readers, seenStyle)
  return isBeside
    ? { footer: null, seen: seenBy }
    : { footer: seenBy, seen: undefined }
}

/**
 * Who stopped reading at this message, in the style chosen (D470); nothing
 * to press, the « Seen » submenu of the message lists them all (D486).
 */
function MessageSeenBy({
  readers,
  isOwn
}: {
  readers: readonly MessageReader[]
  isOwn: boolean
}): ReactElement | null {
  const { t, lang } = useI18n()
  const display = useDisplayPreferences()
  if (!showsReaders(readers, display.seenStyle)) return null
  const names = readers.map(reader => reader.name)
  return (
    <SeenBy
      // showsReaders ruled out 'ticks' above
      variant={display.seenStyle as 'avatars' | 'names'}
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
      isEnd={isOnRight(isOwn, display.bubbleAlign)}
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
  onOpenQuote,
  onOpenProfile,
  isHighlighted = false,
  showsTicks = true,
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
  /** Goes to a quoted message in place of the default (the room open here). */
  onOpenQuote?: (messageId: string) => void
  actions?: MessageActions
  /** The message a link points to. */
  isHighlighted?: boolean
  /** The newest own sent message of the conversation: it alone has ticks. */
  showsTicks?: boolean
  /** Selection mode, for a message that can be ticked. */
  selection?: { isChecked: boolean; onToggle: (isRange: boolean) => void }
  /** Opens the profile of a person: the author, or someone mentioned. */
  onOpenProfile?: (userId: string, source: 'author' | 'mention') => void
}): ReactElement {
  // The words searched, marked in the message the search opened (`?q=`)
  const [searchParams] = useSearchParams()
  const highlight = isHighlighted ? (searchParams.get('q') ?? '') : ''
  const assistant = useIsMyAssistant()
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const { t, lang } = useI18n()
  const {
    app,
    accountKey,
    userId: ownUserId,
    twakeTasksUrl,
    twakeDriveUrl
  } = useChatApp()
  const moveToThread = useMoveToThread(roomId, message, actions, onOpenThread)
  const { isDirect: isDirectRoom, isEncrypted: isEncryptedRoom } =
    useRoomFacts(roomId)
  const { data: contactNames } = useQuery(contactNamesQuery(app, accountKey))
  // Asked for an unreadable message only: the help depends on the device
  const { data: security } = useQuery({
    ...deviceSecurityQuery(app, accountKey),
    enabled: message.undecryptable !== null
  })
  const parseLink = useParseLink()
  const navigate = useNavigate()
  const [, setSearchParams] = useSearchParams()
  const display = useDisplayPreferences()
  const emails = useMessageEmails(roomId)
  const { thread, replyTo } = message
  // A thread starts where one may answer, and opens from its card once it has
  // replies
  const startThread =
    actions?.onReply && !thread && !message.undecryptable
      ? onOpenThread
      : undefined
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
  const links = extractLinks(shown.text)
  const linkedMessage = findMessageLink(links, parseLink)
  // The card of a message wins over the one of a room
  const linkedRoom = linkedMessage ? null : findRoomLink(links, parseLink)
  // A link to a task or a Drive share has its card instead (D211: the
  // homeserver never sees it)
  const previewHrefs: string[] = []
  for (const href of new Set(links)) {
    if (previewHrefs.length === MAX_LINK_PREVIEWS) break
    if (
      !href.startsWith('https://matrix.to/') &&
      parseLink(href) === null &&
      taskLinksOf(href, twakeTasksUrl ?? '').length === 0 &&
      driveShareLinksOf(href, twakeDriveUrl ?? '').length === 0
    )
      previewHrefs.push(href)
  }
  // The servers of the link join a room of another server
  const openRoomLink = (
    roomId: string,
    eventId: string | null,
    via: readonly string[]
  ): void => {
    const query = new URLSearchParams([
      ...(eventId ? [['event', eventId]] : []),
      ...via.map(server => ['via', server])
    ]).toString()
    void navigate(
      `/rooms/${encodeURIComponent(roomId)}` + (query ? `?${query}` : '')
    )
  }
  // A GIF of a room that has them off (D146): a notice, never downloaded
  const isHiddenGif =
    gifsOff && message.attachment !== null && isGif(message.attachment)
  const attachment = isHiddenGif ? null : message.attachment
  // A video is never downloaded here (D525): the viewer plays it (D587)
  const preview = useSmallPreview(roomId, message.id, attachment, false)
  const videoPoster = useVideoPoster(roomId, message.id, attachment)
  const [isViewerOpen, setIsViewerOpen] = useState(false)
  // A PDF opens in the viewer where the browser shows one, else downloads
  const isPdf =
    attachment !== null && isViewablePdf(attachment, navigator.pdfViewerEnabled)
  const isAutoplay = useAutoplay()
  const still = useStillFrame(
    preview ?? null,
    !isAutoplay && attachment?.mimeType === 'image/gif'
  )

  const openViewer = (): void => {
    setIsViewerOpen(true)
    app.tracking.trackUiAction({
      name: 'attachment_viewed',
      roomId,
      input: 'pointer'
    })
  }

  const download = async (): Promise<void> => {
    if (attachment) {
      await downloadAttachment(app, roomId, message.id, attachment)
    }
  }

  // The browser cannot play the sound (Sentry 407): say it, with the way out
  const unplayable = (): void => {
    showToast({ message: t('chat.audioUnplayable'), isError: true })
  }

  useSendTiming(message)
  const translation = useMessageTranslation(
    message.text,
    actions?.translate,
    message.id,
    actions?.autoTranslate
  )
  const time = formatTime(message.sentAt, lang, display.clock)
  // One line in its bubble, with no send or read state
  const isDeleted = message.notice === 'deleted'
  const isShort = useShort()
  const seenPlacement = useSeenPlacement(
    message.lastReadBy ?? [],
    message.isOwn
  )
  // Shown in the bubble and read by a screen reader, right after the author
  const forwardedLabel = message.isForwarded ? t('chat.forwardedMessage') : null
  const shieldLabel = shieldLabelOf(message, t)
  const label = messageLabel({
    author: message.senderName,
    shield: shieldLabel,
    forwarded: forwardedLabel,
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
      !isDeleted && message.isOwn && message.sendStatus === 'sent'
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
      footer={seenPlacement.footer}
      seen={seenPlacement.seen}
      thread={
        thread && onOpenThread ? (
          <MessageThreadCard thread={thread} onOpenThread={onOpenThread} />
        ) : null
      }
      isOwn={message.isOwn}
      isFirstOfGroup={isFirstOfGroup}
      isLastOfGroup={isLastOfGroup}
      isHideAuthor={isDirectRoom}
      author={message.senderName}
      anchorId={`message-${message.id}`}
      isHighlighted={isHighlighted}
      isMenuOpen={isMenuOpen}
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
      authorMark={
        isDirectRoom ? null : (
          <StatusEmoji
            userId={message.senderId}
            data-testid="author-status-emoji"
          />
        )
      }
      avatar={
        <PersonAvatar
          name={message.senderName}
          mxcUrl={message.senderAvatarUrl}
          size={AVATAR_SIZE}
          isAssistant={assistant.isUser(message.senderId)}
          // In a group only: a direct message has it in its header
          presenceOf={isDirectRoom ? null : message.senderId}
        />
      }
      beforeTime={
        <TranslationMark
          translation={translation.shown}
          onShowOriginal={translation.showOriginal}
          onShowTranslation={translation.showTranslation}
        />
      }
      isOneLine={
        isDeleted ||
        (isShort &&
          isTextAlone(
            message,
            shown.text,
            previewHrefs.length > 0 || linkedMessage !== null
          ))
      }
      content={
        isDeleted ? (
          <Notice
            icon={Forbidden}
            title={t('chat.notice.deleted')}
            testId="notice-deleted"
          />
        ) : // A poll draws its question in its card, a meeting its own (D769)
        message.undecryptable ||
          message.notice ||
          message.poll ||
          message.calendarEvent ? null : (
          <>
            {/* A link to a message: its quote card under the text */}
            <LinkedMessage
              link={linkedMessage}
              text={shown.text}
              onOpen={openRoomLink}
            >
              {/* A link to a room: its card, when no card of a message */}
              <LinkedRoom
                link={linkedRoom}
                text={shown.text}
                isEncrypted={isEncryptedRoom}
                onOpen={openRoomLink}
              >
                <TranslatedText translation={translation.shown}>
                  <RichText
                    html={shown.html}
                    everyone={message.mentionsRoom === true}
                    onEveryoneClick={
                      onOpenProfile
                        ? () => {
                            onOpenProfile(EVERYONE_MENTION.userId, 'mention')
                          }
                        : undefined
                    }
                    text={shown.text}
                    highlight={highlight}
                    expandCode={{
                      buttonLabel: t('chat.expandCode'),
                      title: t('chat.codeBlock'),
                      closeLabel: t('common.close'),
                      copyLabel: t('chat.copyCode'),
                      copiedLabel: t('chat.codeCopied'),
                      onCopyRefused: () => {
                        notifyMessageFailed(t('chat.copyRefused'))
                      }
                    }}
                    expandTable={{
                      buttonLabel: t('chat.expandTable'),
                      title: t('chat.tableTitle'),
                      closeLabel: t('common.close')
                    }}
                    onWebLinkClick={href =>
                      openCallInTwakeSpace(href, app.meetUrl)
                    }
                    parseLink={parseLink}
                    personName={userId => contactNames?.get(userId)}
                    ownUserId={ownUserId}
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
                    email={emails}
                    onUserLinkClick={
                      onOpenProfile
                        ? userId => {
                            onOpenProfile(userId, 'mention')
                          }
                        : undefined
                    }
                    onRoomLinkClick={openRoomLink}
                  />
                </TranslatedText>
              </LinkedRoom>
            </LinkedMessage>
            {/* The web links, previewed as in the links of the info (#568);
              an encrypted room never asks the homeserver (D211). The card of
              a linked message or room wins over them */}
            {!isEncryptedRoom && !linkedMessage && !linkedRoom
              ? previewHrefs.map((href, index) => (
                  <LinkPreview
                    key={href}
                    roomId={roomId}
                    href={href}
                    isCompact={index > 0}
                  />
                ))
              : null}
            <TaskCards text={shown.text} />
            <DriveFileCards text={shown.text} />
          </>
        )
      }
      quote={
        replyTo
          ? {
              ...replyCaption(t, replyTo.senderName ?? ''),
              // The small avatar of the flat recall line: the picture of the
              // author as they are now in the room (initials without one)
              ...(display.bubbleAlign === 'left' && {
                avatar: (
                  <PersonAvatar
                    name={replyTo.senderName ?? ''}
                    mxcUrl={replyTo.senderAvatarUrl ?? null}
                    size={16}
                  />
                )
              }),
              text:
                replyTo.text ||
                t(
                  replyTo.isDeleted
                    ? 'chat.notice.deleted'
                    : 'chat.quoteUnavailable'
                ),
              // Goes to the message answered, loading older history if needed
              onClick: () => {
                if (onOpenQuote) onOpenQuote(replyTo.messageId)
                else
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
      forwardedLabel={forwardedLabel}
      shieldLabel={shieldLabel}
      editedLabel={message.isEdited ? t('chat.edited') : null}
      // The place of the toolbar until the reader engages with the message:
      // Reply, « … » and, where offered, « Start a thread »
      idleToolbar={
        <IdleToolbar
          count={1 + (actions?.onReply ? 1 : 0) + (startThread ? 1 : 0)}
        />
      }
      // A message not on the server yet takes no action but its own
      toolbar={
        // A deleted message takes no action
        actions && !selection && message.sendStatus === 'sent' && !isDeleted ? (
          <>
            <MessageToolbarFor
              roomId={roomId}
              messageId={message.id}
              actions={actions}
              hoverAlign={
                isOnRight(message.isOwn, display.bubbleAlign)
                  ? 'bubble'
                  : 'safe-bubble'
              }
              reactions={message.reactions}
              threadId={thread && onOpenThread ? message.id : undefined}
              onOpenProfile={onOpenProfile}
              onStartThread={
                startThread
                  ? () => {
                      startThread(message.id)
                    }
                  : undefined
              }
              onMoveToThread={moveToThread.onMove}
              onTranslate={translation.pick}
              onMenuOpenChange={setIsMenuOpen}
            />
            {/* Portalled to the body (or the overlay of Space): the hidden
              toolbar around it never hides it; the message stays engaged
              while it is open */}
            <HeldDialog isHeld={moveToThread.isHeld}>
              {moveToThread.dialog}
            </HeldDialog>
          </>
        ) : null
      }
      isPinned={actions?.isPinned}
      pinnedLabel={t('chat.pinned')}
      reactions={
        actions && message.reactions.length > 0 ? (
          <MessageReactions
            reactions={message.reactions}
            onReact={actions.onReact}
          />
        ) : null
      }
      time={time}
      isDense={display.density === 'compact'}
      isAllLeft={display.bubbleAlign === 'left'}
      hasText={shown.text !== '' && !message.poll}
      isBubbleless={!!message.calendarEvent}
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
        isDeleted ? null : message.sendStatus === 'sending' ? (
          // No wrapper: an inline one takes the height of a line, and the
          // bubble shrank once the clock became a tick
          <ReadTicks
            isRead={false}
            isSending
            label={t('chat.sending')}
            data-testid="message-sending"
          />
        ) : showsTicks &&
          message.isOwn &&
          message.sendStatus === 'sent' &&
          // Avatars and names replace the ticks, the sent one included
          display.seenStyle === 'ticks' ? (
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
          <Button
            size="small"
            data-testid="message-retry"
            onClick={actions.onRetry}
          >
            {t('common.retry')}
          </Button>
          <Button
            size="small"
            color="error"
            data-testid="message-discard"
            onClick={actions.onDiscard}
          >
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
      {message.notice && !isDeleted ? (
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
      {message.calendarEvent ? (
        <MeetingMessage
          roomId={roomId}
          meeting={message.calendarEvent}
          isOwn={message.isOwn}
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
          formatTime={voiceClock}
          onPlay={() => {
            app.tracking.trackUiAction({
              name: 'voice_message_played',
              roomId,
              input: 'pointer'
            })
          }}
          onPlayFailed={unplayable}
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
          onPlayFailed={unplayable}
          onDownload={() => {
            void download()
          }}
        />
      ) : attachment?.kind === 'video' ? (
        // Never a file chip: the viewer plays it, or says it cannot (D587)
        <VideoPreview
          poster={videoPoster}
          {...fitPreview(attachment.dimensions, PREVIEW_SIDE, 16 / 9)}
          playLabel={t('chat.videoPlayer.play', { name: attachment.name })}
          onOpen={openViewer}
          durationLabel={
            attachment.duration === null
              ? null
              : formatDuration(attachment.duration)
          }
        />
      ) : attachment && preview !== null ? (
        <ImagePreview
          src={still}
          alt={message.text || attachment.name}
          {...fitPreview(attachment.dimensions, PREVIEW_SIDE)}
          label={t('chat.openImage', { name: attachment.name })}
          failedLabel={t('chat.imageUndisplayable')}
          onClick={() => {
            if (preview) openViewer()
          }}
        />
      ) : attachment ? (
        <FileChip
          isBelowText={shown.text !== ''}
          action={t(isPdf ? 'chat.openImage' : 'chat.download', {
            name: attachment.name
          })}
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
            if (isPdf) openViewer()
            else void download()
          }}
        />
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
      {attachment && !isPdf && isViewerOpen ? (
        <RoomImageViewer
          roomId={roomId}
          start={{ messageId: message.id, attachment }}
          alt={message.text || attachment.name}
          onClose={() => {
            setIsViewerOpen(false)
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
 * A call, and the root of a call thread that carries its call, is drawn by
 * `CallMessage` and skips the rest of `MessageItemView`.
 */
export const MessageItem = memo(function MessageItem(
  props: ComponentProps<typeof MessageItemView>
): ReactElement {
  return props.message.call ? (
    <CallMessage
      roomId={props.roomId}
      call={props.message.call}
      message={props.message}
      isHighlighted={props.isHighlighted}
      onOpenThread={props.onOpenThread}
    />
  ) : (
    <MessageItemView {...props} />
  )
})
