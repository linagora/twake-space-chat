import { useQuery } from '@tanstack/react-query'
import { createContext, useContext } from 'react'

import { useChatApp } from './chatAppContext'

/** How often the counts of the visitors are read again. */
const REFRESH_MS = 30_000

/** `{ [eventId]: { [emoji]: count } }` of the visitors of the page (D122). */
const VisitorReactionsContext = createContext<
  Record<string, Record<string, number>>
>({})

export const VisitorReactionsProvider = VisitorReactionsContext.Provider

/** The counts of the visitors under one message; empty for most rooms. */
export function useVisitorReactionsOf(eventId: string): Record<string, number> {
  return useContext(VisitorReactionsContext)[eventId] ?? {}
}

/**
 * The reactions the visitors of the public page of a room gave its
 * messages (D122). Asked only for a room that has a public page.
 */
export function useVisitorReactions(
  roomId: string,
  eventIds: readonly string[],
  hasPublicPage: boolean
): Record<string, Record<string, number>> {
  const { app, accountKey } = useChatApp()
  const { data } = useQuery({
    queryKey: ['visitorReactions', accountKey, roomId, eventIds.join(',')],
    queryFn: () => app.pages.fetchVisitorReactions(roomId, eventIds),
    enabled: hasPublicPage && eventIds.length > 0,
    refetchInterval: REFRESH_MS
  })
  return data ?? {}
}
