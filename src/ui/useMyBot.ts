import { useQuery } from '@tanstack/react-query'

import { botOf, type MyBot, type MyBotAnswer } from '@/domain/bot'

import { useChatApp } from './chatAppContext'

/** The query of the assistant, refetched once its recovery is asked. */
export const myBotKey = (accountKey: string): string[] => ['myBot', accountKey]

/** What ToM answers for the assistant of the user (D27). */
export function useMyBotAnswer(): MyBotAnswer {
  const { app, accountKey } = useChatApp()
  const { data = null } = useQuery({
    queryKey: myBotKey(accountKey),
    queryFn: () => app.fetchMyBot?.() ?? Promise.resolve(null),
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

/** The direct room with the assistant of the user; null before or without. */
export function useMyAssistantRoomId(): string | null {
  const { app, accountKey } = useChatApp()
  const myBot = useMyBot()
  const { data = null } = useQuery({
    queryKey: assistantRoomKey(accountKey),
    enabled: myBot !== null && app.fetchMyAssistantRoomId !== null,
    queryFn: () => app.fetchMyAssistantRoomId?.() ?? Promise.resolve(null)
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
