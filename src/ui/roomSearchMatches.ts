import { useQuery, type QueryClient } from '@tanstack/react-query'

/**
 * The messages a search of the room found, newest first, shared by the
 * search of the info panel and the bar under the header of the room.
 */
export interface RoomSearchMatches {
  query: string
  messageIds: readonly string[]
}

const key = (accountKey: string, roomId: string): unknown[] => [
  'roomSearchMatches',
  accountKey,
  roomId
]

// ponytail: the query cache as a small shared store; a context if it grows
export function useRoomSearchMatches(
  accountKey: string,
  roomId: string
): RoomSearchMatches | null {
  const { data = null } = useQuery<RoomSearchMatches | null>({
    queryKey: key(accountKey, roomId),
    queryFn: () => null,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY
  })
  return data
}

export function setRoomSearchMatches(
  queryClient: QueryClient,
  accountKey: string,
  roomId: string,
  matches: RoomSearchMatches | null
): void {
  queryClient.setQueryData(key(accountKey, roomId), matches)
}
