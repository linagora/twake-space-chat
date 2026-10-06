import { useQuery } from '@tanstack/react-query'

import { matchMembers } from '@/domain/mention'
import { type ComposerSuggestion } from '@/ds/Composer/Composer'

import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'

/** The people the composer offers after « @ », in the room or its threads. */
export function useMemberSuggestions(
  roomId: string
): (query: string) => ComposerSuggestion[] {
  const { app, accountKey, userId } = useChatApp()
  const { data: members = [] } = useQuery({
    queryKey: ['members', accountKey, roomId],
    queryFn: () => app.fetchRoomMembers(roomId)
  })
  return query =>
    matchMembers(members, query, userId).map(member => ({
      id: member.userId,
      label: member.name,
      detail: member.userId,
      avatar: (
        <PersonAvatar name={member.name} mxcUrl={member.avatarUrl} size={28} />
      )
    }))
}
