import { describeRoomManagementContract } from '@/application/ports/contracts/RoomManagement.contract'

import { InMemoryRoomManagement } from './InMemoryRoomManagement'

describe('InMemoryRoomManagement', () => {
  describeRoomManagementContract(() => {
    const userId = '@me:test'
    const fake = new InMemoryRoomManagement(userId)
    fake.unknownUsers.add('@nobody:test')
    return Promise.resolve({
      port: fake,
      userId,
      otherUserId: '@other:test',
      unknownUserId: '@nobody:test',
      otherJoins: roomId => {
        fake.memberJoins(roomId, '@other:test')
        return Promise.resolve()
      },
      settle: async read => {
        const value = await read()
        if (!value) throw new Error('Not settled')
        return value
      }
    })
  })
})
