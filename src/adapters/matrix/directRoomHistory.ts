import { Direction, EventType, Filter, type MatrixClient } from 'matrix-js-sdk'

import { ignoreExpected } from '@/domain/expected'

/** `state_key` is missing from the type of the SDK. */
interface HistoryEvent {
  sender: string
  state_key?: string
  content: Record<string, unknown>
}

function ofTypes(types: string[]): Filter {
  const filter = new Filter(undefined)
  filter.setDefinition({ room: { timeline: { types } } })
  return filter
}

/** What the server said, by room, for each client: never across accounts (D373). */
const reads = new WeakMap<MatrixClient, Map<string, Promise<boolean>>>()

/**
 * Among the first membership events of the room, the invitation between the
 * two carried `is_direct`: the sync state no longer shows it once a member
 * renamed (case 10p). False when the server does not say. The history of a
 * room does not change: read once per room and client, a failed read asked
 * again next time.
 */
export function hasDirectInvitation(
  client: MatrixClient,
  roomId: string,
  pair: [string, string]
): Promise<boolean> {
  const known = reads.get(client) ?? new Map<string, Promise<boolean>>()
  reads.set(client, known)
  const cached = known.get(roomId)
  if (cached) return cached
  const read = readDirectInvitation(client, roomId, pair).catch(
    (error: unknown) => {
      ignoreExpected(
        error,
        'the server does not say, so nothing is read from it, and the read is asked again next time'
      )
      known.delete(roomId)
      return false
    }
  )
  known.set(roomId, read)
  return read
}

async function readDirectInvitation(
  client: MatrixClient,
  roomId: string,
  pair: [string, string]
): Promise<boolean> {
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
}
