import { type Timelines } from '@/application/ports/Timelines'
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
  timelines: Pick<
    Timelines,
    'fetchHasOlderMessages' | 'fetchRoomInfo' | 'fetchRoomMessages'
  >
}): FetchChatView {
  const { timelines } = deps

  return async roomId => {
    const [info, messages, hasOlderMessages] = await Promise.all([
      timelines.fetchRoomInfo(roomId),
      timelines.fetchRoomMessages(roomId),
      timelines.fetchHasOlderMessages(roomId)
    ])
    return info ? { info, messages, hasOlderMessages } : null
  }
}
