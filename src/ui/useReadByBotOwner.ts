import { useQuery } from '@tanstack/react-query'

import { BOT_ACCOUNT_ID_PATTERN } from '@/domain/botCommand'

import { useChatApp } from './chatAppContext'
import { knownMembersQuery } from './queries'

export function useReadByBotOwner(roomId: string): boolean {
  const { app, accountKey, userId, isSupervised } = useChatApp()
  const { data: members = [] } = useQuery({
    ...knownMembersQuery(app, accountKey, roomId),
    enabled: isSupervised !== true
  })
  const server = userId.slice(userId.indexOf(':'))
  return members.some(
    member =>
      BOT_ACCOUNT_ID_PATTERN.test(member.userId) &&
      member.userId.endsWith(server)
  )
}
