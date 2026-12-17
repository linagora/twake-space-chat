import { type QueryClient, type QueryKey } from '@tanstack/react-query'

import { type ChatView } from '@/application/useCases/fetchChatView'
import { type Message } from '@/domain/message'
import { withToggledReaction } from '@/domain/reactionToggle'
import { type Result } from '@/domain/result'

export async function toggleReactionAtOnce(
  queryClient: QueryClient,
  where: { accountKey: string; roomId: string; userId: string },
  messageId: string,
  key: string,
  send: () => Promise<Result<string>>
): Promise<Result<string>> {
  const { accountKey, roomId, userId } = where
  const views: QueryKey = ['chat-view', accountKey, roomId]
  const threads: QueryKey = ['thread', accountKey, roomId]
  void queryClient.cancelQueries({ queryKey: views })
  void queryClient.cancelQueries({ queryKey: threads })
  const kept = [
    ...queryClient.getQueriesData({ queryKey: views }),
    ...queryClient.getQueriesData({ queryKey: threads })
  ]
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
