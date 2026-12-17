import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { Typography } from '@linagora/twake-mui'

import { MessageBubble } from '@/ds/MessageBubble/MessageBubble'
import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { PanelSurface } from '@/ds/PanelCard/PanelCard'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from '../chatAppContext'
import { formatTime } from '../format'
import { chatKeys, LOCAL_READ } from '../queries'
import { useI18n } from '../useI18n'

export function ForumReplies({
  roomId,
  postId
}: {
  roomId: string
  postId: string
}): ReactElement | null {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: messages } = useQuery({
    queryKey: chatKeys.thread(accountKey, roomId, postId),
    queryFn: () => app.threads.fetchThreadMessages(roomId, postId),
    networkMode: LOCAL_READ
  })
  const replies = messages?.filter(message => message.id !== postId) ?? []
  if (replies.length === 0) return null
  return (
    <PanelSurface isFlush>
      <Stack paddingX={2} paddingBottom={0.5}>
        <Typography variant="body2" color="text.secondary" component="h3">
          {t('forum.replies', { smart_count: replies.length })}
        </Typography>
      </Stack>
      <Stack paddingX={1.5} paddingBottom={1}>
        {replies.map(reply => (
          <MessageBubble
            key={reply.id}
            isOwn={reply.isOwn}
            author={reply.isOwn ? t('common.you') : reply.senderName}
            avatar={<NameAvatar name={reply.senderName} size={32} />}
            content={reply.text}
            time={formatTime(reply.sentAt, lang)}
            isFirstOfGroup
            isLastOfGroup
          />
        ))}
      </Stack>
    </PanelSurface>
  )
}
