import {
  createClient,
  EventStatus,
  EventType,
  MatrixEvent,
  Room,
  RoomEvent
} from 'matrix-js-sdk'

import { type SearchIndex } from '@/application/ports/SearchIndex'

import { feedSearchIndex } from './feedSearchIndex'

const ME = '@me:twake.app'
const ROOM_ID = '!room:twake.app'

test('indexes a message sent from here once the server gave its id (#459)', () => {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  const room = new Room(ROOM_ID, client, ME)
  jest.spyOn(client, 'getRoom').mockReturnValue(room)
  const saveEntries = jest.fn(() => Promise.resolve())
  const searchIndex: SearchIndex = {
    saveEntries,
    deleteEntry: () => Promise.resolve(),
    fetchMatches: () => Promise.resolve([])
  }
  feedSearchIndex(client, searchIndex)
  const event = new MatrixEvent({
    event_id: '$sent',
    room_id: ROOM_ID,
    sender: ME,
    type: EventType.RoomMessage,
    origin_server_ts: 1,
    content: { msgtype: 'm.text', body: 'quokkaword' }
  })

  event.setStatus(EventStatus.SENDING)
  client.emit(RoomEvent.LocalEchoUpdated, event, room, '~txn', null)
  expect(saveEntries).not.toHaveBeenCalled()

  event.setStatus(null)
  client.emit(
    RoomEvent.LocalEchoUpdated,
    event,
    room,
    '~txn',
    EventStatus.SENDING
  )
  expect(saveEntries).toHaveBeenCalledWith([
    expect.objectContaining({ messageId: '$sent' })
  ])
})
