// A room with more history than the sync window, the receipt of the reader
// older than the window: opening the room must mark it read.
import { EventType, MsgType, RelationType } from 'matrix-js-sdk'
import { type RoomMessageEventContent } from 'matrix-js-sdk/lib/@types/events'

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

  it('is marked read when opened, the unread being in a thread', async () => {
    const owner = await startUser(`kim${String(Date.now())}`)
    const readerName = `lou${String(Date.now())}`
    const reader = await startUser(readerName)
    const roomId = await makeSharedRoom(owner, reader, false)

    const rootId = (await owner.chat.client.sendTextMessage(roomId, 'root'))
      .event_id
    // The reader took part, then the owner replied 30 times
    await waitFor(() =>
      Promise.resolve(reader.chat.client.getRoom(roomId)?.findEventById(rootId))
    )
    await reader.chat.client.sendEvent(roomId, EventType.RoomMessage, {
      msgtype: MsgType.Text,
      body: 'I am in',
      'm.relates_to': {
        rel_type: RelationType.Thread,
        event_id: rootId,
        is_falling_back: true,
        'm.in_reply_to': { event_id: rootId }
      }
    } as RoomMessageEventContent)
    const ids: string[] = []
    for (let i = 0; i < 30; i += 1) {
      ids.push(
        (
          await owner.chat.client.sendEvent(roomId, EventType.RoomMessage, {
            msgtype: MsgType.Text,
            body: `reply ${String(i)}`,
            'm.relates_to': {
              rel_type: RelationType.Thread,
              event_id: rootId,
              is_falling_back: true,
              'm.in_reply_to': { event_id: rootId }
            }
          } as RoomMessageEventContent)
        ).event_id
      )
    }
    // The reader read the fifth reply, long ago
    const fifth = await waitFor(() =>
      Promise.resolve(
        reader.chat.client.getRoom(roomId)?.findEventById(ids[4] ?? '')
      )
    )
    await reader.chat.client.sendReadReceipt(fifth)
    reader.chat.stop()

    const again = await startUser(readerName, { isNewDevice: true })
    const before = await waitFor(async () => {
      const state = await again.chat.repository.fetchRoomReadState(roomId)
      const thread = state?.threads.find(t => t.threadId === rootId)
      return thread && thread.unreadCount > 0 ? state : null
    })
    const markRoomAsRead = makeMarkRoomAsRead({
      chatRepository: again.chat.repository,
      analytics: new InMemoryAnalytics()
    })
    const result = await markRoomAsRead(roomId, 'pointer')
    let last: unknown = null
    const after = await waitFor(async () => {
      const state = await again.chat.repository.fetchRoomReadState(roomId)
      last = state?.threads
      const thread = state?.threads.find(t => t.threadId === rootId)
      return thread?.unreadCount === 0 ? state : null
    }).catch(() => null)
    process.stdout.write(
      `\nREPRO-THREAD before=${JSON.stringify(before.threads)} result=${JSON.stringify(result)} last=${JSON.stringify(last)}\n`
    )
    owner.chat.stop()
    again.chat.stop()

    expect(result).toEqual({ ok: true })
    expect(after).not.toBeNull()
  }, 120_000)
})
