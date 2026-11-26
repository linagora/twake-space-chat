import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { DEFAULT_CALL_CHOICE } from '@/domain/call'
import { aRoom } from '@/test/builders'
import {
  InMemoryCallMedia,
  InMemoryCalls,
  InMemoryMeetingActions
} from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { type CallControls, makeCallControls } from './calls'

const ALL_FEATURES = { recording: true, subtitles: true, transcription: true }

const setup = (
  meet: { actions?: boolean; features?: boolean } = {}
): {
  calls: InMemoryCalls
  callMedia: InMemoryCallMedia
  analytics: InMemoryAnalytics
  meetingActions: InMemoryMeetingActions
  controls: CallControls
} => {
  const meetingActions = new InMemoryMeetingActions()
  const calls = new InMemoryCalls()
  const callMedia = new InMemoryCallMedia()
  const analytics = new InMemoryAnalytics()
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: '!team', name: 'team', kind: 'discussion' })]
  })
  const controls = makeCallControls({
    calls,
    callMedia,
    ...chatPorts(repository),
    analytics,
    ...(meet.actions && { meetingActions }),
    ...(meet.features && { meetFeatures: ALL_FEATURES })
  })
  return { calls, callMedia, analytics, meetingActions, controls }
}

// The join itself opens the microphone the default choice asks for.
const JOIN_TOGGLES = ['microphone:true']

describe('call controls: camera and screen share', () => {
  it('turns the camera on and off in the call, and tracks each change', async () => {
    const { callMedia, analytics, controls } = setup()
    await controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')

    expect(await controls.toggle('camera', true, 'keyboard')).toBe(true)
    expect(await controls.toggle('camera', false, 'pointer')).toBe(true)

    expect(callMedia.toggles.slice(JOIN_TOGGLES.length)).toEqual([
      'camera:true',
      'camera:false'
    ])
    expect(analytics.events.slice(-2)).toEqual([
      {
        name: 'call_media_toggled',
        roomId: '!team',
        kind: 'camera',
        isOn: true,
        input: 'keyboard'
      },
      {
        name: 'call_media_toggled',
        roomId: '!team',
        kind: 'camera',
        isOn: false,
        input: 'pointer'
      }
    ])
  })

  it('says when the browser refused the camera', async () => {
    const { callMedia, controls } = setup()
    await controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')
    callMedia.devicesRefused = true

    expect(await controls.toggle('camera', true, 'pointer')).toBe(false)
  })

  it('shares the screen, and says when the user cancelled the share', async () => {
    const { callMedia, analytics, controls } = setup()
    await controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')

    expect(await controls.toggle('screen', true, 'pointer')).toBe(true)
    callMedia.screenRefused = true
    expect(await controls.toggle('screen', true, 'pointer')).toBe(false)

    expect(callMedia.toggles.slice(JOIN_TOGGLES.length)).toEqual([
      'screen:true',
      'screen:true'
    ])
    expect(analytics.events.at(-1)).toMatchObject({
      name: 'call_media_toggled',
      kind: 'screen',
      isOn: true
    })
  })

  it('changes no media and tracks nothing outside a call', async () => {
    const { callMedia, analytics, controls } = setup()

    expect(await controls.toggle('microphone', true, 'pointer')).toBe(false)
    expect(await controls.toggle('camera', true, 'pointer')).toBe(false)
    expect(await controls.toggle('screen', true, 'pointer')).toBe(false)

    expect(callMedia.toggles).toEqual([])
    expect(analytics.events).toEqual([])
  })
})

// MSC4075: a call rings the room once, by whoever starts it. The voice room
// that never rings is in calls.spec.ts.
describe('call controls: who rings the room', () => {
  it('asks for a ring when the user starts the call', async () => {
    const { calls, controls } = setup()

    await controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')

    expect(calls.joined).toEqual([
      expect.objectContaining({ roomId: '!team', isRinging: true })
    ])
  })

  it('asks for no ring when the user joins a call someone else is already in', async () => {
    const { calls, controls } = setup()
    calls.members.set('!team', [{ userId: '@bob:t', deviceId: 'B' }])

    await controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')

    expect(calls.joined).toEqual([
      expect.objectContaining({ roomId: '!team', isRinging: false })
    ])
  })
})

describe('call controls: lists of calls', () => {
  it('lists the rooms with a call going on', async () => {
    const { calls, controls } = setup()
    calls.members.set('!a', [{ userId: '@bob:t', deviceId: 'B' }])
    calls.members.set('!b', [])

    expect(await controls.fetchActiveCalls()).toEqual(['!a'])
  })

  it('lists the rings the user can still answer', async () => {
    const { calls, controls } = setup()
    calls.rung.add('!a')

    expect(await controls.fetchRings()).toEqual([
      expect.objectContaining({ roomId: '!a', isDeclined: false })
    ])
  })
})

