import { describeServerSearchContract } from '@/application/ports/contracts/ServerSearch.contract'

import { InMemoryServerSearch } from './InMemoryServerSearch'

describe('InMemoryServerSearch', () => {
  describeServerSearchContract(() => {
    const userId = '@me:test'
    const fake = new InMemoryServerSearch()
    let rooms = 0
    let sent = 0
    return Promise.resolve({
      port: fake,
      userId,
      makeRoom: () => {
        rooms++
        return Promise.resolve(`!room${String(rooms)}:test`)
      },
      send: (roomId, text) => {
        sent++
        fake.entries.push({
          roomId,
          messageId: `$${String(sent)}`,
          senderId: userId,
          senderName: 'Me',
          text,
          sentAt: sent,
          hasFile: false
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
