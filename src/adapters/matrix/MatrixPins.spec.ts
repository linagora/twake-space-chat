import { EventType, MatrixEvent } from 'matrix-js-sdk'

import { type MatrixMessageSender } from './MatrixMessageSender'
import { MatrixPins } from './MatrixPins'
import { makeEvent, makeRoom, ME, ROOM_ID } from './testing'

describe('MatrixPins', () => {
  it('says which thread a pinned reply is in, not for a message of the room', async () => {
    const room = makeRoom()
    await room.addLiveEvents(
      [
        new MatrixEvent({
          event_id: '$pins',
          room_id: ROOM_ID,
          sender: ME,
          type: EventType.RoomPinnedEvents,
          state_key: '',
          origin_server_ts: 3,
          content: { pinned: ['$root', '$reply'] }
        })
      ],
      { addToState: true }
    )
    const events: Record<string, MatrixEvent> = {
      $root: makeEvent('$root', ME, 'root'),
      $reply: makeEvent('$reply', ME, 'in the thread', '$root', 2)
    }
    const client = room.client
    jest.spyOn(client, 'getRoom').mockReturnValue(room)
    jest.spyOn(client, 'getUserId').mockReturnValue(ME)
    // Out of the timeline: both are fetched from the server
    jest
      .spyOn(client, 'fetchRoomEvent')
      .mockImplementation((_room, id) =>
        Promise.resolve(events[id]?.event ?? {})
      )
    jest.spyOn(client, 'decryptEventIfNeeded').mockResolvedValue(undefined)
    const pins = new MatrixPins(
      client,
      // eslint-disable-next-line no-restricted-syntax -- reading sends nothing
      {} as unknown as MatrixMessageSender,
      () => undefined
    )

    const { messages } = await pins.fetchPins(ROOM_ID)

    expect(
      messages.map(message => ({ id: message.id, threadId: message.threadId }))
    ).toEqual([
      { id: '$reply', threadId: '$root' },
      { id: '$root', threadId: undefined }
    ])
  })
})
