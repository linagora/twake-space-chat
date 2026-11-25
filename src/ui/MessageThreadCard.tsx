import { type ReactElement } from 'react'

import { type Message } from '@/domain/message'
import { ThreadCard } from '@/ds/ThreadCard/ThreadCard'

import { formatAge } from './format'
import { useI18n } from './useI18n'

/**
 * The card of the thread under its root (D3): how many replies, the last
 * one and its age, a dot while some are unread. A press opens the thread.
 *
 * How it works: it only puts the words of the reader's language on the
 * `ThreadCard` of the design system; the thread comes with the message.
 *
 * Used by: MessageItem (a message), CallMessage (the root of a call thread).
 */
export function MessageThreadCard({
  thread,
  onOpenThread
}: {
  thread: NonNullable<Message['thread']>
  onOpenThread: (threadId: string) => void
}): ReactElement {
  const { t, lang } = useI18n()
  return (
    <ThreadCard
      data-testid="thread-card"
      countLabel={t('chat.messageCount', { smart_count: thread.replyCount })}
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
  )
}
