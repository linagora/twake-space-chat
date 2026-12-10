import { useQueryClient } from '@tanstack/react-query'

import { parsePermalink, type ParsedPermalink } from '@/domain/permalink'

import { useChatApp } from './chatAppContext'
import { roomListQuery } from './queries'

/**
 * What a href points at, as the text of a message needs it: a person, a room
 * or a message. A link by alias opens a room of the list; an unknown one
 * opens its preview, to join it.
 *
 * Reads the room list from the query cache at the call, not at render.
 * Used by: MessageItem, AlbumCaption (`parseLink` of RichText).
 */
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
