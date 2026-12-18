import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type RoomRequestError } from '@/application/ports/ChatRepository'
import { type BotScopes } from '@/domain/botScopes'
import { type Result } from '@/domain/result'

interface Deps {
  accountPrefs: AccountPrefs
}

export function makeFetchBotScopes({
  accountPrefs
}: Deps): () => Promise<BotScopes> {
  return () => accountPrefs.fetchBotScopes()
}

/** `null` lifts the limit of the bot; a list (even empty) limits it to those rooms. */
export function makeSaveBotScope({ accountPrefs }: Deps) {
  return async (
    botId: string,
    rooms: readonly string[] | null
  ): Promise<Result<RoomRequestError>> => {
    const { [botId]: _replaced, ...others } =
      await accountPrefs.fetchBotScopes()
    return accountPrefs.saveBotScopes(
      rooms === null
        ? others
        : { ...others, [botId]: { rooms: [...new Set(rooms)] } }
    )
  }
}
