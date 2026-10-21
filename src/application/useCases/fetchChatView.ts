import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type Timelines } from '@/application/ports/Timelines'
import { withoutDeleted } from '@/domain/deletedChats'
import { type Message, type RoomInfo } from '@/domain/message'

import { renameSenders, type ContactNames } from './contactNames'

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
  /** What the user calls their contacts (D238); none when absent. */
  contactNames?: () => Promise<ContactNames>
}): FetchChatView {
  const { timelines, accountPrefs, contactNames } = deps

  return async roomId => {
    const [info, all, hasOlder, deleted, names] = await Promise.all([
      timelines.fetchRoomInfo(roomId),
      timelines.fetchRoomMessages(roomId),
      timelines.fetchHasOlderMessages(roomId),
      accountPrefs.fetchDeletedChats(),
      contactNames?.() ?? new Map<string, string>()
    ])
    // The history the user deleted stays hidden (D186); once some of the
    // loaded messages are hidden, what lies above them is too
    const messages = renameSenders(withoutDeleted(deleted, roomId, all), names)
    const hasOlderMessages = hasOlder && messages.length === all.length
    const peerName = info?.directUserId && names.get(info.directUserId)
    return info
      ? {
          info: peerName ? { ...info, name: peerName } : info,
          messages,
          hasOlderMessages
        }
      : null
  }
}
