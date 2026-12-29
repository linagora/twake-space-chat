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
  NoteText,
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
import { isDocsLink } from '@/domain/docs'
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
import { LinkPreviews } from './LinkPreview'
import { findMessageLink, LinkedMessage } from './LinkedMessage'
import { findRoomLink, LinkedRoom } from './LinkedRoom'
import { useMessageEmails } from './MailCompose'
import { notifyMessageFailed } from './MessageDialogs'
import { MessageReactions } from './MessageReactions'
import { MessageThreadCard } from './MessageThreadCard'
import {
  TranslatedText,
  translationMarkOf,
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
import { useSelectedText } from './useSelectedText'
import { useStillFrame } from './useStillFrame'
import { useSummariseThreadItem } from './useSummariseThreadItem'

export const AVATAR_SIZE = 32

const PREVIEW_SIDE = 320
const MAX_LINK_PREVIEWS = 3

const QUICK_REACTIONS = ['💜', '👍', '👎', '😂', '😮', '😢']

const ownEmojis = (reactions: readonly Reaction[] = []): Set<string> =>
  new Set(
    reactions
      .filter(reaction => reaction.ownReactionId !== null)
      .map(reaction => bareEmoji(reaction.key))
  )

const VOICE_BARS = 40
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

function shieldLabelOf(message: Message, t: Translate): string | null {
  return message.shield ? t(`chat.shield.${message.shield}`) : null
}

export function isOnRight(isOwn: boolean, bubbleAlign: string): boolean {
  return isOwn && bubbleAlign !== 'left'
}

type ToolbarProps = Omit<
  ComponentProps<typeof MessageToolbarForBody>,
  'extraAiEntries'
> & {
  threadId?: string
}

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
  extraAiEntries?: readonly MessageToolbarMenuItem[]
  actions: MessageActions
  reactions?: readonly Reaction[]
  onStartThread?: () => void
  onMoveToThread?: (event: MouseEvent, trigger: HTMLElement | null) => void
  onOpenProfile?: (userId: string, source: 'author') => void
  onTranslate?: (prompt: ScribePrompt) => void
  hoverAlign?: HoverAlign
  onMenuOpenChange?: (isOpen: boolean) => void
}): ReactElement {
  const { t, lang } = useI18n()
  const display = useDisplayPreferences()
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null)
  const isPickerBuilt = useOpenedOnce(menuAnchor !== null)
  const [moreAnchor, setMoreAnchor] = useState<HTMLElement | null>(null)
  const [isPointer, setIsPointer] = useState(false)
  const [point, setPoint] = useState<{ top: number; left: number } | null>(null)
  const moreButton = useRef<HTMLButtonElement>(null)
  const selection = useSelectedText(moreButton)
  useLongPressAround(moreButton, `${TILE}, [data-message-hover]`, place => {
    selection.capture()
    setPoint(place)
    setMoreAnchor(moreButton.current)
  })
  const { isDirect } = useRoomFacts(roomId)
  useHoldEngaged(moreAnchor !== null || menuAnchor !== null || point !== null)
  const isMenuOpen = moreAnchor !== null || point !== null
  useEffect(() => {
    onMenuOpenChange?.(isMenuOpen)
    return () => onMenuOpenChange?.(false)
  }, [isMenuOpen, onMenuOpenChange])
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
  const ask = actions.onAskAssistant
  const createDocument = actions.onCreateDocument
  const asking = (task?: AssistantTask): (() => void) | undefined =>
    ask &&
    (() => {
      ask(task)
    })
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
      ...item(
        t('chat.assistantTask'),
        TasksApp,
        'message-create-task',
        actions.onCreateTask
      ),
      ...item(
        t('docs.create'),
        NoteText,
        'message-create-document',
        createDocument &&
          (event => {
            createDocument(event, selection.text())
          })
      )
    ],
    [
      ...item(
        t('chat.startThread'),
        ThreadFramed,
        'message-start-thread',
        onStartThread
      ),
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
  const closing =
    (run: () => void): (() => void) =>
    () => {
      setMoreAnchor(null)
      setPoint(null)
      run()
    }
  const own = ownEmojis(reactions)
  const quick: MessageToolbarAction[] = QUICK_REACTIONS.map(emoji => ({
    label: t('chat.react', { emoji }),
    icon: emoji,
    isPressed: own.has(bareEmoji(emoji)),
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
    moreReactions('more-reactions', () => {
      setMenuAnchor(moreAnchor)
      setMoreAnchor(null)
      setPoint(null)
    })
  ]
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
        // Read at the press: the click may have cleared the selection
        onPointerDown={selection.capture}
        onClick={event => {
          if (event.detail === 0) selection.capture()
          setIsPointer(event.detail > 0)
          setPoint(null)
          setMoreAnchor(event.currentTarget)
        }}
        onContextMenu={event => {
          event.preventDefault()
          event.stopPropagation()
          selection.capture()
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

function reactionRows(
  reactions: readonly Reaction[]
): MessageToolbarSubmenuRow[] {
  const byPerson = new Map<
    string,
    { name: string; avatarUrl: string | null; emojis: string[] }
  >()
  for (const reaction of reactions)
    for (const sender of reaction.senders) {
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

export function showsReaders(
  readers: readonly MessageReader[],
  seenStyle: string
): boolean {
  return seenStyle !== 'ticks' && readers.length > 0
}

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
  gifsOff?: boolean
  isFirstOfGroup: boolean
  isLastOfGroup: boolean
  question?: OpenQuestion | null
  onOpenThread?: (threadId: string) => void
  onOpenQuote?: (messageId: string) => void
  actions?: MessageActions
  isHighlighted?: boolean
  showsTicks?: boolean
  selection?: { isChecked: boolean; onToggle: (isRange: boolean) => void }
  onOpenProfile?: (userId: string, source: 'author' | 'mention') => void
}): ReactElement {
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
    twakeDriveUrl,
    twakeDocsUrl
  } = useChatApp()
  const moveToThread = useMoveToThread(roomId, message, actions, onOpenThread)
  const { isDirect: isDirectRoom, isEncrypted: isEncryptedRoom } =
    useRoomFacts(roomId)
  const { data: contactNames } = useQuery(contactNamesQuery(app, accountKey))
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
  const startThread =
    actions?.onReply && !thread && !message.undecryptable
      ? onOpenThread
      : undefined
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
  const linkedRoom = linkedMessage ? null : findRoomLink(links, parseLink)
  const previewHrefs: string[] = []
  for (const href of new Set(links)) {
    if (previewHrefs.length === MAX_LINK_PREVIEWS) break
    if (
      !href.startsWith('https://matrix.to/') &&
      parseLink(href) === null &&
      taskLinksOf(href, twakeTasksUrl ?? '').length === 0 &&
      driveShareLinksOf(href, twakeDriveUrl ?? '').length === 0 &&
      // Only a link Chat opens itself loses its preview
      !(app.docs && isDocsLink(href, twakeDocsUrl ?? null))
    )
      previewHrefs.push(href)
  }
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
  const isHiddenGif =
    gifsOff && message.attachment !== null && isGif(message.attachment)
  const attachment = isHiddenGif ? null : message.attachment
  const preview = useSmallPreview(roomId, message.id, attachment, false)
  const videoPoster = useVideoPoster(roomId, message.id, attachment)
  const [isViewerOpen, setIsViewerOpen] = useState(false)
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
  const isDeleted = message.notice === 'deleted'
  const isShort = useShort()
  const seenPlacement = useSeenPlacement(
    message.lastReadBy ?? [],
    message.isOwn
  )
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
          presenceOf={isDirectRoom ? null : message.senderId}
        />
      }
      beforeTime={translationMarkOf(translation)}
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
        ) : message.undecryptable ||
          message.notice ||
          message.poll ||
          message.calendarEvent ? null : (
          <>
            <LinkedMessage
              link={linkedMessage}
              text={shown.text}
              onOpen={openRoomLink}
            >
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
                      actions?.onOpenDocsLink?.(href) === true ||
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
            {!isEncryptedRoom && !linkedMessage && !linkedRoom
              ? previewHrefs.length > 0 && (
                  <LinkPreviews roomId={roomId} hrefs={previewHrefs} />
                )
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
      idleToolbar={
        <IdleToolbar
          count={1 + (actions?.onReply ? 1 : 0) + (startThread ? 1 : 0)}
        />
      }
      toolbar={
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
          <ReadTicks
            isRead={false}
            isSending
            label={t('chat.sending')}
            data-testid="message-sending"
          />
        ) : showsTicks &&
          message.isOwn &&
          message.sendStatus === 'sent' &&
          display.seenStyle === 'ticks' ? (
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
