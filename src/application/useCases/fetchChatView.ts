import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type Message, type RoomInfo } from '@/domain/message'

export interface ChatView {
  info: RoomInfo
  messages: readonly Message[]
  /** There is more history to load above the first message. */
  hasOlderMessages: boolean
}

/** What the Chat screen shows for a room: its info panel and its messages. */
export type FetchChatView = (roomId: string) => Promise<ChatView | null>

export function makeFetchChatView(deps: {
  chatRepository: Pick<
    ChatRepository,
    'fetchHasOlderMessages' | 'fetchRoomInfo' | 'fetchRoomMessages'
  >
}): FetchChatView {
  const { chatRepository } = deps

  return async roomId => {
    const [info, messages, hasOlderMessages] = await Promise.all([
      chatRepository.fetchRoomInfo(roomId),
      chatRepository.fetchRoomMessages(roomId),
      chatRepository.fetchHasOlderMessages(roomId)
    ])
    return info ? { info, messages, hasOlderMessages } : null
  }
}
