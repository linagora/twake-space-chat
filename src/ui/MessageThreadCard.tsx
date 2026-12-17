import { type ReactElement } from 'react'

import { type Message } from '@/domain/message'
import { ThreadCard } from '@/ds/ThreadCard/ThreadCard'

import { PersonAvatar } from './PersonAvatar'
import { useDisplayPreferences } from './displayPreferences'
import { formatAge } from './format'
import { useI18n } from './useI18n'

export function MessageThreadCard({
  thread,
  onOpenThread
}: {
  thread: NonNullable<Message['thread']>
  onOpenThread: (threadId: string) => void
}): ReactElement {
  const { t, lang } = useI18n()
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
