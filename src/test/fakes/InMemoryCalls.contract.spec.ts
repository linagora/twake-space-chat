import { describeCallsContract } from '@/application/ports/contracts/Calls.contract'

import { InMemoryCalls } from './InMemoryCalls'

describe('InMemoryCalls', () => {
  describeCallsContract(() =>
    Promise.resolve({
      port: new InMemoryCalls(),
      userId: '@me:test',
      roomId: '!room:test',
      unknownRoomId: '!nowhere:test',
      focusUrl: 'https://rtc.test/jwt',
      // The fake answers at once: nothing to wait for
      settle: async read => {
        const value = await read()
        if (!value) throw new Error('Not settled')
        return value
      }
    })
  )
})
