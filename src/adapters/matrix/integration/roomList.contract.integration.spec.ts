import { describeRoomListContract } from '@/application/ports/contracts/RoomList.contract'

import { makeSharedRoom, startUser, waitFor, type ChatUser } from './chatUsers'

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
    const roomId = await makeSharedRoom(other, me, false)
    const text = `roomlist${id} look`
    await other.chat.messageSender.saveMessage(roomId, text, {
      mentions: [
        {
          userId: me.chat.client.getUserId() ?? '',
          name: `roomlist${id}`
        }
      ]
    })
    const mentionId = await waitFor(async () => {
      const state = await me.chat.roomList.fetchRoomReadState(roomId)
      const messages = await me.chat.timelines.fetchRoomMessages(roomId)
      return state?.main.mentionCount === 1
        ? messages.find(message => message.text.includes('look'))?.id
        : null
    })
    const encryptedRoomId = await makeSharedRoom(other, me, true)
    await waitFor(async () =>
      (await me.chat.roomList.fetchRoomList()).find(
        ({ room }) => room.id === encryptedRoomId && room.isEncrypted
      )
    )
    return { port: me.chat.roomList, roomId, mentionId, encryptedRoomId }
  })
})
