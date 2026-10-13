import { useQueryClient } from '@tanstack/react-query'
import { memo, useState, type ReactElement } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

import {
  Assistant,
  CheckSquare,
  Comment,
  Copy,
  Dots,
  Download,
  Eye,
  Flag,
  History,
  Icon,
  Label,
  LabelOutlined,
  Link,
  Paperplane,
  Pen,
  Pin,
  Plus,
  Reply,
  Trash
} from '@linagora/twake-icons'
import { Button, Chip, Popover, Tooltip, Typography } from '@linagora/twake-mui'

import { openCallInTwakeSpace } from '@/app/twakeSpace'
import { type OpenQuestion } from '@/domain/assistantQuestion'
import { computeWaveform, isGif, MAX_WAVEFORM_VALUE } from '@/domain/attachment'
import { fitPreview, formatDuration } from '@/domain/format'
import { openStreetMapUrl } from '@/domain/location'
import { describeEmote, type Message } from '@/domain/message'
import { parsePermalink, type ParsedPermalink } from '@/domain/permalink'
import { IconAction } from '@/ds/IconAction/IconAction'
import { ImagePreview } from '@/ds/ImagePreview/ImagePreview'
import { MessageBubble } from '@/ds/MessageBubble/MessageBubble'
import {
  MessageToolbar,
  MessageToolbarMenu,
  type MessageToolbarAction,
  type MessageToolbarMenuItem
} from '@/ds/MessageToolbar/MessageToolbar'
import { Notice } from '@/ds/Notice/Notice'
import { ReactionChips } from '@/ds/ReactionChips/ReactionChips'
import { ReadTicks } from '@/ds/ReadTicks/ReadTicks'
import { RichText } from '@/ds/RichText/RichText'
import { Stack } from '@/ds/Stack/Stack'
import { ThreadCard } from '@/ds/ThreadCard/ThreadCard'
import { VideoPreview } from '@/ds/VideoPreview/VideoPreview'
import { VoicePlayer } from '@/ds/VoicePlayer/VoicePlayer'
import { Smiley } from '@/ds/icons'

import { EmojiPickerPanel } from './EmojiPickerPanel'
import { LinkPreview } from './LinkPreview'
import { PersonAvatar } from './PersonAvatar'
import { PollMessage } from './PollMessage'
import { QuestionAnswers } from './QuestionAnswers'
import { RoomImageViewer } from './RoomImageViewer'
import { useChatApp } from './chatAppContext'
import { useDisplayPreferences } from './displayPreferences'
import { downloadAttachment } from './downloadAttachment'
import { formatAge, formatFileSize, formatTime } from './format'
import { roomListQuery } from './queries'
import { quickReactions, readRecentEmojis, rememberEmoji } from './recentEmojis'
import { useAttachmentPreview } from './useAttachmentPreview'
import { useI18n } from './useI18n'
import { type MessageActions } from './useMessageActions'
import { useIsMyAssistant } from './useMyBot'
import { useVisitorReactionsOf } from './visitorReactions'

export const AVATAR_SIZE = 40

/** The largest side of an image in the timeline, in pixels. */
const PREVIEW_SIDE = 320

/** Offered on every message, in the toolbar, after the recent ones. */
const QUICK_REACTIONS = ['👍', '❤️', '😂']

/** The bars of a voice message: 40, flat when the sender gave none. */
const VOICE_BARS = 40
const voiceBars = (waveform: readonly number[]): number[] =>
  waveform.length === 0
    ? new Array<number>(VOICE_BARS).fill(0)
    : computeWaveform(Float32Array.from(waveform), VOICE_BARS).map(
        value => value / MAX_WAVEFORM_VALUE
      )

