import {
  EventTimeline,
  MatrixError,
  type MatrixClient,
  MatrixEvent,
  createClient
} from 'matrix-js-sdk'

import { MatrixRoomManagement } from './MatrixRoomManagement'
import { makeRoom, ROOM_ID } from './testing'

// saveRoomSpace(roomId, spaceId | null): the room joins the space (Matrix
// spaces: m.space.child in the space, m.space.parent in the room), its former
// link goes, the join rules stay as they are

const NEW = '!new:twake.app'
const OLD = '!old:twake.app'

/** The room, with these parents already set (an empty content = removed). */
function roomWithParents(
  parents: Record<string, object>
): ReturnType<typeof makeRoom> {
  const room = makeRoom()
  room
    .getLiveTimeline()
    .getState(EventTimeline.FORWARDS)
    ?.setStateEvents(
      Object.entries(parents).map(
        ([spaceId, content]) =>
          new MatrixEvent({
            type: 'm.space.parent',
            state_key: spaceId,
            sender: '@alice:twake.app',
            event_id: `$parent${spaceId}`,
            room_id: ROOM_ID,
            content
          })
      )
    )
  return room
}

function setup(
  parents: Record<string, object>,
  fails?: (type: string, key: string) => boolean
): {
  send: jest.SpiedFunction<MatrixClient['sendStateEvent']>
  rooms: MatrixRoomManagement
} {
  const fake = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: '@alice:twake.app'
  })
  jest
    .spyOn(fake, 'getRoom')
    .mockImplementation(id =>
      id === ROOM_ID ? roomWithParents(parents) : null
    )
  const send = jest
    .spyOn(fake, 'sendStateEvent')
    .mockImplementation(((
      _room: string,
      type: string,
      _c: object,
      key: string
    ) =>
      fails?.(type, key)
        ? Promise.reject(new MatrixError({ errcode: 'M_FORBIDDEN' }, 403))
        : Promise.resolve({ event_id: '$e' })) as never)
  return { send, rooms: new MatrixRoomManagement(fake) }
}

describe('MatrixRoomManagement.saveRoomSpace', () => {
  it('links a room without a space: m.space.child in the space, m.space.parent in the room', async () => {
    const { send, rooms } = setup({})

    await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
      ok: true
    })

    expect(send.mock.calls).toEqual([
      [NEW, 'm.space.child', { via: ['twake.app'] }, ROOM_ID],
      [ROOM_ID, 'm.space.parent', { via: ['twake.app'], canonical: true }, NEW]
    ])
  })

  it('removes the former child and parent links, after the new ones are set', async () => {
    const { send, rooms } = setup({
      [OLD]: { via: ['twake.app'], canonical: true }
    })

    await rooms.saveRoomSpace(ROOM_ID, NEW)

    expect(send.mock.calls).toEqual([
      [NEW, 'm.space.child', { via: ['twake.app'] }, ROOM_ID],
      [ROOM_ID, 'm.space.parent', { via: ['twake.app'], canonical: true }, NEW],
      [OLD, 'm.space.child', {}, ROOM_ID],
      [ROOM_ID, 'm.space.parent', {}, OLD]
    ])
  })

  it('takes the room out of its space on null, and sends nothing without a former space', async () => {
    const linked = setup({ [OLD]: { via: ['twake.app'] } })
    const alone = setup({})

    await linked.rooms.saveRoomSpace(ROOM_ID, null)
    await expect(alone.rooms.saveRoomSpace(ROOM_ID, null)).resolves.toEqual({
      ok: true
    })

    expect(linked.send.mock.calls).toEqual([
      [OLD, 'm.space.child', {}, ROOM_ID],
      [ROOM_ID, 'm.space.parent', {}, OLD]
    ])
    expect(alone.send).not.toHaveBeenCalled()
  })

  it('ignores a parent that was already removed (empty content)', async () => {
    const { send, rooms } = setup({ [OLD]: {} })

    await rooms.saveRoomSpace(ROOM_ID, NEW)

    expect(send).toHaveBeenCalledTimes(2)
  })

  it('does nothing when the room is already in that space', async () => {
    const { send, rooms } = setup({
      [NEW]: { via: ['twake.app'], canonical: true }
    })

    await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
      ok: true
    })

    expect(send).not.toHaveBeenCalled()
  })

  it('never changes the join rules', async () => {
    const { send, rooms } = setup({ [OLD]: { via: ['twake.app'] } })

    await rooms.saveRoomSpace(ROOM_ID, NEW)

    expect(send.mock.calls.map(call => call[1])).not.toContain(
      'm.room.join_rules'
    )
  })

  it('answers forbidden and keeps the former link when the new space refuses', async () => {
    const { send, rooms } = setup(
      { [OLD]: { via: ['twake.app'] } },
      (type, key) => type === 'm.space.child' && key === ROOM_ID
    )

    await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
      ok: false,
      error: 'forbidden'
    })

    expect(send.mock.calls.map(call => call[0] + call[1])).toEqual([
      NEW + 'm.space.child'
    ])
  })
})
