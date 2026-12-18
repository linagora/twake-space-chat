import { useQuery } from '@tanstack/react-query'
import {
  useCallback,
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

const STOP_EVENTS = ['wheel', 'touchmove', 'keydown', 'pointerdown'] as const

const replyElement = (
  list: HTMLElement | null,
  id: string
): HTMLElement | undefined =>
  [...(list?.querySelectorAll<HTMLElement>('[data-reply-id]') ?? [])].find(
    element => element.dataset.replyId === id
  )

/**
 * Scrolls `element` to the bottom of the view at each change of its size, until
 * the user scrolls or types (`onStop`). The sent reply grows after it is first
 * drawn (its image, its caption) and its bottom would slip under the composer.
 */
function useFollowWhileGrowing(
  element: HTMLElement | undefined,
  onStop: () => void
): void {
  useEffect(() => {
    if (!element || typeof ResizeObserver === 'undefined') return undefined
    const follow = new ResizeObserver(() => {
      element.scrollIntoView({ block: 'end' })
    })
    follow.observe(element)
    STOP_EVENTS.forEach(type => {
      document.addEventListener(type, onStop, { once: true })
    })
    return () => {
      follow.disconnect()
      STOP_EVENTS.forEach(type => {
        document.removeEventListener(type, onStop)
      })
    }
  }, [element, onStop])
}

/**
 * Brings the reply the user just sent into view, and keeps it there while it
 * grows. `sentCount` goes up at each send; the reply arrives later, so the
 * newest own reply at that moment is remembered and the scroll waits for
 * another one. Replies of other members never scroll.
 */
function useScrollToSent(
  list: RefObject<HTMLElement | null>,
  sentCount: number,
  newestOwnId: string | undefined,
  newestId: string | undefined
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
  const [sentId, setSentId] = useState<string | null>(null)
  useEffect(() => {
    if (!isWaiting.current || !newestOwnId || newestOwnId === before.current) {
      return
    }
    isWaiting.current = false
    replyElement(list.current, newestOwnId)?.scrollIntoView({ block: 'end' })
    setSentId(newestOwnId)
  }, [list, newestOwnId])
  // Stable, so that the follower is not set up again at each render.
  const stop = useCallback(() => {
    setSentId(null)
  }, [])
  const followed = sentId !== null && sentId === newestId ? sentId : null
  useFollowWhileGrowing(
    followed ? replyElement(list.current, followed) : undefined,
    stop
  )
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
  useScrollToSent(
    list,
    sentCount,
    replies.findLast(r => r.isOwn)?.id,
    replies.at(-1)?.id
  )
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
          <div key={reply.id} data-reply-id={reply.id}>
            <MessageBubble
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
          </div>
        ))}
      </Stack>
    </div>
  )
}