export function MessageToolbarFor({
  actions,
  onStartThread
}: {
  actions: MessageActions
  /** A message with no thread yet, in a room the user may post in. */
  onStartThread?: () => void
}): ReactElement {
  const { t } = useI18n()
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null)
  const [moreAnchor, setMoreAnchor] = useState<HTMLElement | null>(null)
  // The rarer actions, in a menu: the toolbar keeps reactions and replies
  // Three sections, a line between them: what changes the message, what
  // reads or keeps it, what takes it away (D163)
  const sections: MessageToolbarMenuItem[][] = [
    [
      ...(actions.onEdit
        ? [
            {
              label: t('chat.edit'),
              icon: <Icon icon={Pen} size={16} />,
              'data-testid': 'message-edit',
              onClick: actions.onEdit
            }
          ]
        : []),
      ...(actions.onForward
        ? [
            {
              label: t('chat.forward'),
              icon: <Icon icon={Paperplane} size={16} />,
              'data-testid': 'message-forward',
              onClick: actions.onForward
            }
          ]
        : [])
    ],
    [
      ...(actions.onSelect
        ? [
            {
              label: t('chat.select'),
              icon: <Icon icon={CheckSquare} size={16} />,
              'data-testid': 'message-select',
              onClick: actions.onSelect
            }
          ]
        : []),
      ...(actions.onCopy
        ? [
            {
              label: t('chat.copyMessage'),
              icon: <Icon icon={Copy} size={16} />,
              'data-testid': 'message-copy',
              onClick: actions.onCopy
            }
          ]
        : []),
      {
        label: t('chat.copyLink'),
        icon: <Icon icon={Link} size={16} />,
        'data-testid': 'message-copy-link',
        onClick: actions.onCopyLink
      },
      {
        label: actions.save.isSaved ? t('chat.unsave') : t('chat.save'),
        icon: (
          <Icon icon={actions.save.isSaved ? LabelOutlined : Label} size={16} />
        ),
        'data-testid': 'message-save',
        onClick: actions.save.onToggle
      },
      ...(actions.pin
        ? [
            {
              label: actions.pin.isPinned ? t('chat.unpin') : t('chat.pin'),
              icon: <Icon icon={Pin} size={16} />,
              'data-testid': 'message-pin',
              onClick: actions.pin.onToggle
            }
          ]
        : []),
      ...(actions.onShowVersions
        ? [
            {
              label: t('chat.versions'),
              icon: <Icon icon={History} size={16} />,
              'data-testid': 'message-versions-open',
              onClick: actions.onShowVersions
            }
          ]
        : []),
      {
        label: t('chat.readers'),
        icon: <Icon icon={Eye} size={16} />,
        'data-testid': 'message-readers-open',
        onClick: actions.onShowReaders
      },
      ...(actions.onAskAssistant
        ? [
            {
              label: t('chat.askAssistant'),
              icon: <Icon icon={Assistant} size={16} />,
              'data-testid': 'message-ask-assistant',
              onClick: actions.onAskAssistant
            }
          ]
        : [])
    ],
    [
      ...(actions.onReport
        ? [
            {
              label: t('chat.report'),
              icon: <Icon icon={Flag} size={16} />,
              'data-testid': 'message-report',
              onClick: actions.onReport
            }
          ]
        : []),
      ...(actions.onDelete
        ? [
            {
              label: t('chat.delete'),
              icon: <Icon icon={Trash} size={16} />,
              'data-testid': 'message-delete',
              isDestructive: true,
              onClick: actions.onDelete
            }
          ]
        : [])
    ]
  ]
  const more = sections
    .filter(section => section.length > 0)
    .flatMap((section, index) =>
      section.map((item, at) => ({
        ...item,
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
      run()
    }
  const toolbarActions: MessageToolbarAction[] = [
    ...quickReactions(recent, QUICK_REACTIONS, QUICK_REACTIONS.length).map(
      emoji => ({
        label: t('chat.react', { emoji }),
        icon: emoji,
        onClick: closing(() => {
          react(emoji)
        })
      })
    ),
    {
      label: t('chat.moreReactions'),
      icon: <Icon icon={Plus} size={16} />,
      'data-testid': 'more-reactions',
      // The picker takes the place of the menu, under the same « … »
      onClick: () => {
        setMenuAnchor(moreAnchor)
        setMoreAnchor(null)
      }
    },
    ...(actions.onReply
      ? [
          {
            label: t('chat.reply'),
            icon: <Icon icon={Reply} size={16} />,
            'data-testid': 'message-reply',
            onClick: closing(actions.onReply)
          }
        ]
      : []),
    ...(onStartThread
      ? [
          {
            label: t('chat.startThread'),
            icon: <Icon icon={Comment} size={16} />,
            'data-testid': 'message-start-thread',
            onClick: closing(onStartThread)
          }
        ]
      : [])
  ]

  return (
    <>
      {/* Beside the bubble on hover, as the mockup: reply and react in one
          click (D169); the menu keeps them at its head */}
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
        label={t('chat.addReaction')}
        data-testid="message-react-quick"
        aria-haspopup="dialog"
        onClick={event => {
          setMenuAnchor(event.currentTarget)
        }}
      >
        <Icon icon={Smiley} size={16} />
      </IconAction>
      {/* Beside the bubble, before its « … »: ask the assistant (D74), in one
          click */}
      {actions.onAskAssistant ? (
        <IconAction
          size="small"
          color="primary"
          label={t('chat.askAssistant')}
          data-testid="message-ask-assistant-quick"
          onClick={actions.onAskAssistant}
        >
          <Icon icon={Assistant} size={16} />
        </IconAction>
      ) : null}
      {/* Beside the bubble: the menu holds every other action */}
      <IconAction
        size="small"
        label={t('chat.actions')}
        data-testid="message-more"
        aria-haspopup="menu"
        aria-expanded={moreAnchor !== null || menuAnchor !== null}
        onClick={event => {
          setMoreAnchor(event.currentTarget)
        }}
      >
        <Icon icon={Dots} size={16} />
      </IconAction>
      <MessageToolbarMenu
        anchor={moreAnchor}
        header={
          <MessageToolbar label={t('chat.actions')} actions={toolbarActions} />
        }
        items={more}
        onClose={() => {
          setMoreAnchor(null)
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

function MessageItemView({
  roomId,
  message,
  gifsOff = false,
  isFirstOfGroup,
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
  const assistant = useIsMyAssistant()
  const { t, lang } = useI18n()
  const visitors = useVisitorReactionsOf(message.id)
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  // A link by alias opens a room of the list; an unknown one stays a link
  const parseLink = (href: string): ParsedPermalink | null => {
    const link = parsePermalink(href, window.location.origin)
    if (link?.kind !== 'room' || !link.roomId.startsWith('#')) return link
    const room = queryClient
      .getQueryData(roomListQuery(app, accountKey).queryKey)
      ?.find(entry => entry.room.alias === link.roomId)?.room
    return room ? { ...link, roomId: room.id } : null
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
  // A GIF of a room that has them off (D146): a notice, never downloaded
  const isHiddenGif =
    gifsOff && message.attachment !== null && isGif(message.attachment)
  const attachment = isHiddenGif ? null : message.attachment
  const preview = useAttachmentPreview(roomId, message.id, attachment)
  const [isViewerOpen, setIsViewerOpen] = useState(false)

  const download = async (): Promise<void> => {
    if (attachment) {
      await downloadAttachment(app, roomId, message.id, attachment)
    }
  }

  return (
    <MessageBubble
      data-testid="message"
      isOwn={message.isOwn}
      isFirstOfGroup={isFirstOfGroup}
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
        />
      }
      content={
        // A poll draws its question in its card
        message.undecryptable || message.notice || message.poll ? null : (
          <RichText
            html={shown.html}
            text={shown.text}
            renderLinkPreview={href => <LinkPreview href={href} />}
            onWebLinkClick={href => openCallInTwakeSpace(href, app.meetUrl)}
            parseLink={parseLink}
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
        )
      }
      quote={
        replyTo
          ? {
              author: replyTo.senderName ?? '',
              text: replyTo.text || t('chat.quoteUnavailable'),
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
            actions={actions}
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
      footer={
        actions ? (
          <ReactionChips
            reactions={[
              ...message.reactions.map(reaction => {
                // The visitors of the public page add to it (D122)
                const visitorCount = visitors[reaction.key] ?? 0
                const count = reaction.count + visitorCount
                const names = reaction.senders.map(sender => sender.name)
                return {
                  key: reaction.key,
                  count,
                  isOwn: reaction.ownReactionId !== null,
                  label: t('chat.reaction', {
                    emoji: reaction.key,
                    smart_count: count
                  }),
                  names: [
                    ...names,
                    ...(visitorCount > 0
                      ? [t('chat.visitors', { smart_count: visitorCount })]
                      : [])
                  ].join(', '),
                  // Faces only when they are all who gave it
                  ...(visitorCount > 0
                    ? {}
                    : {
                        avatars: reaction.senders.map((sender, index) => (
                          <PersonAvatar
                            key={index}
                            name={sender.name}
                            mxcUrl={sender.avatarUrl}
                            size={18}
                            inButton
                          />
                        ))
                      })
                }
              }),
              // An emoji only visitors gave
              ...Object.entries(visitors)
                .filter(
                  ([key]) =>
                    !message.reactions.some(reaction => reaction.key === key)
                )
                .map(([key, count]) => ({
                  key,
                  count,
                  isOwn: false,
                  label: t('chat.reaction', { emoji: key, smart_count: count }),
                  names: t('chat.visitors', { smart_count: count })
                }))
            ]}
            onToggle={actions.onReact}
            moreLabel={t('chat.whoReacted')}
          />
        ) : null
      }
      time={formatTime(message.sentAt, lang, display.clock)}
      isDense={display.density === 'compact'}
      isAllLeft={display.bubbleAlign === 'left'}
      textSize={display.textSize}
      status={
        message.sendStatus === 'sending' ? (
          <span data-testid="message-sending">{t('chat.sending')}</span>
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
          help={t('chat.undecryptableHelp')}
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
      ) : attachment && preview !== null && attachment.kind === 'video' ? (
        <VideoPreview
          src={preview ?? null}
          {...fitPreview(attachment.dimensions, PREVIEW_SIDE)}
          label={t('chat.video', { name: attachment.name })}
          durationLabel={
            attachment.duration === null
              ? null
              : formatDuration(attachment.duration)
          }
        />
      ) : attachment && preview !== null ? (
        <ImagePreview
          src={preview ?? null}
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
          title={t('chat.download', { name: attachment.name })}
          describeChild
        >
          <Chip
            icon={<Icon icon={Download} size={14} />}
            label={
              attachment.size === null
                ? attachment.name
                : `${attachment.name} · ${formatFileSize(attachment.size, lang)}`
            }
            onClick={() => {
              void download()
            }}
          />
        </Tooltip>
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
          title={
            (message.isCallThreadRoot ? shown.text : thread.title) ||
            t('chat.thread')
          }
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
