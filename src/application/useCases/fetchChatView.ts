import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type Message, type RoomInfo } from '@/domain/message'

export interface ChatView {
  info: RoomInfo
  messages: readonly Message[]
}

/** What the Chat screen shows for a room: its info panel and its messages. */
export type FetchChatView = (roomId: string) => Promise<ChatView | null>

export function makeFetchChatView(deps: {
  chatRepository: ChatRepository
}): FetchChatView {
  const { chatRepository } = deps

  return async roomId => {
    const [info, messages] = await Promise.all([
      chatRepository.fetchRoomInfo(roomId),
      chatRepository.fetchRoomMessages(roomId)
    ])
    return info ? { info, messages } : null
  }
}
