import { describeForumContract } from '@/application/ports/contracts/Forum.contract'

import { InMemoryForum } from './InMemoryForum'

describe('InMemoryForum as Forum', () => {
  describeForumContract(() => {
    const userId = '@me:test'
    const fake = new InMemoryForum(userId, ['!room:test', '!other:test'])
    return Promise.resolve({
      port: fake,
      memberPort: new InMemoryForum('@member:test', ['!room:test'], false),
      userId,
      roomId: '!room:test',
      otherRoomId: '!other:test',
      otherVotes: (_roomId, postId) => {
        fake.voteAs('@other:test', postId)
        return Promise.resolve()
      },
      // The fake answers at once: nothing to wait for
      settle: async read => {
        const value = await read()
        if (!value) throw new Error('Not settled')
        return value
      }
    })
  })
})
