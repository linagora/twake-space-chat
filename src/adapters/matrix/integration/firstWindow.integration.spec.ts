import { startUser, waitFor } from './chatUsers'

const ROOMS = 36

describe('the first response of the sync', () => {
  it('brings the room on screen with a small window of the others', async () => {
    const stamp = String(Date.now())
    const username = `ivy${stamp}`
    const creator = await startUser(username)
    const client = creator.chat.client
    const rooms: string[] = []
    for (let i = 0; i < ROOMS; i += 1) {
      const { room_id: roomId } = await client.createRoom({
        name: `first window ${String(i)}`
      })
      await client.sendTextMessage(roomId, `message ${String(i)}`)
      rooms.push(roomId)
    }
    creator.chat.stop()
    const [oldest = ''] = rooms

    const realFetch = globalThis.fetch
    const firstResponse = new Promise<{
      asked: { room_subscriptions?: Record<string, unknown> }
      rooms: Record<string, unknown>
    }>(resolve => {
      globalThis.fetch = async (input, init) => {
        const response = await realFetch(input, init)
        const url = input instanceof Request ? input.url : input.toString()
        const body = typeof init?.body === 'string' ? init.body : ''
        const isSync =
          url.includes('msc3575/sync') && !body.includes('room-index')
        if (isSync) {
          const { rooms = {} } = (await response.clone().json()) as {
            rooms?: Record<string, unknown>
          }
          resolve({
            asked: JSON.parse(body) as {
              room_subscriptions?: Record<string, unknown>
            },
            rooms
          })
        }
        return response
      }
    })
    const user = await startUser(username, {
      isNewDevice: true,
      openRoomId: oldest
    })
    try {
      const { asked, rooms: brought } = await firstResponse
      expect(Object.keys(asked.room_subscriptions ?? {})).toEqual([oldest])
      expect(Object.keys(brought)).toContain(oldest)
      expect(Object.keys(brought).length).toBeLessThan(ROOMS)
      await waitFor(() =>
        Promise.resolve(user.chat.client.getRooms().length === ROOMS)
      )
    } finally {
      globalThis.fetch = realFetch
      user.chat.stop()
    }
  }, 120_000)
})
