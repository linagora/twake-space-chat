// A recent chat out of the window of the sync: Synapse keeps in it the rooms
// of the last event, of any type, and a bot renamed in many older rooms
// pushes the chat out (D503).
import { createClient, EventType, type MatrixClient } from 'matrix-js-sdk'

import { startUser, waitFor } from './chatUsers'
import { registerUser } from './registerUser'

const HOMESERVER = 'http://127.0.0.1:8008'
const GROUPS = 130
const RENAMED = 110

async function signIn(username: string): Promise<MatrixClient> {
  await registerUser(HOMESERVER, username, 'password')
  const login = await createClient({ baseUrl: HOMESERVER }).loginRequest({
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: username },
    password: 'password'
  })
  return createClient({
    baseUrl: HOMESERVER,
    accessToken: login.access_token,
    userId: login.user_id
  })
}

describe('the rooms past the window of the sync', () => {
  it('lists a recent chat pushed out of the window, and finds an old room by its name', async () => {
    const stamp = String(Date.now())
    const ownerName = `rex${stamp}`
    const owner = await signIn(ownerName)
    const peer = await signIn(`lea${stamp}`)
    const renamed = await signIn(`hal${stamp}`)
    const renamedId = renamed.getUserId() ?? ''

    const groups: string[] = []
    for (let i = 0; i < GROUPS; i += 1) {
      const { room_id: roomId } = await owner.createRoom({
        // The oldest: past the first 100 by last message, found by a search
        name: i === 0 ? 'Zephyr archive' : `group ${String(i)}`,
        invite: [renamedId]
      })
      await renamed.joinRoom(roomId)
      await owner.sendTextMessage(roomId, `old ${String(i)}`)
      groups.push(roomId)
    }
    // The chat: the newest message of the account
    const { room_id: chatId } = await owner.createRoom({
      is_direct: true,
      invite: [peer.getUserId() ?? '']
    })
    await peer.joinRoom(chatId)
    // As every client marks a chat it creates
    await owner.setAccountData(EventType.Direct, {
      [peer.getUserId() ?? '']: [chatId]
    })
    await peer.sendTextMessage(chatId, 'Thanks')
    // Then a member event in each of the oldest rooms, newer than the chat
    for (const roomId of groups.slice(0, RENAMED)) {
      await renamed.sendStateEvent(
        roomId,
        EventType.RoomMember,
        { membership: 'join', displayname: 'Renamed' },
        renamedId
      )
    }

    const user = await startUser(ownerName, { isNewDevice: true })
    try {
      const listed = await waitFor(async () => {
        const items = await user.chat.roomList.fetchRoomList()
        return items.find(item => item.room.id === chatId)
      })
      expect(listed.lastMessage).not.toBeNull()

      await user.app.rooms.searchAllRooms('zephyr')
      const found = await waitFor(async () => {
        const items = await user.chat.roomList.fetchRoomList()
        return items.find(item => item.room.id === groups[0])
      })
      expect(found.room.name).toBe('Zephyr archive')
    } finally {
      user.chat.stop()
    }
  }, 180_000)
})
