import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult
} from '@tanstack/react-query'

import { botOf, type MyBot, type MyBotAnswer } from '@/domain/bot'

import { useChatApp } from './chatAppContext'

/** The query of the assistant, refetched once its recovery is asked. */
export const myBotKey = (accountKey: string): string[] => ['myBot', accountKey]

/** What ToM answers for the assistant of the user (D27). */
export function useMyBotAnswer(): MyBotAnswer {
  const { app, accountKey } = useChatApp()
  const { data = null } = useQuery({
    queryKey: myBotKey(accountKey),
    queryFn: () => app.assistant.fetchMyBot?.() ?? Promise.resolve(null),
    staleTime: Number.POSITIVE_INFINITY
  })
  return data
}

/** The assistant of the user, as ToM gives it (D27); null without one. */
export function useMyBot(): MyBot | null {
  return botOf(useMyBotAnswer())
}

/** The query of the direct room with the assistant, shared by the screens. */
export const assistantRoomKey = (accountKey: string): string[] => [
  'assistantRoom',
  accountKey
]

/**
 * Opens the direct room with the assistant of the user, then goes to
 * `onOpened`. ToM may no longer have the assistant (/delete): its answer is
 * read again then, so that the screens offer the activation instead (D147).
 */
export function useOpenMyAssistant(
  onOpened: (roomId: string) => void
): UseMutationResult<string, Error, void> {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const result = await app.assistant.openMyAssistant?.('pointer')
      if (!result?.ok) throw new Error(result?.error ?? 'no_assistant')
      return result.roomId
    },
    onSuccess: roomId => {
      queryClient.setQueryData(assistantRoomKey(accountKey), roomId)
      onOpened(roomId)
    },
    onError: error => {
      if (error.message === 'no_assistant') {
        void queryClient.invalidateQueries({ queryKey: myBotKey(accountKey) })
      }
    }
  })
}

/**
 * Activates the assistant of the user, on their request (D98): ToM creates
 * it, then its room opens and goes to `onOpened`. A failure keeps the answer
 * `not_activated`, so the user may try again.
 */
export function useActivateMyAssistant(
  onOpened: (roomId: string) => void
): UseMutationResult<string, Error, void> {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const result = await app.assistant.activateMyAssistant?.('pointer')
      if (!result?.ok) throw new Error(result?.error ?? 'no_assistant')
      return result.roomId
    },
    onSuccess: roomId => {
      queryClient.setQueryData(assistantRoomKey(accountKey), roomId)
      // Read again: ToM gives the assistant it created without a request
      void queryClient.invalidateQueries({ queryKey: myBotKey(accountKey) })
      onOpened(roomId)
    },
    onError: error => {
      // ToM has it already, its identity lost: the screens offer its recovery
      if (error.message === 'recovery_needed') {
        void queryClient.invalidateQueries({ queryKey: myBotKey(accountKey) })
      }
    }
  })
}

/** The direct room with the assistant of the user; null before or without. */
export function useMyAssistantRoomId(): string | null {
  const { app, accountKey } = useChatApp()
  const myBot = useMyBot()
  const { data = null } = useQuery({
    queryKey: assistantRoomKey(accountKey),
    enabled: myBot !== null && app.assistant.fetchMyAssistantRoomId !== null,
    queryFn: () =>
      app.assistant.fetchMyAssistantRoomId?.() ?? Promise.resolve(null)
  })
  return data
}

/**
 * Whether a person is the assistant of the user, or a room their
 * conversation with it: both are drawn with the icon of the assistant.
 */
export function useIsMyAssistant(): {
  isUser: (userId: string | null | undefined) => boolean
  isRoom: (roomId: string | null | undefined) => boolean
} {
  const myBot = useMyBot()
  const roomId = useMyAssistantRoomId()
  return {
    isUser: userId => myBot !== null && userId === myBot.userId,
    isRoom: id => roomId !== null && id === roomId
  }
}
