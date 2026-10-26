import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'

import { getTwakeSpace } from '@/app/twakeSpace'

import { useChatApp } from './chatAppContext'
import { roomListQuery, spaceBadgesQuery } from './queries'

/**
 * Inside Twake Space, the unread messages of every space with unread
 * messages, for the Chat tab of that space (ADR 010), not only the one
 * shown, since one frame of Chat serves them all. Sent again only when a
 * count changes, never from the list of the last session. With them, the
 * `favourite` of each space (1 when its `m.favourite` tag is set, else 0),
 * through `reportMetadata`, which replaces the previous message: the badges
 * go in it too, as `badge` entries. Renders nothing.
 */
export function EmbedBadges(): null {
  const { app, accountKey } = useChatApp()
  const { data: badges } = useQuery({
    ...spaceBadgesQuery(app, accountKey),
    // Off Twake Space nobody takes them
    enabled: getTwakeSpace() !== null
  })
  const { data: rooms } = useQuery({
    ...roomListQuery(app, accountKey),
    enabled: getTwakeSpace() !== null
  })
  const sent = useRef<string | null>(null)
  const sentMetadata = useRef<string | null>(null)

  useEffect(() => {
    const space = getTwakeSpace()
    if (space === null || badges === undefined || badges === null) return
    const key = JSON.stringify(badges)
    if (key === sent.current) return
    sent.current = key
    space.reportBadges(badges)
  }, [badges])

  useEffect(() => {
    const space = getTwakeSpace()
    if (space === null || badges === undefined || badges === null) return
    if (rooms === undefined) return
    const metadata = [
      ...badges.map(({ resourceId, count }) => ({
        resourceId,
        name: 'badge',
        value: count
      })),
      ...rooms
        .filter(({ room }) => room.isSpace && room.kind !== 'direct')
        .map(({ room, tag }) => ({
          resourceId: room.id,
          name: 'favourite',
          value: tag === 'favourite' ? 1 : 0
        }))
    ]
    const key = JSON.stringify(metadata)
    if (key === sentMetadata.current) return
    sentMetadata.current = key
    space.reportMetadata(metadata)
  }, [badges, rooms])

  return null
}
