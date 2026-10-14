import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type Timelines } from '@/application/ports/Timelines'
import { withoutDeleted } from '@/domain/deletedChats'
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
  accountPrefs: Pick<AccountPrefs, 'fetchDeletedChats'>
}): FetchChatView {
  const { timelines, accountPrefs } = deps

  return async roomId => {
    const [info, all, hasOlder, deleted] = await Promise.all([
      timelines.fetchRoomInfo(roomId),
      timelines.fetchRoomMessages(roomId),
      timelines.fetchHasOlderMessages(roomId),
      accountPrefs.fetchDeletedChats()
    ])
    // The history the user deleted stays hidden (Dxxx); once some of the
    // loaded messages are hidden, what lies above them is too
    const messages = withoutDeleted(deleted, roomId, all)
    const hasOlderMessages = hasOlder && messages.length === all.length
    return info ? { info, messages, hasOlderMessages } : null
  }
}
