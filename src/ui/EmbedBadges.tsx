import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'

import { getTwakeSpace } from '@/app/twakeSpace'

import { useChatApp } from './chatAppContext'
import { spaceBadgesQuery } from './queries'

/**
 * Inside Twake Space, the unread messages of each space of the user, for
 * the Chat tab of that space (ADR 010): every space, not only the one shown,
 * since one frame of Chat serves them all. Sent again only when a count
 * changes, never from the list of the last session. Renders nothing.
 */
export function EmbedBadges(): null {
  const { app, accountKey } = useChatApp()
  const { data: badges } = useQuery({
    ...spaceBadgesQuery(app, accountKey),
    // Off Twake Space nobody takes them
    enabled: getTwakeSpace() !== null
  })
  const sent = useRef<string | null>(null)

  useEffect(() => {
    const space = getTwakeSpace()
    if (space === null || badges === undefined || badges === null) return
    const key = JSON.stringify(badges)
    if (key === sent.current) return
    sent.current = key
    space.reportBadges(badges)
  }, [badges])

  return null
}
