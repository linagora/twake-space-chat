import { type QueryClient } from '@tanstack/react-query'

import { type ChatApp } from '@/app/createChatApp'
import { type BotAccount, type BotOutcome } from '@/domain/botAccount'
import { type Room } from '@/domain/room'

import { inviteBotInto } from './inviteBot'
import { chatKeys } from './queries'

/**
 * Saves where a bot may go, tracks it, then invites the bot into `toInvite`
 * (only for a limited bot). The scope is written first: an invitation that
 * fails leaves it in place, and its room name comes back in `notInvited`.
 *
 * Used by: BotScopeDialog.
 */
export async function saveBotScope({
  app,
  bots,
  queryClient,
  accountKey,
  bot,
  rooms,
  toInvite
}: {
  app: ChatApp
  bots: NonNullable<ChatApp['bots']>
  queryClient: QueryClient
  accountKey: string
  bot: BotAccount
  rooms: readonly string[] | null
  toInvite: readonly Room[]
}): Promise<BotOutcome<{ notInvited: string[] }>> {
  const saved = await bots.saveScope(bot.userId, rooms)
  if (!saved.ok) return { ok: false, error: 'request_failed' }
  await queryClient.invalidateQueries({
    queryKey: chatKeys.botScopes(accountKey)
  })
  app.tracking.trackUiAction({
    name: 'bot_scope_saved',
    rooms: rooms?.length ?? null,
    input: 'pointer'
  })
  const failed =
    rooms === null ? [] : await inviteBotInto(app, bot.userId, toInvite)
  return { ok: true, notInvited: failed.map(room => room.name) }
}
