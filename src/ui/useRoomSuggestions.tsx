import { useQuery } from '@tanstack/react-query'

import { matchRooms, roomMentionRef, roomMentionText } from '@/domain/mention'
import { type ComposerSuggestion } from '@/ds/Composer/Composer'

import { useChatApp } from './chatAppContext'
import { roomListQuery } from './queries'

export function useRoomSuggestions(): (query: string) => ComposerSuggestion[] {
  const { app, accountKey } = useChatApp()
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  return query =>
    matchRooms(
      entries
        .map(entry => entry.room)
        .filter(
          room =>
            room.kind !== 'direct' &&
            (room.hasName === true || room.alias !== undefined)
        ),
      query
    ).map(room => ({
      id: roomMentionRef(room),
      label: room.name,
      detail: room.alias,
      insert: `${roomMentionText(room)} `
    }))
}
