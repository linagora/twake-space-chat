import { useQuery } from '@tanstack/react-query'
import { useRef } from 'react'
import { useSearchParams } from 'react-router'

import { type InputMethod } from '@/application/analytics/events'
import { MAIN_TIMELINE } from '@/domain/readState'
import { type TimelineProps } from '@/ds/Timeline/Timeline'

import { inputOf } from './analyticsCapture'
import { useChatApp } from './chatAppContext'
import { unreadMentionsQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * The « @ » button of a conversation: with unread mentions of the user in the
 * room, it goes to the oldest one; undefined with none, or while they cannot
 * be read.
 *
 * How it works: the mentions are a TanStack Query read, refetched as the sync
 * changes the room. A press writes the link of the message in the address
 * (`?event=`), which the timeline already follows, however far back; for a
 * thread reply it opens the window of the thread on it (`?thread=`). A ref
 * (kept between renders, drawing nothing) notes the mentions visited while
 * the room is open, so that a press before the read receipt arrived goes to
 * the next one; with all visited, back to the oldest.
 *
 * Used by: ChatPane (`mentionJump` of its Timeline).
 */
export function useJumpToMention(
  roomId: string,
  onOpenThread: (threadId: string, input: InputMethod, eventId: string) => void
): TimelineProps['mentionJump'] {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const [, setSearchParams] = useSearchParams()
  const { data: mentions = [] } = useQuery(
    unreadMentionsQuery(app, accountKey, roomId)
  )
  const visited = useRef(new Set<string>())
  const count = mentions.length
  if (count === 0) return undefined
  return {
    label: t('chat.jumpToMention'),
    count,
    countLabel: t('chat.unreadMentions', { smart_count: count }),
    onClick: event => {
      const unvisited = mentions.find(
        mention => !visited.current.has(mention.eventId)
      )
      // All visited: a new round starts from the oldest.
      if (!unvisited) visited.current.clear()
      const next = unvisited ?? mentions[0]
      if (!next) return
      visited.current.add(next.eventId)
      const input = inputOf(event.nativeEvent)
      const isThread = next.threadId !== MAIN_TIMELINE
      app.tracking.trackUiAction({
        name: 'mention_jumped',
        roomId,
        isThread,
        count,
        input
      })
      if (isThread) onOpenThread(next.threadId, input, next.eventId)
      else setSearchParams({ event: next.eventId })
    }
  }
}
