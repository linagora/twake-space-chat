import { type ReactElement } from 'react'

import { type Message } from '@/domain/message'
import { ThreadCard } from '@/ds/ThreadCard/ThreadCard'

import { PersonAvatar } from './PersonAvatar'
import { useDisplayPreferences } from './displayPreferences'
import { formatAge } from './format'
import { useI18n } from './useI18n'

/**
 * The « comments » row of a thread at the foot of its root (D3, D800): the
 * faces of who replied, « N comments », a dot while some are unread. A press
 * opens the thread.
 *
 * How it works: it only puts the words of the reader's language and the
 * avatars of the repliers on the `ThreadCard` of the design system; the
 * thread comes with the message.
 *
 * Used by: MessageItem (the `thread` of MessageBubble), CallMessage (under
 * the call card of a call thread root, D802).
 */
export function MessageThreadCard({
  thread,
  onOpenThread
}: {
  thread: NonNullable<Message['thread']>
  onOpenThread: (threadId: string) => void
}): ReactElement {
  const { t, lang } = useI18n()
  // « All on the left »: the flat button, with the time of the last reply
  const isFlat = useDisplayPreferences().bubbleAlign === 'left'
  const lastReply = thread.lastReply
  return (
    <ThreadCard
      data-testid="thread-card"
      countLabel={t('chat.commentCount', { smart_count: thread.replyCount })}
      avatars={thread.repliers.map(replier => (
        <PersonAvatar
          key={replier.userId}
          name={replier.name}
          mxcUrl={replier.avatarUrl}
          size={isFlat ? 22 : 20}
          radius={isFlat ? 6 : undefined}
        />
      ))}
      isUnread={thread.unread.unreadCount > 0}
      unreadLabel={t('rooms.unread', {
        smart_count: thread.unread.unreadCount
      })}
      isFlat={isFlat}
      {...(isFlat && lastReply
        ? {
            lastReplyLabel: t('chat.threadLastReply', {
              when: formatAge(lastReply.sentAt, Date.now(), lang)
            })
          }
        : {})}
      viewLabel={isFlat ? t('chat.threadView') : undefined}
      onClick={() => {
        onOpenThread(thread.threadId)
      }}
    />
  )
}
