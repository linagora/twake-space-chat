import { describeScheduledMessagesContract } from '@/application/ports/contracts/ScheduledMessages.contract'

import { InMemoryScheduledMessages } from './InMemoryScheduledMessages'

describe('InMemoryScheduledMessages as ScheduledMessages', () => {
  describeScheduledMessagesContract(() => {
    // One server, read by both devices of the account
    const server = new InMemoryScheduledMessages({
      encryptedRoomIds: ['!secret:test']
    })
    return Promise.resolve({
      port: server,
      otherDevice: server,
      roomId: '!room:test',
      otherRoomId: '!other:test',
      encryptedRoomId: '!secret:test',
      // The fake answers at once: nothing to wait for
      settle: async read => {
        const value = await read()
        if (!value) throw new Error('Not settled')
        return value
      }
    })
  })

  it('says a homeserver without delayed events cannot schedule, and refuses', async () => {
    const server = new InMemoryScheduledMessages({ isSupported: false })

    expect(await server.fetchCanSchedule()).toBe(false)
    expect(
      await server.saveScheduledMessage('!room:test', 'later', Date.now() + 1)
    ).toEqual({ ok: false, error: 'unsupported' })
  })
})
