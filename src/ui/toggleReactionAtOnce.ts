import { type QueryClient, type QueryKey } from '@tanstack/react-query'

import { type ChatView } from '@/application/useCases/fetchChatView'
import { type Message } from '@/domain/message'
import { withToggledReaction } from '@/domain/reactionToggle'
import { type Result } from '@/domain/result'

/**
 * Toggles a reaction of the user and shows it at once, before the server
 * answers (Clément, 2026-11-23).
 *
 * How it works: an optimistic update of the TanStack Query cache. It cancels
 * the reads in flight of the room (they would overwrite it), keeps what the
 * room's views and threads held, writes the toggled reaction into each of
 * them (`setQueriesData`, every anchor of the view and every thread), then
 * sends. Refused, the kept data goes back; taken, the next refresh of the
 * room (LiveUpdates) replaces the placeholder id with the server's.
 * Without it a removal waited the server and the sync: matrix-js-sdk, in
 * « chronological » pending order, never marks a reaction locally redacted.
 *
 * Used by: useMessageActions (`onReact`, the pills and the quick reactions).
 *
 * @returns the answer of `send`
 */
export async function toggleReactionAtOnce(
  queryClient: QueryClient,
  where: { accountKey: string; roomId: string; userId: string },
  messageId: string,
  key: string,
  send: () => Promise<Result<string>>
): Promise<Result<string>> {
  const { accountKey, roomId, userId } = where
  // Prefixes: the view with or without its anchor, each thread of the room
  const views: QueryKey = ['chat-view', accountKey, roomId]
  const threads: QueryKey = ['thread', accountKey, roomId]
  // Not awaited: the cancel reverts at once, and the write must land within
  // the click, so that its render is scheduled before anything else
  void queryClient.cancelQueries({ queryKey: views })
  void queryClient.cancelQueries({ queryKey: threads })
  const kept = [
    ...queryClient.getQueriesData({ queryKey: views }),
    ...queryClient.getQueriesData({ queryKey: threads })
  ]
  // The user's name comes with the next refresh; the id is enough till then
  const user = { userId, name: userId, avatarUrl: null }
  const toggle = (messages: readonly Message[]): readonly Message[] =>
    withToggledReaction(messages, messageId, key, user)
  queryClient.setQueriesData<ChatView | null>({ queryKey: views }, view =>
    view ? { ...view, messages: toggle(view.messages) } : view
  )
  queryClient.setQueriesData<readonly Message[]>(
    { queryKey: threads },
    messages => messages && toggle(messages)
  )
  const result = await send()
  if (!result.ok)
    for (const [queryKey, data] of kept)
      queryClient.setQueryData(queryKey, data)
  return result
}
