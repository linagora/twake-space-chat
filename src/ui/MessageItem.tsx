import { type ReactElement } from 'react'

import { Check, Download, Icon } from '@linagora/twake-icons'
import { Chip } from '@linagora/twake-mui'

import { type Message } from '@/domain/message'
import { MessageBubble } from '@/ds/MessageBubble/MessageBubble'
import { Notice } from '@/ds/Notice/Notice'
import { RichText } from '@/ds/RichText/RichText'
import { ThreadCard } from '@/ds/ThreadCard/ThreadCard'

import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { formatAge, formatTime } from './format'
import { useI18n } from './useI18n'

const AVATAR_SIZE = 40

export function MessageItem({
  roomId,
  message,
  isFirstOfGroup,
  onOpenThread
}: {
  roomId: string
  message: Message
  isFirstOfGroup: boolean
  /** Absent inside a thread: its messages carry no thread card. */
  onOpenThread?: (threadId: string) => void
}): ReactElement {
  const { t, lang } = useI18n()
  const { app } = useChatApp()
  const { attachment, thread } = message

  const download = async (): Promise<void> => {
    if (!attachment) return
    const result = await app.openAttachment(roomId, message.id, 'pointer')
    if (!result.ok) return
    const url = URL.createObjectURL(
      new Blob([new Uint8Array(result.data)], { type: attachment.mimeType })
    )
    const link = document.createElement('a')
    link.href = url
    link.download = attachment.name
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <MessageBubble
      data-testid="message"
      isOwn={message.isOwn}
      isFirstOfGroup={isFirstOfGroup}
      author={message.senderName}
      avatar={
        <PersonAvatar
          name={message.senderName}
          mxcUrl={message.senderAvatarUrl}
          size={AVATAR_SIZE}
        />
      }
      content={
        message.undecryptable ? null : (
          <RichText html={message.html} text={message.text} />
        )
      }
      time={formatTime(message.sentAt, lang)}
      status={
        message.isOwn && message.isReadByOthers ? (
          <Icon icon={Check} size={12} />
        ) : null
      }
    >
      {message.undecryptable ? (
        <Notice
          title={t('chat.undecryptable')}
          help={t('chat.undecryptableHelp')}
        />
      ) : null}
      {attachment ? (
        <Chip
          icon={<Icon icon={Download} size={14} />}
          label={attachment.name}
          title={t('chat.download', { name: attachment.name })}
          onClick={() => {
            void download()
          }}
        />
      ) : null}
      {thread && onOpenThread ? (
        <ThreadCard
          data-testid="thread-card"
          title={thread.title || t('chat.thread')}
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
          onClick={() => {
            onOpenThread(thread.threadId)
          }}
        />
      ) : null}
    </MessageBubble>
  )
}

/** A new author, or this long a pause, starts a group of messages. */
const GROUP_GAP_MS = 5 * 60_000

export function startsGroup(
  messages: readonly Message[],
  index: number
): boolean {
  const previous = messages[index - 1]
  const current = messages[index]
  if (!current || previous?.senderId !== current.senderId) return true
  return current.sentAt - previous.sentAt > GROUP_GAP_MS
}
