import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult
} from '@tanstack/react-query'

import { botOf, type MyBot, type MyBotAnswer } from '@/domain/bot'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'

export const myBotKey = chatKeys.myBot

export function useMyBotAnswer(): MyBotAnswer {
  const { app, accountKey } = useChatApp()
  const { data = null } = useQuery({
    queryKey: myBotKey(accountKey),
    queryFn: () => app.assistant.fetchMyBot?.() ?? Promise.resolve(null),
    staleTime: Number.POSITIVE_INFINITY
  })
  return data
}

export function useMyBot(): MyBot | null {
  return botOf(useMyBotAnswer())
}

export const assistantRoomKey = chatKeys.assistantRoom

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
      void queryClient.invalidateQueries({ queryKey: myBotKey(accountKey) })
      onOpened(roomId)
    },
    onError: error => {
      if (error.message === 'recovery_needed') {
        void queryClient.invalidateQueries({ queryKey: myBotKey(accountKey) })
      }
    }
  })
}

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
