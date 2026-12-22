import { useQueryClient } from '@tanstack/react-query'

import { parsePermalink, type ParsedPermalink } from '@/domain/permalink'

import { useChatApp } from './chatAppContext'
import { roomListQuery } from './queries'

export function useParseLink(): (href: string) => ParsedPermalink | null {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  return href => {
    const link = parsePermalink(href, window.location.origin)
    if (link?.kind !== 'room' || !link.roomId.startsWith('#')) return link
    const room = queryClient
      .getQueryData(roomListQuery(app, accountKey).queryKey)
      ?.find(entry => entry.room.alias === link.roomId)?.room
    return room ? { ...link, roomId: room.id } : link
  }
}
