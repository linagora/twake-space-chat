import { Direction, EventType, Filter, type MatrixClient } from 'matrix-js-sdk'

import { POLL_START, RTC_NOTIFICATION_UNSTABLE } from '@/domain/extensions'

/**
 * What counts as a message: a room with only a sticker, a poll or a call
 * event is not empty. The same list as `MESSAGE_TYPES` of
 * synapse-module/migrate-direct.mjs: change both together.
 */
const MESSAGE_TYPES = [
  'm.room.message',
  'm.room.encrypted',
  'm.sticker',
  'm.poll.start',
  POLL_START,
  'm.call.invite',
  'm.rtc.notification',
  RTC_NOTIFICATION_UNSTABLE
]

/** `state_key` is missing from the type of the SDK. */
interface HistoryEvent {
  sender: string
  state_key?: string
  content: Record<string, unknown>
}

/** Pages read before giving up: a room longer than that is never proved empty. */
const MAX_PAGES = 20

function ofTypes(types: string[]): Filter {
  const filter = new Filter(undefined)
  filter.setDefinition({ room: { timeline: { types } } })
  return filter
}

/**
 * The events of these types in the whole history of the room, read on the
 * server (the sync holds a few): whether one of them is `found`. Throws when
 * the server does not answer or the history is too long.
 */
async function someEvent(
  client: MatrixClient,
  roomId: string,
  {
    types,
    limit,
    direction
  }: { types: string[]; limit: number; direction: Direction },
  found: (event: HistoryEvent) => boolean
): Promise<boolean> {
  let from: string | null = null
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const { chunk, end } = await client.createMessagesRequest(
      roomId,
      from,
      limit,
      direction,
      ofTypes(types)
    )
    if ((chunk as HistoryEvent[]).some(found)) return true
    if (!end) return false
    from = end
  }
  throw new Error('history too long to read')
}

/**
 * Among the first membership events of the room, the invitation between the
 * two carried `is_direct`: the sync state no longer shows it once a member
 * renamed (case 10p). False when the server does not say.
 */
export async function hasDirectInvitation(
  client: MatrixClient,
  roomId: string,
  pair: [string, string]
): Promise<boolean> {
  try {
    const { chunk } = await client.createMessagesRequest(
      roomId,
      null,
      10,
      Direction.Forward,
      ofTypes([EventType.RoomMember])
    )
    return (chunk as HistoryEvent[]).some(
      event =>
        event.content.membership === 'invite' &&
        event.content.is_direct === true &&
        pair.includes(event.state_key ?? '') &&
        pair.includes(event.sender)
    )
    // eslint-disable-next-line no-restricted-syntax -- expected: the server does not say, so nothing is read from it
  } catch {
    return false
  }
}

/**
 * Nothing was ever said in the room and nobody but the two was ever in it:
 * a duplicate that loses nothing when left. False when the server does not
 * say, so a room is never left on a guess.
 */
export async function isEmptyPairRoom(
  client: MatrixClient,
  roomId: string,
  pair: [string, string]
): Promise<boolean> {
  try {
    const spoken = await someEvent(
      client,
      roomId,
      { types: MESSAGE_TYPES, limit: 1, direction: Direction.Backward },
      () => true
    )
    return (
      !spoken &&
      !(await someEvent(
        client,
        roomId,
        {
          types: [EventType.RoomMember],
          limit: 100,
          direction: Direction.Forward
        },
        event => !pair.includes(event.state_key ?? '')
      ))
    )
    // eslint-disable-next-line no-restricted-syntax -- expected: the server does not say, so nothing is read from it
  } catch {
    return false
  }
}
