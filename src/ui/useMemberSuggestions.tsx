import { useQuery } from '@tanstack/react-query'

import { matchMembers, mentionText } from '@/domain/mention'
import { type ComposerSuggestion } from '@/ds/Composer/Composer'

import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { membersQuery } from './queries'

/** The people the composer offers after « @ », in the room or its threads. */
export function useMemberSuggestions(
  roomId: string
): (query: string) => ComposerSuggestion[] {
  const { app, accountKey, userId } = useChatApp()
  const { data: members = [] } = useQuery(membersQuery(app, accountKey, roomId))
  // Someone invited is not in the room yet
  return query =>
    matchMembers(
      members.filter(member => !member.isInvited),
      query,
      userId
    ).map(member => ({
      id: member.userId,
      label: member.name,
      // The other members never read the user's private name for them
      insert: `${mentionText(member)} `,
      detail: member.userId,
      avatar: (
        <PersonAvatar name={member.name} mxcUrl={member.avatarUrl} size={28} />
      )
    }))
}
