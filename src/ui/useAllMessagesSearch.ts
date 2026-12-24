import { useQuery } from '@tanstack/react-query'

import { useChatApp } from './chatAppContext'
import { type ShowMoreState, useShowMore } from './useShowMore'

export function useAllMessagesSearch(
  queryKey: readonly unknown[],
  term: string,
  roomIds: readonly string[],
  isEnabled: boolean,
  // The words on screen, empty if too short: `term` lags behind while typing
  wanted: string
): ShowMoreState & { isIncomplete: boolean; isSearching: boolean } {
  const { app } = useChatApp()
  // Sorted: the key only moves with the rooms asked, not with their order
  const asked = [...roomIds].sort()
  const key = [...queryKey, term, asked]
  const words = key.slice(0, -1)
  const { data, isPlaceholderData, isPending } = useQuery({
    queryKey: key,
    queryFn: async () => ({
      ...(await app.messages.searchAllMessages(term, asked)),
      asked
    }),
    enabled: isEnabled,
    // A room joining or leaving the view must not blink the rows out, but the
    // rows of other words are never shown
    placeholderData: (former, query) =>
      JSON.stringify(query?.queryKey.slice(0, -1)) === JSON.stringify(words)
        ? former
        : undefined
  })
  const inView = new Set(asked)
  // The rooms of the answer on screen: its `next` token is theirs
  const shownFor = data?.asked ?? asked
  const pages = useShowMore(
    JSON.stringify(words),
    data,
    after => app.messages.searchAllMessages(term, shownFor, after),
    {
      canFetch: !isPlaceholderData,
      source: JSON.stringify(shownFor),
      // Rows of a room that left the view go before the new answer is there
      keep: message => inView.has(message.roomId)
    }
  )
  return {
    ...pages,
    isIncomplete: data?.isComplete === false,
    isSearching: wanted !== '' && (wanted !== term || isPending)
  }
}
