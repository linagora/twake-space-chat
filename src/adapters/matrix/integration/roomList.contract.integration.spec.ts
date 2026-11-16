// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { describeRoomListContract } from '@/application/ports/contracts/RoomList.contract'

import { makeSharedRoom, startUser, type ChatUser } from './chatUsers'

const RUN = String(Date.now())

describe('MatrixRoomList', () => {
  const users: ChatUser[] = []
  afterAll(() => {
    for (const user of users) user.chat.stop()
  })

  describeRoomListContract(async () => {
    const id = `${RUN}${String(users.length)}`
    const me = await startUser(`roomlist${id}`)
    const other = await startUser(`roomlistother${id}`)
    users.push(me, other)
    return {
      port: me.chat.roomList,
      roomId: await makeSharedRoom(other, me, false)
    }
  })
})
