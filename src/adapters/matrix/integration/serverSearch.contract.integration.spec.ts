import { describeServerSearchContract } from '@/application/ports/contracts/ServerSearch.contract'

import { startUser, waitFor, type ChatUser } from './chatUsers'

const RUN = String(Date.now())

describe('MatrixServerSearch', () => {
  let me: ChatUser | null = null
  afterAll(() => {
    me?.chat.stop()
  })

  describeServerSearchContract(async () => {
    me ??= await startUser(`serversearch${RUN}`)
    const user = me
    return {
      port: user.chat.serverSearch,
      userId: user.chat.client.getUserId() ?? '',
      makeRoom: async () => {
        const created = await user.chat.roomManagement.saveRoom({
          name: 'Server search',
          topic: '',
          kind: 'discussion',
          parentSpaceId: null
        })
        if (!created.ok) throw new Error(created.error)
        await waitFor(() =>
          Promise.resolve(user.chat.client.getRoom(created.roomId))
        )
        return created.roomId
      },
      send: async (roomId, text) => {
        await user.chat.client.sendMessage(roomId, {
          msgtype: 'm.text',
          body: text
        } as never)
      },
      settle: waitFor
    }
  })
})
