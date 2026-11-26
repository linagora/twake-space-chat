// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
// The ring of a call reaches the pushers of the others (D106): what
// Synapse records in `/notifications` is what it sends to the push gateway.
import { createServer, type Server } from 'node:http'
import { type AddressInfo } from 'node:net'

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

// A token service of the test: the one of the stack (the side service)
// refuses users without an e-mail in LDAP, and the ring is Matrix alone. The
// media is not connected (InMemoryCallMedia), so the token is never used.
let tokenService: Server
let tokenServiceUrl = ''

beforeAll(async () => {
  tokenService = createServer((_request, response) => {
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify({ url: 'ws://127.0.0.1:1', jwt: 'test' }))
  })
  await new Promise<void>(resolve => {
    tokenService.listen(0, '127.0.0.1', resolve)
  })
  const { port } = tokenService.address() as AddressInfo
  tokenServiceUrl = `http://127.0.0.1:${String(port)}`
})

afterAll(() => {
  tokenService.close()
})

const callControlsOf = (user: ChatUser): ReturnType<typeof makeCallControls> =>
  makeCallControls({
    calls: new MatrixCalls(user.chat.client, () =>
      Promise.resolve(tokenServiceUrl)
    ),
    callMedia: new InMemoryCallMedia(),
    ...chatPorts(user.chat.repository),
    analytics: new InMemoryAnalytics()
  })

const idOf = (user: ChatUser): string => user.chat.client.getUserId() ?? ''

/** One more member in a room of `owner`. */
async function addMember(
  owner: ChatUser,
  user: ChatUser,
  roomId: string
): Promise<void> {
  await owner.chat.client.invite(roomId, idOf(user))
  await user.chat.client.joinRoom(roomId)
  await waitFor(() => Promise.resolve(user.chat.client.getRoom(roomId)))
}

/** The ring events the server holds for the room, whoever sent them. */
async function ringsOnServer(
  user: ChatUser,
  roomId: string
): Promise<{ event_id: string; sender: string }[]> {
  const { chunk } = await user.chat.client.http.authedRequest<{
    chunk: { event_id: string; type: string; sender: string }[]
  }>(Method.Get, `/rooms/${encodeURIComponent(roomId)}/messages`, {
    dir: 'b',
    limit: '100'
  })
  return chunk
    .filter(event => event.type === (EventType.RTCNotification as string))
    .map(({ event_id, sender }) => ({ event_id, sender }))
}

const pause = (ms: number): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, ms))

/**
 * Bug of 2026-11-26 (Clément): « when someone calls me it rings, perfect; but
 * when another person joined the call, I got two rings ». A call rings the
 * people of the room once: whoever joins a call that goes on rings nobody.
 */
describe('someone joins a call that already rings (real Synapse)', () => {
  let caller: ChatUser
  let joiner: ChatUser
  let callee: ChatUser
  const started: ChatUser[] = []

  beforeAll(async () => {
    caller = await startUser(`ringcaller${RUN}`)
    joiner = await startUser(`ringjoiner${RUN}`)
    callee = await startUser(`ringcallee${RUN}`)
    started.push(caller, joiner, callee)
    await callee.chat.notificationRules.saveCallRingRule()
  }, 120_000)

  afterAll(() => {
    started.forEach(user => {
      user.chat.stop()
    })
  })

  /** What the one called got, once `second` joined the call of `caller`. */
  async function ringsAfterTheJoin(
    roomId: string,
    second: ChatUser,
    waitsForTheCall: boolean
  ): Promise<{
    onServer: { event_id: string; sender: string }[]
    pushed: string[]
    known: number
  }> {
    const ofCaller = callControlsOf(caller)
    const ofSecond = callControlsOf(second)
    const ofCallee = callControlsOf(callee)
    expect(
      await ofCaller.join(roomId, DEFAULT_CALL_CHOICE, false, 'pointer')
    ).toEqual({ ok: true })
    await waitFor(async () => (await ringsOnServer(callee, roomId)).length > 0)
    if (waitsForTheCall) {
      await waitFor(
        async () => (await ofSecond.fetchCall(roomId)).peopleCount > 0
      )
    }

    expect(
      await ofSecond.join(roomId, DEFAULT_CALL_CHOICE, false, 'pointer')
    ).toEqual({ ok: true })
    // The one called sees both in the call, then time for a late ring
    await waitFor(
      async () => (await ofCallee.fetchCall(roomId)).peopleCount === 2
    )
    await pause(5000)

    const onServer = await ringsOnServer(callee, roomId)
    const pushed = (await pushedEvents(callee))
      .filter(
        event =>
          event.room_id === roomId &&
          event.type === (EventType.RTCNotification as string)
      )
      .map(event => event.event_id)
    const known = (await ofCallee.fetchRings()).filter(
      ring => ring.roomId === roomId
    ).length
    await ofSecond.leave('pointer')
    await ofCaller.leave('pointer')
    return { onServer, pushed, known }
  }

  it.each([
    ['in the clear', false],
    ['encrypted', true]
  ])(
    'a room %s: the one called gets one ring, from the one who started',
    async (_name, isEncrypted) => {
      const roomId = await makeSharedRoom(caller, joiner, isEncrypted)
      await addMember(caller, callee, roomId)

      const { onServer, pushed, known } = await ringsAfterTheJoin(
        roomId,
        joiner,
        true
      )

      expect(onServer.map(ring => ring.sender)).toEqual([idOf(caller)])
      expect(pushed).toEqual(onServer.map(ring => ring.event_id))
      expect(known).toBe(1)
    },
    180_000
  )

  // The joiner opens the app after the call started and the room went on
  // talking: its sync brings the members of the last messages only (lazy
  // loading), so the one who started the call may not be among them
  it('a joiner who opens the app after the call started, the room having talked since, rings nobody', async () => {
    const name = `ringlate${RUN}`
    const first = await startUser(name)
    const roomId = await makeSharedRoom(caller, first, false)
    await addMember(caller, callee, roomId)
    first.chat.stop()
    const ofCaller = callControlsOf(caller)
    const ofCallee = callControlsOf(callee)
    expect(
      await ofCaller.join(roomId, DEFAULT_CALL_CHOICE, false, 'pointer')
    ).toEqual({ ok: true })
    await waitFor(async () => (await ringsOnServer(callee, roomId)).length > 0)
    for (let index = 0; index < 25; index += 1) {
      await callee.chat.client.sendTextMessage(roomId, `talk ${String(index)}`)
    }

    const late = await startUser(name, { isNewDevice: true })
    started.push(late)
    const room = await waitFor(() =>
      Promise.resolve(late.chat.client.getRoom(roomId))
    )
    const ofLate = callControlsOf(late)
    // What the fix has to live with, said in the output of the run
    console.info(
      'late joiner: knows the caller as a member =',
      room.hasMembershipState(idOf(caller), 'join'),
      '; people it sees in the call =',
      (await ofLate.fetchCall(roomId)).peopleCount
    )
    expect(
      await ofLate.join(roomId, DEFAULT_CALL_CHOICE, false, 'pointer')
    ).toEqual({ ok: true })
    await waitFor(
      async () => (await ofCallee.fetchCall(roomId)).peopleCount === 2
    )
    await pause(5000)

    const onServer = await ringsOnServer(callee, roomId)
    await ofLate.leave('pointer')
    await ofCaller.leave('pointer')

    expect(onServer.map(ring => ring.sender)).toEqual([idOf(caller)])
  }, 180_000)
})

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
