import { describeRoomManagementContract } from '@/application/ports/contracts/RoomManagement.contract'
import { NO_PERMISSIONS } from '@/domain/roomManagement'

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
      otherSpace: () => {
        const spaceId = '!otherspace'
        fake.permissions.set(spaceId, NO_PERMISSIONS)
        return Promise.resolve(spaceId)
      },
      linkChildOnly: (spaceId, roomId) => {
        fake.spaceChildren.set(spaceId, [
          ...(fake.spaceChildren.get(spaceId) ?? []),
          {
            roomId,
            name: roomId,
            topic: null,
            avatarUrl: null,
            memberCount: 1,
            isSpace: false,
            isJoined: true,
            isJoinable: true
          }
        ])
        return Promise.resolve()
      },
      seenListed: () => Promise.resolve(),
      // The fake keeps no allow list: a restricted room allows the spaces that list it
      joinRulesOf: roomId => {
        const { joinRule } = fake.access.get(roomId) ?? { joinRule: 'invite' }
        const restricted = joinRule === 'other'
        return Promise.resolve({
          joinRule: restricted ? 'restricted' : joinRule,
          allowedSpaces: restricted
            ? [...fake.spaceChildren]
                .filter(([, kids]) => kids.some(k => k.roomId === roomId))
                .map(([id]) => id)
            : []
        })
      },
      setDefaultLevels: (roomId, { usersDefault }) => {
        fake.permissions.set(roomId, {
          ...(fake.permissions.get(roomId) ?? NO_PERMISSIONS),
          defaultLevel: usersDefault
        })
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
