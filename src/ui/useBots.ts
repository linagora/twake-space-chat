import { useQuery, type UseQueryResult } from '@tanstack/react-query'

import { type BotAccount, type BotOutcome } from '@/domain/botAccount'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'

/**
 * The bot accounts of the user (D946), as `app.bots.list` answers: the
 * outcome itself, so that the screens tell « unsupported » from a failure.
 * Idle without the side service (`app.bots` is null).
 *
 * Used by: SettingsScreen (does the entry show), BotsSetting.
 */
export function useBotList(): UseQueryResult<
  BotOutcome<{ bots: BotAccount[] }>
> {
  const { app, accountKey } = useChatApp()
  const { bots } = app
  return useQuery({
    queryKey: chatKeys.bots(accountKey),
    queryFn: () => bots?.list() ?? Promise.reject(new Error('no bots')),
    enabled: bots !== null
  })
}

/**
 * Whether Settings offers « Bots »: the side service answers for them. While
 * it has not answered, or when it failed, the entry shows (the page says why
 * and offers « Retry »); a deployment without bots (404) hides it.
 */
export function useHasBots(): boolean {
  const { app } = useChatApp()
  const { data } = useBotList()
  return (
    app.bots !== null && !(data?.ok === false && data.error === 'unsupported')
  )
}
