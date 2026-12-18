import { useQuery, type UseQueryResult } from '@tanstack/react-query'

import { type BotAccount, type BotOutcome } from '@/domain/botAccount'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'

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

export function useHasBots(): boolean {
  const { app } = useChatApp()
  const { data } = useBotList()
  return (
    app.bots !== null && !(data?.ok === false && data.error === 'unsupported')
  )
}
