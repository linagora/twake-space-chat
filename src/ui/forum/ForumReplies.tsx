import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { Typography } from '@linagora/twake-mui'

import { AVATAR_SIZE, MessageBubble } from '@/ds/MessageBubble/MessageBubble'
import { Stack } from '@/ds/Stack/Stack'

import { PersonAvatar } from '../PersonAvatar'
import { useChatApp } from '../chatAppContext'
import { useDisplayPreferences } from '../displayPreferences'
import { formatTime } from '../format'
import { chatKeys, LOCAL_READ } from '../queries'
import { useI18n } from '../useI18n'
import { ForumAttachment } from './ForumAttachment'
import { useReadForum } from './useReadForum'

export function ForumReplies({
  roomId,
  postId
}: {
  roomId: string
  postId: string
}): ReactElement | null {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const display = useDisplayPreferences()
  const { data: messages } = useQuery({
    queryKey: chatKeys.thread(accountKey, roomId, postId),
    queryFn: () => app.threads.fetchThreadMessages(roomId, postId),
    networkMode: LOCAL_READ
  })
  useReadForum(roomId, postId, messages)
  const replies = messages?.filter(message => message.id !== postId) ?? []
  if (replies.length === 0) return null
  return (
    <Stack>
      <Stack paddingX={4} paddingBottom={0.5}>
        <Typography variant="body2" color="text.secondary" component="h3">
          {t('forum.replies', { smart_count: replies.length })}
        </Typography>
      </Stack>
      {replies.map(reply => (
        <MessageBubble
          key={reply.id}
          isOwn={reply.isOwn}
          isAllLeft={display.bubbleAlign === 'left'}
          isDense={display.density === 'compact'}
          author={reply.isOwn ? t('common.you') : reply.senderName}
          avatar={
            <PersonAvatar
              name={reply.senderName}
              mxcUrl={reply.senderAvatarUrl}
              size={AVATAR_SIZE}
            />
          }
          content={reply.text}
          time={formatTime(reply.sentAt, lang, display.clock)}
          isFirstOfGroup
          isLastOfGroup
        >
          {reply.attachment ? (
            <ForumAttachment
              roomId={roomId}
              messageId={reply.id}
              attachment={reply.attachment}
              caption={reply.text}
              isBelowText={reply.text !== ''}
            />
          ) : null}
        </MessageBubble>
      ))}
    </Stack>
  )
}
