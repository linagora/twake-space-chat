import {
  useQueries,
  useQuery,
  type UseQueryResult
} from '@tanstack/react-query'

import { type BotAccount } from '@/domain/botAccount'
import { type BotScopes } from '@/domain/botScopes'
import { type Room } from '@/domain/room'

import { useChatApp } from './chatAppContext'
import { chatKeys, permissionsQuery, roomListQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * Reads the channels each bot of the owner may go to (account data of the owner).
 *
 * Used by: BotList (the scope line of a row), BotScopeDialog.
 */
export function useBotScopes(): UseQueryResult<BotScopes> {
  const { app, accountKey } = useChatApp()
  const { bots } = app
  return useQuery({
    queryKey: chatKeys.botScopes(accountKey),
    queryFn: () => bots?.fetchScopes() ?? Promise.reject(new Error('no bots')),
    enabled: bots !== null
  })
}

/** The rooms of the owner a bot may be sent to: every joined room but the direct chats. */
export function useOwnChannels(): Room[] {
  const { app, accountKey } = useChatApp()
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  return entries.map(entry => entry.room).filter(room => room.kind !== 'direct')
}

/**
 * Tells in which of the channels the owner may invite people, which is what
 * it takes to bring a bot in. `null` while the rights are being read; a room
 * whose rights could not be read counts as « may not ».
 */
export function useInviteRights(
  channels: readonly Room[]
): ReadonlyMap<string, boolean> | null {
  const { app, accountKey } = useChatApp()
  const results = useQueries({
    queries: channels.map(room => permissionsQuery(app, accountKey, room.id))
  })
  if (results.some(result => result.isPending)) return null
  return new Map(
    channels.map((room, index) => [
      room.id,
      results[index]?.data?.canInvite === true
    ])
  )
}

/**
 * Gives the line of a bot row that says where the bot may go. A bot with no
 * limit, and one whose limit is still loading, reads « All my rooms »: it is
 * what a bot without a limit does.
 */
export function useScopeLine(): (bot: BotAccount) => string {
  const { t } = useI18n()
  const scopes = useBotScopes().data
  const channels = useOwnChannels()
  return bot => {
    const limit = scopes?.[bot.userId]
    if (!limit) return t('bots.scopeAll')
    const names = channels
      .filter(room => limit.rooms.includes(room.id))
      .map(room => `#${room.name}`)
    return names.length > 0
      ? t('bots.scopeOnly', { rooms: names.join(', ') })
      : t('bots.summaryNone')
  }
}
