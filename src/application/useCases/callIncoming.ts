import { type Calls } from '@/application/ports/Calls'
import { type RoomList } from '@/application/ports/RoomList'
import { type CallRing, isRinging, ringAsks } from '@/domain/call'

import { type CallState } from './callState'

interface IncomingDeps {
  calls: Calls
  roomList: Pick<RoomList, 'fetchRoomList'>
  state: CallState
}

interface RingContext {
  ownUserId: string
  rings: readonly CallRing[]
  directIds: ReadonlySet<string>
  now: number
}

const forgetEnded = (state: CallState, activeIds: readonly string[]): void => {
  for (const roomId of state.attended) {
    // Not the call going on: its members may not have reached the room yet
    if (!activeIds.includes(roomId) && state.session?.roomId !== roomId) {
      state.attended.delete(roomId)
    }
  }
}

const fetchDirectIds = async (
  roomList: IncomingDeps['roomList']
): Promise<Set<string>> =>
  new Set(
    (await roomList.fetchRoomList())
      .filter(item => item.room.kind === 'direct')
      .map(item => item.room.id)
  )

const ringingRoom = async (
  d: IncomingDeps,
  context: RingContext,
  roomId: string
): Promise<string | null> => {
  const { ownUserId } = context
  const members = await d.calls.fetchCallMembers(roomId)
  return !d.state.attended.has(roomId) &&
    isRinging(
      members,
      ownUserId,
      ringAsks(
        context.rings.find(ring => ring.roomId === roomId),
        members,
        ownUserId,
        context.directIds.has(roomId),
        context.now
      ),
      d.state.session?.roomId === roomId,
      await d.calls.fetchLeftAt(roomId, ownUserId)
    )
    ? roomId
    : null
}

/** The direct conversations where someone calls the user. */
export const fetchIncomingCalls = async (
  d: IncomingDeps,
  ownUserId: string
): Promise<readonly string[]> => {
  const roomIds = await d.calls.fetchActiveCallRoomIds()
  forgetEnded(d.state, roomIds)
  if (roomIds.length === 0) return []
  // A call rings while the ring of whoever started it lasts, unless the
  // user declined it (ringAsks)
  const directIds = await fetchDirectIds(d.roomList)
  const rings = await d.calls.fetchRings()
  const context = { ownUserId, rings, directIds, now: Date.now() }
  const ringing = await Promise.all(
    roomIds.map(roomId => ringingRoom(d, context, roomId))
  )
  return ringing.filter((roomId): roomId is string => roomId !== null)
}
