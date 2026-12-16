// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { describeForumContract } from '@/application/ports/contracts/Forum.contract'

import { buildCreateRoomOptions } from '../MatrixRoomManagement'
import { startUser, waitFor, type ChatUser } from './chatUsers'

const RUN = String(Date.now())

describe('MatrixForum', () => {
  const users: ChatUser[] = []
  afterAll(() => {
    for (const user of users) user.chat.stop()
  })

  describeForumContract(async () => {
    const id = `${RUN}${String(users.length)}`
    const me = await startUser(`forum${id}`)
    const other = await startUser(`forumother${id}`)
    users.push(me, other)
    const otherUserId = other.chat.client.getUserId() ?? ''

    // A forum room made as the app makes it, that the other member joined
    const makeForumRoom = async (name: string): Promise<string> => {
      const { room_id: roomId } = await me.chat.client.createRoom({
        ...buildCreateRoomOptions({
          name,
          topic: '',
          kind: 'forum',
          parentSpaceId: null
        }),
        invite: [otherUserId]
      })
      await other.chat.client.joinRoom(roomId)
      for (const user of [me, other]) {
        await waitFor(() => Promise.resolve(user.chat.client.getRoom(roomId)))
      }
      return roomId
    }

    return {
      port: me.chat.forum,
      memberPort: other.chat.forum,
      userId: me.chat.client.getUserId() ?? '',
      roomId: await makeForumRoom('Forum'),
      otherRoomId: await makeForumRoom('Other forum'),
      otherVotes: async (roomId, postId) => {
        const voted = await other.chat.forum.saveVote(roomId, postId, true)
        if (!voted.ok) throw new Error(voted.error)
      },
      settle: waitFor
    }
  })
})
