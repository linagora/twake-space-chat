import { useQuery } from '@tanstack/react-query'

import { type MyBot } from '@/domain/bot'

import { useChatApp } from './chatAppContext'

/** The assistant of the user, as ToM gives it (D27); null without one. */
export function useMyBot(): MyBot | null {
  const { app, accountKey } = useChatApp()
  const { data = null } = useQuery({
    queryKey: ['myBot', accountKey],
    queryFn: () => app.fetchMyBot?.() ?? Promise.resolve(null),
    staleTime: Number.POSITIVE_INFINITY
  })
  return data
}
