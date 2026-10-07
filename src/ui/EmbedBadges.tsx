import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'

import { getTwakeSpace } from '@/app/twakeSpace'
import { computeSpaceBadges } from '@/domain/spaceBadges'

import { useChatApp } from './chatAppContext'
import { roomListQuery, syncStateQuery } from './queries'

/** What `@linagora/twake-embed` takes in one message. */
const MAX_BADGES = 1_000
const MAX_COUNT = 1_000_000

/**
 * Inside Twake Space, the unread messages of each space of the user, for
 * the Chat tab of that space (ADR 010): every space, not only the one shown,
 * since one frame of Chat serves them all. Sent again only when a count
 * changes, never from the list of the last session. Renders nothing.
 */
export function EmbedBadges(): null {
  const { app, accountKey } = useChatApp()
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const { data: syncState } = useQuery(syncStateQuery(app, accountKey))
  const sent = useRef<string | null>(null)

  useEffect(() => {
    const space = getTwakeSpace()
    if (space === null || rooms === undefined || syncState !== 'ready') return
    const badges = computeSpaceBadges(rooms)
      .slice(0, MAX_BADGES)
      .map(({ spaceId, count }) => ({
        resourceId: spaceId,
        count: Math.min(count, MAX_COUNT)
      }))
    const key = JSON.stringify(badges)
    if (key === sent.current) return
    sent.current = key
    space.reportBadges(badges)
  }, [rooms, syncState])

  return null
}
