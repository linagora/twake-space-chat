import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type Timelines } from '@/application/ports/Timelines'
import { withoutDeleted } from '@/domain/deletedChats'
import { type Message, type RoomInfo } from '@/domain/message'
import { toRoomLines, type RoomLine } from '@/domain/roomLine'

import { renameSenders, type ContactNames } from './contactNames'

const MAX_EMPTY_PAGES = 10

export interface ChatView {
  info: RoomInfo
  messages: readonly Message[]
  lines: readonly RoomLine[]
  hasOlderMessages: boolean
  hasNewerMessages: boolean
  deletedBefore?: number
}

export type FetchChatView = (
  roomId: string,
  anchorEventId?: string
) => Promise<ChatView | null>

export function makeFetchChatView(deps: {
  timelines: Pick<
    Timelines,
    | 'fetchHasOlderMessages'
    | 'fetchHasNewerMessages'
    | 'fetchRoomInfo'
    | 'fetchRoomMessages'
    | 'fetchRoomEvents'
    | 'saveOlderMessages'
  >
  accountPrefs: Pick<AccountPrefs, 'fetchDeletedChats'>
  contactNames?: () => Promise<ContactNames>
  suggestionsUserId?: string | null
  sideServiceUserId?: string | null
}): FetchChatView {
  const {
    timelines,
    accountPrefs,
    contactNames,
    suggestionsUserId = null,
    sideServiceUserId = null
  } = deps

  return async (roomId, anchorEventId) => {
    const [info, firstAll, firstHasOlder, deleted, names, events, hasNewer] =
      await Promise.all([
        timelines.fetchRoomInfo(roomId),
        timelines.fetchRoomMessages(roomId, anchorEventId),
        timelines.fetchHasOlderMessages(roomId, anchorEventId),
        accountPrefs.fetchDeletedChats(),
        contactNames?.() ?? new Map<string, string>(),
        timelines.fetchRoomEvents(roomId, anchorEventId),
        timelines.fetchHasNewerMessages(roomId, anchorEventId)
      ])
    let [all, hasOlder] = [firstAll, firstHasOlder]
    for (
      let page = 0;
      info && all.length === 0 && hasOlder && page < MAX_EMPTY_PAGES;
      page += 1
    ) {
      if (!(await timelines.saveOlderMessages(roomId, anchorEventId)).ok) break
      ;[all, hasOlder] = await Promise.all([
        timelines.fetchRoomMessages(roomId, anchorEventId),
        timelines.fetchHasOlderMessages(roomId, anchorEventId)
      ])
    }
    const messages = renameSenders(withoutDeleted(deleted, roomId, all), names)
    const hasOlderMessages = hasOlder && messages.length === all.length
    const peerName =
      info?.directUserId && !info.hasName && names.get(info.directUserId)
    return info
      ? {
          info: peerName ? { ...info, name: peerName } : info,
          messages,
          lines: toRoomLines(
            events,
            messages.map(message => message.sentAt),
            [suggestionsUserId, sideServiceUserId],
            deleted,
            roomId
          ),
          hasOlderMessages,
          hasNewerMessages: hasNewer,
          ...(deleted[roomId] && { deletedBefore: deleted[roomId].before_ts })
        }
      : null
  }
}
