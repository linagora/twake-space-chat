// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
// The signalling of calls is real (Synapse, MatrixRTC, the token service of
// ToM, D30); the media is not: Node has no WebRTC, the e2e tests cover it.
import { EventTimeline } from 'matrix-js-sdk'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import {
  makeCallControls,
  type CallControls
} from '@/application/useCases/calls'
import { DEFAULT_CALL_CHOICE } from '@/domain/call'
import { InMemoryCallMedia } from '@/test/fakes/InMemoryCalls'

import { chatPorts } from './chatPorts'
import { makeSharedRoom, startUser, waitFor, type ChatUser } from './chatUsers'
import { MatrixCalls } from '../MatrixCalls'

const RUN = String(Date.now())
const FOCUS = 'http://127.0.0.1:3001/_twake/v1/video_call'

const callsOf = (
  user: ChatUser,
  focusUrl: string | null = FOCUS
): { controls: CallControls; media: InMemoryCallMedia } => {
  const media = new InMemoryCallMedia()
  return {
    media,
    controls: makeCallControls({
      calls: new MatrixCalls(user.chat.client, () => Promise.resolve(focusUrl)),
      callMedia: media,
      ...chatPorts(user.chat.repository),
      analytics: new InMemoryAnalytics()
    })
  }
}

describe('calls on a real Synapse with MatrixRTC and the token service of ToM', () => {
  let caller: ChatUser
  let callee: ChatUser
  let roomId: string

  beforeAll(async () => {
    caller = await startUser(`caller${RUN}`)
    callee = await startUser(`callee${RUN}`)
    const created = await caller.app.rooms.createRoom(
      { name: 'Call room', topic: '', kind: 'discussion', parentSpaceId: null },
      'pointer'
    )
    if (!created.ok) throw new Error(created.error)
    roomId = created.roomId
    await caller.app.members.inviteMember(
      roomId,
      callee.chat.client.getUserId() ?? '',
      'pointer'
    )
    await waitFor(async () =>
      (await callee.app.rooms.joinRoom(roomId, 'pointer')).ok ? true : null
    )
  }, 120_000)

  afterAll(() => {
    caller.chat.stop()
    callee.chat.stop()
  })

  it('joins with a LiveKit token, and the other user sees them in the call', async () => {
    const { controls, media } = callsOf(caller)

    const result = await controls.join(
      roomId,
      DEFAULT_CALL_CHOICE,
      false,
      'pointer'
    )
    const seen = await waitFor(async () => {
      const call = await callsOf(callee).controls.fetchCall(roomId)
      return call.peopleCount > 0 ? call : null
    })

    expect(result).toEqual({ ok: true })
    // A real token of the token service, for the LiveKit of the stack
    expect(media.connected?.server.url).toBe('ws://127.0.0.1:7880')
    expect(media.connected?.server.token.split('.')).toHaveLength(3)
    expect(seen.members.map(member => member.userId)).toEqual([
      caller.chat.client.getUserId()
    ])
    await controls.leave('pointer')
  })

  it('shows the call ended for the other user once the caller leaves', async () => {
    const again = callsOf(caller)
    await again.controls.join(roomId, DEFAULT_CALL_CHOICE, false, 'pointer')
    await again.controls.leave('pointer')

    const ended = await waitFor(async () => {
      const call = await callsOf(caller).controls.fetchCall(roomId)
      return call.peopleCount === 0 ? call : null
    })

    expect(ended.members).toEqual([])
  })

  it('ends at start the membership a crashed page of this device left', async () => {
    const client = caller.chat.client
    const userId = client.getUserId() ?? ''
    const deviceId = client.getDeviceId() ?? ''
    // As a page that closed mid-call leaves it, without a delayed leave
    await client.sendStateEvent(
      roomId,
      'org.matrix.msc3401.call.member' as never,
      {
        application: 'm.call',
        call_id: '',
        scope: 'm.room',
        device_id: deviceId,
        expires: 4 * 60 * 60 * 1000,
        created_ts: Date.now(),
        focus_active: { type: 'livekit', focus_selection: 'oldest_membership' },
        foci_preferred: []
      } as never,
      `_${userId}_${deviceId}_m.call`
    )
    await waitFor(
      async () =>
        (await callsOf(callee).controls.fetchCall(roomId)).peopleCount > 0
    )

    // The device starts again: its calls of before are over
    new MatrixCalls(client, () => Promise.resolve(FOCUS))

    const ended = await waitFor(async () => {
      const call = await callsOf(callee).controls.fetchCall(roomId)
      return call.peopleCount === 0 ? call : null
    })
    expect(ended.members).toEqual([])
  })

  it('refuses a call this device already holds from another tab', async () => {
    const tab = callsOf(caller)
    await tab.controls.join(roomId, DEFAULT_CALL_CHOICE, false, 'pointer')

    expect(
      await callsOf(caller).controls.join(
        roomId,
        DEFAULT_CALL_CHOICE,
        false,
        'pointer'
      )
    ).toEqual({ ok: false, error: 'joined_elsewhere' })
    await tab.controls.leave('pointer')
  })

  it('says the homeserver has no call server when the well-known has none', async () => {
    const { controls } = callsOf(caller, null)

    expect(
      await controls.join(roomId, DEFAULT_CALL_CHOICE, false, 'pointer')
    ).toEqual({ ok: false, error: 'no_focus' })
  })

  it('opens no thread for a reader who may join a call but not post', async () => {
    const readOnlyId = await makeSharedRoom(caller, callee, false)
    // As the General of a space for its viewers (ToM-Bridge)
    const powerLevels = caller.chat.client
      .getRoom(readOnlyId)
      ?.getLiveTimeline()
      .getState(EventTimeline.FORWARDS)
      ?.getStateEvents('m.room.power_levels', '')
      ?.getContent()
    await caller.chat.client.sendStateEvent(
      readOnlyId,
      'm.room.power_levels' as never,
      {
        ...powerLevels,
        events_default: 50,
        events: {
          ...(powerLevels?.events as object),
          'org.matrix.msc3401.call.member': 0
        }
      } as never
    )
    const calleeId = callee.chat.client.getUserId() ?? ''
    await waitFor(() =>
      Promise.resolve(
        callee.chat.client
          .getRoom(readOnlyId)
          ?.getLiveTimeline()
          .getState(EventTimeline.FORWARDS)
          ?.maySendEvent('m.room.message', calleeId) === false
      )
    )
    await new MatrixCalls(callee.chat.client, () =>
      Promise.resolve(FOCUS)
    ).saveCallThreadRoot(readOnlyId, 'Meeting started')

    expect(
      callee.chat.client
        .getRoom(readOnlyId)
        ?.getLiveTimeline()
        .getEvents()
        .filter(event => event.getType() === 'm.room.message')
    ).toEqual([])
  })

  it('shares the media keys of an encrypted call between the two devices', async () => {
    const encryptedId = await makeSharedRoom(caller, callee, true)
    // As rooms created by the app: everyone may join a call
    const powerLevels = caller.chat.client
      .getRoom(encryptedId)
      ?.getLiveTimeline()
      .getState(EventTimeline.FORWARDS)
      ?.getStateEvents('m.room.power_levels', '')
      ?.getContent()
    await caller.chat.client.sendStateEvent(
      encryptedId,
      'm.room.power_levels' as never,
      {
        ...powerLevels,
        events: {
          ...(powerLevels?.events as object),
          'org.matrix.msc3401.call.member': 0
        }
      } as never
    )
    await waitFor(() =>
      Promise.resolve(
        callee.chat.client
          .getRoom(encryptedId)
          ?.getLiveTimeline()
          .getState(EventTimeline.FORWARDS)
          ?.maySendStateEvent(
            'org.matrix.msc3401.call.member',
            callee.chat.client.getUserId() ?? ''
          )
      )
    )
    const first = callsOf(caller)
    const second = callsOf(callee)

    expect(
      await first.controls.join(
        encryptedId,
        DEFAULT_CALL_CHOICE,
        true,
        'pointer'
      )
    ).toEqual({ ok: true })
    expect(
      await second.controls.join(
        encryptedId,
        DEFAULT_CALL_CHOICE,
        true,
        'pointer'
      )
    ).toEqual({ ok: true })
    const calleeIdentity = `${callee.chat.client.getUserId() ?? ''}:${callee.chat.client.getDeviceId() ?? ''}`
    await waitFor(() =>
      Promise.resolve(
        first.media.keys.some(key => key.participantId === calleeIdentity)
      )
    )

    expect(first.media.connected?.server.isEncrypted).toBe(true)
    await first.controls.leave('pointer')
    await second.controls.leave('pointer')
    // The SDK rotates the key of a call someone left and waits a second
    // (`useKeyDelay`) before using it: let that end before the client stops
    await new Promise(resolve => setTimeout(resolve, 2000))
  }, 90_000)
})