describe('call controls: listening', () => {
  it('tells every change of the call, the media included, until unsubscribed', async () => {
    const { calls, callMedia, controls } = setup()
    let changes = 0
    const stop = controls.subscribe(() => {
      changes += 1
    })

    calls.notify()
    callMedia.notifyChange()
    expect(changes).toBe(2)

    stop()
    calls.notify()
    callMedia.notifyChange()
    await controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')
    expect(changes).toBe(2)
  })

  it('tells the changes of the members but not of the media, until unsubscribed', async () => {
    const { calls, callMedia, controls } = setup()
    let changes = 0
    const stop = controls.subscribeMembers(() => {
      changes += 1
    })

    calls.notify()
    callMedia.notifyChange()
    expect(changes).toBe(1)

    stop()
    calls.notify()
    await controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')
    expect(changes).toBe(1)
  })
})

describe('call controls: state of the call', () => {
  it('says which call the user is in, whether it is encrypted, and which room has it joined', async () => {
    const { calls, controls } = setup()
    calls.encryptedRooms.add('!team')
    expect(controls.currentRoomId()).toBe(null)
    expect(controls.isEncrypted()).toBe(false)
    expect((await controls.fetchCall('!team')).isJoined).toBe(false)

    await controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')

    expect(controls.currentRoomId()).toBe('!team')
    expect(controls.isEncrypted()).toBe(true)
    expect((await controls.fetchCall('!team')).isJoined).toBe(true)
    expect((await controls.fetchCall('!other')).isJoined).toBe(false)

    await controls.leave('pointer')
    expect(controls.currentRoomId()).toBe(null)
    expect(controls.isEncrypted()).toBe(false)
  })

  it('stays calm when the members change while the user is in no call', () => {
    const { calls } = setup()

    expect(() => {
      calls.notify()
    }).not.toThrow()
  })

  it('says why a join failed when the call server refuses the room', async () => {
    const { calls, callMedia, controls } = setup()
    calls.serverError = 'token_failed'

    const result = await controls.join(
      '!team',
      DEFAULT_CALL_CHOICE,
      false,
      'pointer'
    )

    expect(result).toEqual({ ok: false, error: 'token_failed' })
    expect(callMedia.connected).toBe(null)
    expect(controls.currentRoomId()).toBe(null)
  })
})

describe('call controls: Meet actions guards', () => {
  it('refuses a Meet action outside a call, asking Meet nothing', async () => {
    const { meetingActions, controls } = setup({
      actions: true,
      features: true
    })

    expect(await controls.toggleHand('pointer')).toEqual({
      ok: false,
      error: 'meet_failed'
    })
    expect(meetingActions.actions).toEqual([])
  })

  it('offers no Meet action when the well-known gives Meet no feature', async () => {
    const { meetingActions, controls } = setup({ actions: true })
    await controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')

    expect(controls.meet()).toBe(null)
    expect(await controls.toggleHand('pointer')).toEqual({
      ok: false,
      error: 'meet_failed'
    })
    expect(meetingActions.actions).toEqual([])
  })

  it('offers no Meet action without a Meet behind the calls, features or not', async () => {
    const { controls } = setup({ features: true })
    await controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')

    expect(controls.meet()).toBe(null)
    expect(await controls.toggleHand('pointer')).toEqual({
      ok: false,
      error: 'meet_failed'
    })
  })

  it('drops the action when the user left the call while its token was renewed', async () => {
    const { calls, meetingActions, controls } = setup({
      actions: true,
      features: true
    })
    await controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')
    meetingActions.expiredToken = 't-!team'
    const fetchCallServer = calls.fetchCallServer.bind(calls)
    calls.fetchCallServer = async roomId => {
      await controls.leave('pointer')
      return fetchCallServer(roomId)
    }

    expect(await controls.toggleHand('pointer')).toEqual({
      ok: false,
      error: 'meet_failed'
    })
    expect(meetingActions.actions).toEqual([])
  })

  it('says the captions were hidden or shown with success', async () => {
    const { controls } = setup({ actions: true, features: true })
    await controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')
    await controls.toggleSubtitles('pointer')

    expect(await controls.toggleSubtitles('pointer')).toEqual({ ok: true })
    expect(await controls.toggleSubtitles('pointer')).toEqual({ ok: true })
  })
})
