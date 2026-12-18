import { useQuery } from '@tanstack/react-query'
import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type RefObject
} from 'react'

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

/**
 * Brings the list to the bottom once the reply the user just sent shows in it.
 * `sentCount` goes up at each send; the reply arrives later, so the newest own
 * reply at that moment is remembered and the scroll waits for another one.
 * Replies of other members never scroll.
 */
function useScrollToSent(
  list: RefObject<HTMLElement | null>,
  sentCount: number,
  newestOwnId: string | undefined
): void {
  const before = useRef<string | undefined>(undefined)
  const isWaiting = useRef(false)
  const lastOwn = useRef(newestOwnId)
  lastOwn.current = newestOwnId
  useEffect(() => {
    if (sentCount === 0) return
    before.current = lastOwn.current
    isWaiting.current = true
  }, [sentCount])
  const [isFollowing, setIsFollowing] = useState(false)
  useEffect(() => {
    if (!isWaiting.current || newestOwnId === before.current) return
    isWaiting.current = false
    list.current?.scrollIntoView({ block: 'end' })
    setIsFollowing(true)
  }, [list, newestOwnId])
  // The new reply grows after it is first drawn (its image, its caption), and
  // what grows pushes its bottom under the composer: scroll again at each
  // growth until the user scrolls by hand.
  useEffect(() => {
    const element = list.current
    if (!isFollowing || !element || typeof ResizeObserver === 'undefined') {
      return undefined
    }
    const follow = new ResizeObserver(() => {
      element.scrollIntoView({ block: 'end' })
    })
    const stop = (): void => {
      setIsFollowing(false)
    }
    follow.observe(element)
    document.addEventListener('wheel', stop, { once: true })
    document.addEventListener('touchmove', stop, { once: true })
    return () => {
      follow.disconnect()
      document.removeEventListener('wheel', stop)
      document.removeEventListener('touchmove', stop)
    }
  }, [list, isFollowing])
}

export function ForumReplies({
  roomId,
  postId,
  sentCount = 0
}: {
  roomId: string
  postId: string
  sentCount?: number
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
  const list = useRef<HTMLDivElement>(null)
  useScrollToSent(list, sentCount, replies.findLast(r => r.isOwn)?.id)
  if (replies.length === 0) return null
  return (
    <div ref={list}>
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
    </div>
  )
}
