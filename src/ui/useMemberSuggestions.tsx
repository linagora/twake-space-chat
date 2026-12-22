import { useQuery } from '@tanstack/react-query'

import { Icon, Peoples } from '@linagora/twake-icons'

import {
  EVERYONE_MENTION,
  matchMembers,
  mentionText,
  withEveryone
} from '@/domain/mention'
import { type ComposerSuggestion } from '@/ds/Composer/Composer'

import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { membersQuery, permissionsQuery } from './queries'
import { useI18n } from './useI18n'

export function useMemberSuggestions(
  roomId: string
): (query: string) => ComposerSuggestion[] {
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const { data: members = [] } = useQuery(membersQuery(app, accountKey, roomId))
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const everyone: ComposerSuggestion = {
    id: EVERYONE_MENTION.userId,
    label: EVERYONE_MENTION.name,
    detail: t('chat.mentionEveryone'),
    avatar: <Icon icon={Peoples} />
  }
  const canMentionEveryone = permissions?.canMentionEveryone === true
  return query => {
    const people: ComposerSuggestion[] = matchMembers(
      members.filter(member => !member.isInvited),
      query,
      userId
    ).map(member => ({
      id: member.userId,
      label: member.name,
      insert: `${mentionText(member)} `,
      detail: member.userId,
      avatar: (
        <PersonAvatar name={member.name} mxcUrl={member.avatarUrl} size={28} />
      )
    }))
    return withEveryone(people, everyone, query, canMentionEveryone)
  }
}
