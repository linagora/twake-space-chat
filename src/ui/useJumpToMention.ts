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
