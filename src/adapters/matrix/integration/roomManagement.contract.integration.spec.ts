// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { describeRoomManagementContract } from '@/application/ports/contracts/RoomManagement.contract'

import { startUser, waitFor, type ChatUser } from './chatUsers'

const RUN = String(Date.now())

describe('MatrixRoomManagement', () => {
  const users: ChatUser[] = []
  afterAll(() => {
    for (const user of users) user.chat.stop()
  })

  describeRoomManagementContract(async () => {
    const id = `${RUN}${String(users.length)}`
    const me = await startUser(`contract${id}`)
    const other = await startUser(`contractother${id}`)
    users.push(me, other)
    const otherUserId = other.chat.client.getUserId() ?? ''
    return {
      port: me.chat.roomManagement,
      userId: me.chat.client.getUserId() ?? '',
      otherUserId,
      unknownUserId: `@nobody${id}:localhost`,
      otherJoins: async roomId => {
        await waitFor(async () =>
          (await other.chat.roomManagement.fetchInvites()).find(
            invite => invite.roomId === roomId
          )
        )
        await other.chat.roomManagement.saveInviteAnswer(roomId, true)
      },
      settle: waitFor
    }
  })
})
