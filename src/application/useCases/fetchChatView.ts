import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type Timelines } from '@/application/ports/Timelines'
import { withoutDeleted } from '@/domain/deletedChats'
import { type Message, type RoomInfo } from '@/domain/message'
import { toRoomLines, type RoomLine } from '@/domain/roomLine'

import { renameSenders, type ContactNames } from './contactNames'

/**
 * Pages read back, at most, when the sync window of a room holds no message.
 * ponytail: 10 pages of 30 events; a room with more state in a row shows the
 * « Load earlier » button
 */
const MAX_EMPTY_PAGES = 10

export interface ChatView {
  info: RoomInfo
  messages: readonly Message[]
  /** Created, added, joined, left, renamed, among the messages (UX-1). */
  lines: readonly RoomLine[]
  /** There is more history to load above the first message. */
  hasOlderMessages: boolean
  /** The view is around a message far back: the latest ones lie below it. */
  hasNewerMessages: boolean
  /** When the user deleted the earlier messages, which stay hidden (D186). */
  deletedBefore?: number
}

/** What the Chat screen shows for a room: its info panel and its messages. */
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
  /** What the user calls their contacts (D238); none when absent. */
  contactNames?: () => Promise<ContactNames>
  /** The listener of the suggestions (D102), none without one. */
  suggestionsUserId?: string | null
  /** The side service account, quiet like the listener. */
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
    // A sync window of state events alone (members a space adds in bursts)
    // while the room list shows the last message, asked to the server (#583):
    // read the history back to it, as nothing on an empty page would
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
    // The history the user deleted stays hidden (D186); once some of the
    // loaded messages are hidden, what lies above them is too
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
