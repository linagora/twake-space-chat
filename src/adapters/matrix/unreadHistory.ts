import { type MatrixClient, type Room } from 'matrix-js-sdk'

import { type FetchOlderMessagesError } from '@/application/ports/ChatRepository'
import { type Result } from '@/domain/result'

import { isMessage } from './isShownMessage'
import { eventsOf, mainTimelineOf } from './mainTimeline'
import { ownReadEventIds } from './ownReadReceipt'
import { hasHistoryBeyond } from './readMessages'
import { type TimelineChains } from './timelineChain'

/** About how many messages the load holds at most: a room costs no more. */
const MAX_HELD = 300
/**
 * Events asked per request: large, to limit the requests; never under a
 * usual page, as states and reactions take room in it too.
 */
const MAX_PAGE = 100
const MIN_PAGE = 30
/** Requests at most, for a history of events that are no message. */
const MAX_PAGES = 20

/**
 * Pages the main timeline of a room back until it holds where the user
 * stopped (a read receipt, D510, or their own last message), the start of
 * the room, or about 300 messages. No request when it already does.
 *
 * Used by: MatrixTimelines (`saveUnreadHistory`).
 */
export async function loadUnreadHistory(
  client: MatrixClient,
  chains: TimelineChains,
  room: Room,
  notify: () => void
): Promise<Result<FetchOlderMessagesError>> {
  const userId = client.getSafeUserId()
  let pages = 0
  let result: Result<FetchOlderMessagesError> = { ok: true }
  while (result.ok && pages < MAX_PAGES) {
    const size = nextPageSize(room, userId)
    if (size === 0) break
    result = await chains.paginate(room, undefined, true, size)
    pages += 1
  }
  // The counts are over the events held: read again with the older ones
  if (pages > 0) notify()
  return result
}

/** How many events to ask next; 0 when there is nothing more to load. */
function nextPageSize(room: Room, userId: string): number {
  const chain = mainTimelineOf(room)
  const oldest = chain[0]
  if (!oldest || !hasHistoryBeyond(oldest)) return 0
  const events = eventsOf(chain)
  const receipts = new Set(ownReadEventIds(room, userId))
  let held = 0
  for (const event of events) {
    const isOwn = event.getSender() === userId
    if (receipts.has(event.getId() ?? '')) return 0
    if (isMessage(event)) {
      if (isOwn) return 0
      held += 1
    }
  }
  return held < MAX_HELD
    ? Math.max(MIN_PAGE, Math.min(MAX_PAGE, MAX_HELD - held))
    : 0
}
