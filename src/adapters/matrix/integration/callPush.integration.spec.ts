// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
// The ring of a call reaches the pushers of the others (D106): what
// Synapse records in `/notifications` is what it sends to the push gateway.
import { EventType, Method } from 'matrix-js-sdk'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { makeCallControls } from '@/application/useCases/calls'
import { DEFAULT_CALL_CHOICE } from '@/domain/call'
import { InMemoryCallMedia } from '@/test/fakes/InMemoryCalls'

import { chatPorts } from './chatPorts'
import { makeSharedRoom, startUser, waitFor, type ChatUser } from './chatUsers'
import { MatrixCalls } from '../MatrixCalls'

const RUN = String(Date.now())

const FOCUS = 'http://127.0.0.1:3001/_twake/v1/video_call'

/** The events Synapse pushed to the user, newest first. */
async function pushedEvents(
  user: ChatUser
): Promise<{ event_id: string; type: string; room_id: string }[]> {
  const { notifications } = await user.chat.client.http.authedRequest<{
    notifications: {
      event: { event_id: string; type: string }
      room_id: string
    }[]
  }>(Method.Get, '/notifications', { limit: '50' })
  return notifications.map(({ event, room_id: roomId }) => ({
    ...event,
    room_id: roomId
  }))
}

async function pushedEventIds(user: ChatUser): Promise<string[]> {
  return (await pushedEvents(user)).map(event => event.event_id)
}

/** A ring as matrix-js-sdk sends it when a call starts (MSC4075). */
async function ring(user: ChatUser, roomId: string): Promise<string> {
  const content = {
    'm.mentions': { user_ids: [], room: true },
    notification_type: 'ring',
    sender_ts: Date.now(),
    lifetime: 90_000
  }
  const { event_id: eventId } = await user.chat.client.sendEvent(
    roomId,
    EventType.RTCNotification,
    content as never
  )
  return eventId
}

describe('the ring of a call on a real Synapse', () => {
  let owner: ChatUser
  let member: ChatUser
  let roomId: string

  beforeAll(async () => {
    owner = await startUser(`ringowner${RUN}`)
    member = await startUser(`ringmember${RUN}`)
    roomId = await makeSharedRoom(owner, member, false)
  }, 120_000)

  afterAll(() => {
    owner.chat.stop()
    member.chat.stop()
  })

  it('pushes the ring of a member without power to the others', async () => {
    await owner.chat.notificationRules.saveCallRingRule()

    const eventId = await ring(member, roomId)

    const pushed = await waitFor(async () => {
      const ids = await pushedEventIds(owner)
      return ids.includes(eventId) ? ids : null
    })
    expect(pushed).toContain(eventId)
  })

  it('pushes nothing from a room set to tell nothing', async () => {
    await owner.app.rooms.setNotificationLevel(roomId, 'none', 'pointer')
    const eventId = await ring(member, roomId)
    // A message after the ring: once it is in, the ring was judged
    const { event_id: after } = await member.chat.client.sendTextMessage(
      roomId,
      'after the ring'
    )
    await owner.app.rooms.setNotificationLevel(roomId, 'all', 'pointer')
    const { event_id: last } = await member.chat.client.sendTextMessage(
      roomId,
      'told again'
    )
    const pushed = await waitFor(async () => {
      const ids = await pushedEventIds(owner)
      return ids.includes(last) ? ids : null
    })
    expect(pushed).not.toContain(eventId)
    expect(pushed).not.toContain(after)
  })

  it('pushes the ring of a call in an encrypted room as a ring, in the clear', async () => {
    const encryptedId = await makeSharedRoom(owner, member, true)
    await member.chat.notificationRules.saveCallRingRule()
    const controls = makeCallControls({
      calls: new MatrixCalls(owner.chat.client, () => Promise.resolve(FOCUS)),
      callMedia: new InMemoryCallMedia(),
      ...chatPorts(owner.chat.repository),
      analytics: new InMemoryAnalytics()
    })

    expect(
      await controls.join(encryptedId, DEFAULT_CALL_CHOICE, false, 'pointer')
    ).toEqual({ ok: true })
    const pushed = await waitFor(async () =>
      (await pushedEvents(member)).find(
        // The invitation to the room is pushed too
        event => event.room_id === encryptedId && event.type !== 'm.room.member'
      )
    )

    expect(pushed.type).toBe(EventType.RTCNotification)
    await controls.leave('pointer')
  }, 90_000)
})
