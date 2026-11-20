import { describeCallsContract } from '@/application/ports/contracts/Calls.contract'

import { InMemoryCalls } from './InMemoryCalls'

describe('InMemoryCalls', () => {
  describeCallsContract(() => {
    const port = new InMemoryCalls()
    port.encryptedRooms.add('!secret:test')
    return Promise.resolve({
      port,
      userId: '@me:test',
      roomId: '!room:test',
      encryptedRoomId: '!secret:test',
      unknownRoomId: '!nowhere:test',
      focusUrl: 'https://rtc.test/jwt',
      // The fake answers at once: nothing to wait for
      settle: async read => {
        const value = await read()
        if (!value) throw new Error('Not settled')
        return value
      }
    })
  })
})
