// A room with more history than the sync window, the receipt of the reader
// older than the window: opening the room must mark it read.
import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { makeMarkRoomAsRead } from '@/application/useCases/markRoomAsRead'

import { makeSharedRoom, startUser, waitFor } from './chatUsers'

describe('a room with more history than the sync window', () => {
  it('is marked read when opened', async () => {
    const owner = await startUser(`ivy${String(Date.now())}`)
    const readerName = `jon${String(Date.now())}`
    const reader = await startUser(readerName)
    const roomId = await makeSharedRoom(owner, reader, false)

    const ids: string[] = []
    for (let i = 0; i < 40; i += 1) {
      ids.push(
        (
          await owner.chat.client.sendTextMessage(
            roomId,
            `message ${String(i)}`
          )
        ).event_id
      )
    }
    // The reader read the fifth message, long ago
    const fifth = await waitFor(() =>
      Promise.resolve(
        reader.chat.client.getRoom(roomId)?.findEventById(ids[4] ?? '')
      )
    )
    await reader.chat.client.sendReadReceipt(fifth)
    reader.chat.stop()

    // A new device of the reader: the sync brings the last 20 messages only
    const again = await startUser(readerName, { isNewDevice: true })
    const before = await waitFor(async () => {
      const state = await again.chat.repository.fetchRoomReadState(roomId)
      return state && state.main.latestEventId === ids[39] ? state : null
    })
    const markRoomAsRead = makeMarkRoomAsRead({
      chatRepository: again.chat.repository,
      analytics: new InMemoryAnalytics()
    })
    const result = await markRoomAsRead(roomId, 'pointer')
    // The local echo of the receipt cannot be ordered against a receipt
    // outside the window: the sync brings the receipt back within a second
    const after = await waitFor(async () => {
      const state = await again.chat.repository.fetchRoomReadState(roomId)
      return state?.main.unreadCount === 0 ? state : null
    })
    owner.chat.stop()
    again.chat.stop()

    expect(before.main.unreadCount).toBe(20)
    expect(result).toEqual({ ok: true })
    expect(after.main.unreadCount).toBe(0)
  }, 120_000)
})
