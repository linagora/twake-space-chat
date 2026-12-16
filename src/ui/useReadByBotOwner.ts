import { useQuery } from '@tanstack/react-query'

import { BOT_ACCOUNT_ID_PATTERN } from '@/domain/botCommand'

import { useChatApp } from './chatAppContext'
import { knownMembersQuery } from './queries'

/**
 * True when a bot account of an owner (D945), of the own homeserver, is among the members the client
 * holds: its owner can read the conversation, and the header says so. False
 * on a supervised bot account itself, whose owner already reads.
 *
 * How it works: reads the members already known (no `/members` request on
 * every opened room), so a bot that never spoke and was not in the synced
 * state is not seen until the member list is loaded elsewhere.
 *
 * Used by: ChatPane, for the line of the header.
 */
export function useReadByBotOwner(roomId: string): boolean {
  const { app, accountKey, userId, isSupervised } = useChatApp()
  const { data: members = [] } = useQuery({
    ...knownMembersQuery(app, accountKey, roomId),
    enabled: isSupervised !== true
  })
  // Only the bots of the own homeserver have an owner who reads (D945)
  const server = userId.slice(userId.indexOf(':'))
  return members.some(
    member =>
      BOT_ACCOUNT_ID_PATTERN.test(member.userId) &&
      member.userId.endsWith(server)
  )
}
