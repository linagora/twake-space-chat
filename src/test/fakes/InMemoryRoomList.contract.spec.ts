import { describeRoomListContract } from '@/application/ports/contracts/RoomList.contract'
import { aRoom } from '@/test/builders'

import { InMemoryChatRepository } from './InMemoryChatRepository'

const ROOM = '!room:test'

describe('InMemoryChatRepository as RoomList', () => {
  describeRoomListContract(() =>
    Promise.resolve({
      port: new InMemoryChatRepository({
        rooms: [aRoom({ id: ROOM }), aRoom({ id: '!other:test' })],
        readStates: [
          {
            roomId: ROOM,
            main: {
              unreadCount: 2,
              mentionCount: 1,
              latestEventId: '$e',
              mentions: [{ eventId: '$e', at: 1 }]
            },
            threads: []
          }
        ]
      }),
      roomId: ROOM,
      mentionId: '$e'
    })
  )
})
