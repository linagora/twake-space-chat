import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { DEFAULT_CALL_CHOICE, type CallTile } from '@/domain/call'
import { type Room } from '@/domain/room'
import { aRoom } from '@/test/builders'
import {
  InMemoryCallMedia,
  InMemoryCalls,
  InMemoryMeetingActions
} from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeCallControls } from './calls'

/** A call started in the clear, and one encrypted end to end. */
const CHOICE = DEFAULT_CALL_CHOICE

const ownTile = (hasHandRaised: boolean): CallTile => ({
  id: '@me:t:A',
  userId: '@me:t',
  isLocal: true,
  isScreen: false,
  hasVideo: false,
  isMuted: false,
  isSpeaking: false,
  hasHandRaised,
  facingMode: null
})

const room = (id: string, kind: Room['kind']): Room =>
  aRoom({ id, name: id, kind })

const setup = (
  meet: 'none' | 'all' | 'recording' = 'none',
  extraRoom?: Room
): {
  calls: InMemoryCalls
  callMedia: InMemoryCallMedia
  analytics: InMemoryAnalytics
  meetingActions: InMemoryMeetingActions
  controls: ReturnType<typeof makeCallControls>
} => {
  const calls = new InMemoryCalls()
  const callMedia = new InMemoryCallMedia()
  const analytics = new InMemoryAnalytics()
  const meetingActions = new InMemoryMeetingActions()
  const chatRepository = new InMemoryChatRepository({
    rooms: [
      room('!dm', 'direct'),
      room('!team', 'discussion'),
      ...(extraRoom ? [extraRoom] : [])
    ]
  })
  return {
    calls,
    callMedia,
    analytics,
    meetingActions,
    controls: makeCallControls({
      calls,
      callMedia,
      ...chatPorts(chatRepository),
      analytics,
      ...(meet !== 'none' && {
        meetingActions,
        meetFeatures: {
          recording: true,
          subtitles: meet === 'all',
          transcription: meet === 'all'
        }
      })
    })
  }
}

describe('a disconnection of the media the user did not ask for', () => {
  it('is recorded with its room and its reason', async () => {
    const { callMedia, analytics, controls } = setup()
    await controls.join('!team', CHOICE, false, 'pointer')

    callMedia.emitDisconnected('ROOM_DELETED')

    expect(analytics.events).toContainEqual({
      name: 'call_disconnected',
      roomId: '!team',
      reason: 'ROOM_DELETED'
    })
  })

  it('is not recorded once the user left', async () => {
    const { callMedia, analytics, controls } = setup()
    await controls.join('!team', CHOICE, false, 'pointer')
    await controls.leave('pointer')

    callMedia.emitDisconnected('CLIENT_INITIATED')

    expect(analytics.events).not.toContainEqual(
      expect.objectContaining({ name: 'call_disconnected' })
    )
  })

  it('is not recorded with no call', () => {
    const { callMedia, analytics } = setup()

    callMedia.emitDisconnected('ROOM_DELETED')

    expect(analytics.events).not.toContainEqual(
      expect.objectContaining({ name: 'call_disconnected' })
    )
  })
})

describe('callControls.join', () => {
  it('connects the media, then announces the user, ringing in a direct room', async () => {
    const { calls, callMedia, controls, analytics } = setup()

    const result = await controls.join(
      '!dm',
      DEFAULT_CALL_CHOICE,
      true,
      'pointer'
    )

    expect(result).toEqual({ ok: true })
    expect(callMedia.connected?.server.token).toBe('t-!dm')
    expect(calls.joined).toEqual([
      { roomId: '!dm', isVideo: false, isRinging: true, isEncrypted: false }
    ])
    expect(controls.currentRoomId()).toBe('!dm')
    expect(analytics.events.map(event => event.name)).toEqual([
      'call_started',
      'call_joined'
    ])
  })

  it('says so when the homeserver has no call server', async () => {
    const { calls, controls } = setup()
    calls.focusUrl = null

    expect(await controls.join('!team', CHOICE, false, 'pointer')).toEqual({
      ok: false,
      error: 'no_focus'
    })
  })

  it('never announces a user whose microphone could not open', async () => {
    const { calls, callMedia, controls } = setup()
    callMedia.connectError = 'media_failed'

    const result = await controls.join(
      '!team',
      DEFAULT_CALL_CHOICE,
      false,
      'pointer'
    )

    expect(result).toEqual({ ok: false, error: 'media_failed' })
    expect(calls.joined).toEqual([])
    expect(controls.currentRoomId()).toBe(null)
  })

  it('hangs up the media when the room refuses the announcement', async () => {
    const { calls, callMedia, controls } = setup()
    calls.joinError = 'no_permission'

    const result = await controls.join(
      '!team',
      DEFAULT_CALL_CHOICE,
      false,
      'pointer'
    )

    expect(result).toEqual({ ok: false, error: 'no_permission' })
    expect(callMedia.connected).toBe(null)
  })

  it('opens the thread of a call it starts in a channel, never of a direct one (D105)', async () => {
    const { calls, controls } = setup()

    await controls.join('!dm', CHOICE, true, 'pointer', 'Meeting')
    await controls.join('!team', CHOICE, false, 'pointer', 'Meeting')

    expect(calls.threadRoots).toEqual([{ roomId: '!team', text: 'Meeting' }])
  })

  it('opens no thread when it joins a call going on (D105)', async () => {
    const { calls, controls } = setup()
    calls.members.set('!team', [{ userId: '@bob:t', deviceId: 'B' }])

    await controls.join('!team', CHOICE, false, 'pointer', 'Meeting')

    expect(calls.threadRoots).toEqual([])
  })
})

describe('callControls in an encrypted room', () => {
  it('hands the media keys of MatrixRTC to the media before it connects', async () => {
    const { calls, callMedia, controls } = setup()
    calls.encryptedRooms.add('!dm')
    calls.mediaKeys.set('!dm', [
      { key: new Uint8Array([1]), index: 0, participantId: '@bob:t:B' }
    ])

    await controls.join('!dm', CHOICE, true, 'pointer')

    expect(callMedia.connected?.server.isEncrypted).toBe(true)
    expect(callMedia.keys).toEqual([{ index: 0, participantId: '@bob:t:B' }])
  })

  it('sets no key in a room that is not encrypted', async () => {
    const { calls, callMedia, controls } = setup()
    calls.mediaKeys.set('!team', [
      { key: new Uint8Array([1]), index: 0, participantId: '@bob:t:B' }
    ])

    await controls.join('!team', CHOICE, false, 'pointer')

    expect(callMedia.keys).toEqual([])
  })
})

describe('callControls with Meet behind the call (D30)', () => {
  it('offers nothing without Meet, nor outside a call', async () => {
    const { controls } = setup()
    expect(controls.meet()).toBe(null)
    await controls.join('!team', CHOICE, false, 'pointer')
    expect(controls.meet()).toBe(null)

    const { controls: withMeet } = setup('all')
    expect(withMeet.meet()).toBe(null)
    expect(await withMeet.toggleHand('pointer')).toEqual({
      ok: false,
      error: 'meet_failed'
    })
  })

  it('offers what Meet is switched on for, once in a call in the clear', async () => {
    const { controls } = setup('recording')
    await controls.join('!team', CHOICE, false, 'pointer')

    expect(controls.meet()).toEqual({
      canRecord: true,
      canCaption: false,
      canTranscribe: false,
      canRaiseHand: true,
      isCaptioning: false,
      isRecording: false,
      isTranscribing: false
    })
  })

  it('offers only the hand in an encrypted call: Meet cannot read its media (D430)', async () => {
    const { calls, controls } = setup('all')
    calls.encryptedRooms.add('!dm')
    await controls.join('!dm', CHOICE, true, 'pointer')

    expect(controls.meet()).toMatchObject({
      canRecord: false,
      canCaption: false,
      canTranscribe: false,
      canRaiseHand: true
    })
  })

  it('writes the encryption of the room in the membership, not a choice (D430)', async () => {
    const { calls, controls } = setup()
    calls.encryptedRooms.add('!dm')
    await controls.join('!dm', CHOICE, true, 'pointer')
    await controls.join('!team', CHOICE, false, 'pointer')

    expect(calls.joined.map(call => [call.roomId, call.isEncrypted])).toEqual([
      ['!dm', true],
      ['!team', false]
    ])
  })

  it('records with the token of the call, and stops when the server says it records', async () => {
    const { callMedia, meetingActions, controls, analytics } = setup('all')
    await controls.join('!team', CHOICE, false, 'pointer')

    expect(await controls.toggleRecording('pointer')).toEqual({ ok: true })
    callMedia.recording = 'screen_recording'
    expect(await controls.toggleRecording('keyboard')).toEqual({ ok: true })

    expect(meetingActions.actions).toEqual([
      'recording:start@t-!team',
      'recording:stop@t-!team'
    ])
    expect(analytics.events.slice(2)).toEqual([
      {
        name: 'call_recording_toggled',
        roomId: '!team',
        isOn: true,
        input: 'pointer'
      },
      {
        name: 'call_recording_toggled',
        roomId: '!team',
        isOn: false,
        input: 'keyboard'
      }
    ])
  })

  it('raises the hand, then lowers it once the server shows it raised', async () => {
    const { callMedia, meetingActions, controls } = setup('all')
    await controls.join('!team', CHOICE, false, 'pointer')
    callMedia.tileList.push(ownTile(false))

    await controls.toggleHand('pointer')
    callMedia.tileList[0] = ownTile(true)
    await controls.toggleHand('pointer')

    expect(meetingActions.actions).toEqual([
      'hand:true@t-!team',
      'hand:false@t-!team'
    ])
  })

  it('remembers the captions it turned on', async () => {
    const { meetingActions, controls } = setup('all')
    await controls.join('!team', CHOICE, false, 'pointer')

    await controls.toggleSubtitles('pointer')

    expect(controls.meet()?.isCaptioning).toBe(true)
    expect(meetingActions.actions).toEqual(['subtitles:start@t-!team'])
  })

  it('stops the transcription the call server says runs, started by anyone', async () => {
    const { callMedia, meetingActions, controls } = setup('all')
    await controls.join('!team', CHOICE, false, 'pointer')

    await controls.toggleTranscription('pointer')
    expect(meetingActions.actions).toEqual(['transcription:start@t-!team'])
    // Asked is not running: never said before the call server says it
    expect(controls.meet()?.isTranscribing).toBe(false)

    callMedia.recording = 'transcript'
    expect(controls.meet()?.isTranscribing).toBe(true)
    await controls.toggleTranscription('pointer')
    expect(meetingActions.actions).toEqual([
      'transcription:start@t-!team',
      'transcription:stop@t-!team'
    ])
  })

  it('says which recording runs, its buttons staying in place', async () => {
    const { callMedia, controls } = setup('all')
    await controls.join('!team', CHOICE, false, 'pointer')

    callMedia.recording = 'transcript'
    expect(controls.meet()).toMatchObject({
      canRecord: true,
      canTranscribe: true,
      isRecording: false,
      isTranscribing: true
    })

    callMedia.recording = 'screen_recording'
    expect(controls.meet()).toMatchObject({
      canRecord: true,
      canTranscribe: true,
      isRecording: true,
      isTranscribing: false
    })
  })

  it('never asks Meet for a second recording: it runs one in a room', async () => {
    const { callMedia, meetingActions, controls } = setup('all')
    await controls.join('!team', CHOICE, false, 'pointer')

    callMedia.recording = 'transcript'
    expect(await controls.toggleRecording('pointer')).toEqual({
      ok: false,
      error: 'meet_failed'
    })
    callMedia.recording = 'screen_recording'
    expect(await controls.toggleTranscription('pointer')).toEqual({
      ok: false,
      error: 'meet_failed'
    })

    expect(meetingActions.actions).toEqual([])
  })

  it('stops the recording, not a new one, while it runs', async () => {
    const { callMedia, meetingActions, controls } = setup('all')
    await controls.join('!team', CHOICE, false, 'pointer')
    callMedia.recording = 'screen_recording'

    await controls.toggleRecording('pointer')

    expect(meetingActions.actions).toEqual(['recording:stop@t-!team'])
  })

  it('hides the captions and shows them again without asking Meet twice', async () => {
    const { meetingActions, controls } = setup('all')
    await controls.join('!team', CHOICE, false, 'pointer')

    await controls.toggleSubtitles('pointer')
    await controls.toggleSubtitles('pointer')
    expect(controls.meet()?.isCaptioning).toBe(false)
    await controls.toggleSubtitles('pointer')

    expect(controls.meet()?.isCaptioning).toBe(true)
    expect(meetingActions.actions).toEqual(['subtitles:start@t-!team'])
  })

  it('says when the browser refused the microphone', async () => {
    const { callMedia, controls } = setup('all')
    await controls.join('!team', CHOICE, false, 'pointer')
    callMedia.devicesRefused = true

    expect(await controls.toggle('microphone', true, 'pointer')).toBe(false)
  })

  it('tells the lists of calls of a join, not of every change of the media', async () => {
    const { callMedia, controls } = setup('all')
    let changes = 0
    controls.subscribeMembers(() => {
      changes += 1
    })
    await controls.join('!team', CHOICE, false, 'pointer')
    const afterJoin = changes
    callMedia.notifyChange()

    expect(afterJoin).toBeGreaterThan(0)
    expect(changes).toBe(afterJoin)
  })

  it('switches a device of the call, its id kept out of the analytics', async () => {
    const { callMedia, analytics, controls } = setup()
    await controls.join('!team', CHOICE, false, 'pointer')

    expect(
      await controls.switchDevice('audiooutput', 'speaker', 'pointer')
    ).toBe(true)

    expect(callMedia.switches).toEqual(['audiooutput:speaker'])
    expect(analytics.events.at(-1)).toEqual({
      name: 'call_device_switched',
      roomId: '!team',
      kind: 'audiooutput',
      input: 'pointer'
    })
  })

  it('says when the browser refuses the device', async () => {
    const { callMedia, controls } = setup()
    await controls.join('!team', CHOICE, false, 'pointer')
    callMedia.devicesRefused = true

    expect(await controls.switchDevice('audioinput', 'usb', 'pointer')).toBe(
      false
    )
  })

  it('switches nothing outside a call', async () => {
    const { callMedia, analytics, controls } = setup()

    expect(await controls.switchDevice('videoinput', 'usb', 'pointer')).toBe(
      false
    )

    expect(callMedia.switches).toEqual([])
    expect(analytics.events).toEqual([])
  })

  it('asks a new token of the call when Meet no longer takes the first', async () => {
    const { calls, meetingActions, controls } = setup('all')
    await controls.join('!team', CHOICE, false, 'pointer')
    meetingActions.expiredToken = 't-!team'
    calls.serverToken = 't-new'

    expect(await controls.toggleRecording('pointer')).toEqual({ ok: true })
    expect(await controls.toggleHand('pointer')).toEqual({ ok: true })

    expect(meetingActions.actions).toEqual([
      'recording:start@t-new',
      'hand:true@t-new'
    ])
  })

  it('keeps its token when the new one is for another call of Meet', async () => {
    const { calls, meetingActions, controls, analytics } = setup('all')
    await controls.join('!team', CHOICE, false, 'pointer')
    meetingActions.expiredToken = 't-!team'
    calls.serverToken = 't-other'
    meetingActions.otherCallTokens.add('t-other')

    expect(await controls.toggleRecording('pointer')).toEqual({
      ok: false,
      error: 'meet_forbidden'
    })

    expect(meetingActions.actions).toEqual(['recording:start@t-!team'])
    expect(
      analytics.events.filter(e => e.name === 'call_meet_action_failed')
    ).toHaveLength(1)
  })

  it('asks no token for what Meet refuses with a token it takes', async () => {
    const { calls, meetingActions, controls } = setup('all')
    await controls.join('!team', CHOICE, false, 'pointer')
    calls.serverToken = 't-new'
    meetingActions.error = 'meet_forbidden'

    await controls.toggleRecording('pointer')

    expect(meetingActions.actions).toEqual(['recording:start@t-!team'])
  })

  it('reports what Meet refused', async () => {
    const { meetingActions, controls, analytics } = setup('all')
    await controls.join('!team', CHOICE, false, 'pointer')
    meetingActions.error = 'meet_forbidden'

    expect(await controls.toggleRecording('pointer')).toEqual({
      ok: false,
      error: 'meet_forbidden'
    })
    expect(analytics.events.at(-1)).toEqual({
      name: 'call_meet_action_failed',
      roomId: '!team',
      action: 'recording',
      errorCode: 'meet_forbidden'
    })
  })
})

describe('callControls.leave and incoming calls', () => {
  it('leaves the call and its media', async () => {
    const { calls, callMedia, controls } = setup()
    await controls.join('!team', CHOICE, false, 'pointer')

    await controls.leave('pointer')

    expect(calls.left).toEqual(['!team'])
    expect(callMedia.connected).toBe(null)
    expect(controls.currentRoomId()).toBe(null)
  })

  it('rings for a direct room where someone else is in a call', async () => {
    const { calls, controls } = setup()
    calls.members.set('!dm', [{ userId: '@bob:t', deviceId: 'B' }])
    calls.members.set('!team', [{ userId: '@bob:t', deviceId: 'B' }])

    expect(await controls.fetchIncomingCalls('@me:t')).toEqual(['!dm'])
  })

  it('does not ring again for a call the user left while others stay, until it ends', async () => {
    const { calls, controls } = setup()
    calls.members.set('!dm', [{ userId: '@bob:t', deviceId: 'B' }])
    await controls.join('!dm', CHOICE, true, 'pointer')
    await controls.leave('pointer')
    calls.members.set('!dm', [{ userId: '@bob:t', deviceId: 'B' }])

    expect(await controls.fetchIncomingCalls('@me:t')).toEqual([])

    // The call ends, then Bob calls again: it rings
    calls.members.set('!dm', [])
    expect(await controls.fetchIncomingCalls('@me:t')).toEqual([])
    calls.members.set('!dm', [{ userId: '@bob:t', deviceId: 'B' }])
    expect(await controls.fetchIncomingCalls('@me:t')).toEqual(['!dm'])
  })

  it('does not ring for the call the user started when a poll came before its members did (Bob, 2026-10-22)', async () => {
    const { calls, controls } = setup()
    await controls.join('!dm', CHOICE, true, 'pointer')
    // The poll runs before the membership events reached the room
    expect(await controls.fetchIncomingCalls('@me:t')).toEqual([])
    calls.members.set('!dm', [
      { userId: '@me:t', deviceId: 'A' },
      { userId: '@bob:t', deviceId: 'B' }
    ])
    await controls.leave('pointer')
    calls.members.set('!dm', [{ userId: '@bob:t', deviceId: 'B' }])

    expect(await controls.fetchIncomingCalls('@me:t')).toEqual([])
  })

  describe('the other leaves for good', () => {
    beforeEach(() => jest.useFakeTimers())
    afterEach(() => jest.useRealTimers())

    it('leaves a direct call once the other left it, a group call never (Bob, 2026-10-22)', async () => {
      const { calls, analytics, controls } = setup()
      await controls.join('!dm', CHOICE, true, 'pointer')
      // Alone, waiting for the other to answer: stays
      calls.members.set('!dm', [{ userId: '@me:t', deviceId: 'A' }])
      calls.notify()
      await jest.advanceTimersByTimeAsync(60_000)
      expect(controls.currentRoomId()).toBe('!dm')

      calls.members.set('!dm', [
        { userId: '@me:t', deviceId: 'A' },
        { userId: '@bob:t', deviceId: 'B' }
      ])
      calls.notify()
      calls.members.set('!dm', [{ userId: '@me:t', deviceId: 'A' }])
      calls.notify()
      await jest.advanceTimersByTimeAsync(30_000)

      expect(controls.currentRoomId()).toBeNull()
      expect(calls.left).toEqual(['!dm'])
      expect(analytics.events).toContainEqual({
        name: 'call_left',
        roomId: '!dm',
        input: 'auto'
      })

      await controls.join('!team', CHOICE, false, 'pointer')
      calls.members.set('!team', [
        { userId: '@me:t', deviceId: 'A' },
        { userId: '@bob:t', deviceId: 'B' }
      ])
      calls.notify()
      calls.members.set('!team', [{ userId: '@me:t', deviceId: 'A' }])
      calls.notify()
      await jest.advanceTimersByTimeAsync(60_000)
      expect(controls.currentRoomId()).toBe('!team')
    })
  })

  describe('when the other one drops out of a direct call', () => {
    const both = [
      { userId: '@me:t', deviceId: 'A' },
      { userId: '@bob:t', deviceId: 'B' }
    ]
    const alone = [{ userId: '@me:t', deviceId: 'A' }]

    const inCallWithBob = async (): Promise<ReturnType<typeof setup>> => {
      const ctx = setup()
      await ctx.controls.join('!dm', CHOICE, true, 'pointer')
      ctx.calls.members.set('!dm', both)
      ctx.calls.notify()
      await jest.advanceTimersByTimeAsync(0)
      return ctx
    }

    beforeEach(() => jest.useFakeTimers())
    afterEach(() => jest.useRealTimers())

    it('keeps the call when the membership of the other is back after 5 s', async () => {
      const { calls, callMedia, analytics, controls } = await inCallWithBob()

      calls.members.set('!dm', alone)
      calls.notify()
      await jest.advanceTimersByTimeAsync(5000)
      calls.members.set('!dm', both)
      calls.notify()
      await jest.advanceTimersByTimeAsync(60_000)

      expect(controls.currentRoomId()).toBe('!dm')
      expect(calls.left).toEqual([])
      expect(callMedia.connected).not.toBeNull()
      expect(analytics.events).not.toContainEqual(
        expect.objectContaining({ name: 'call_left' })
      )
    })

    it('keeps the call when the own membership is back after 5 s, the other staying', async () => {
      const { calls, callMedia, analytics, controls } = await inCallWithBob()

      calls.members.set('!dm', [{ userId: '@bob:t', deviceId: 'B' }])
      calls.notify()
      await jest.advanceTimersByTimeAsync(5000)
      calls.members.set('!dm', both)
      calls.notify()
      await jest.advanceTimersByTimeAsync(60_000)

      expect(controls.currentRoomId()).toBe('!dm')
      expect(calls.left).toEqual([])
      expect(callMedia.connected).not.toBeNull()
      expect(analytics.events).not.toContainEqual(
        expect.objectContaining({ name: 'call_left' })
      )
    })

    it('leaves on its own when the other is still gone after 30 s', async () => {
      const { calls, analytics, controls } = await inCallWithBob()

      calls.members.set('!dm', alone)
      calls.notify()
      await jest.advanceTimersByTimeAsync(30_000)

      expect(controls.currentRoomId()).toBeNull()
      expect(calls.left).toEqual(['!dm'])
      expect(analytics.events).toContainEqual({
        name: 'call_left',
        roomId: '!dm',
        input: 'auto'
      })
    })
  })

  it('does not ring for a call the user left from another tab, frame or device (Bob, 2026-10-22)', async () => {
    const { calls, controls } = setup()
    const now = Date.now()
    calls.members.set('!dm', [
      { userId: '@bob:t', deviceId: 'B', joinedAt: now - 20_000 }
    ])
    calls.leftAt.set('!dm', now - 10_000)

    expect(await controls.fetchIncomingCalls('@me:t')).toEqual([])

    // Bob calls again after: a new call, it rings
    calls.members.set('!dm', [
      { userId: '@bob:t', deviceId: 'B', joinedAt: now - 3_000 }
    ])
    expect(await controls.fetchIncomingCalls('@me:t')).toEqual(['!dm'])
  })

  it('stops ringing once the user joined from another tab, frame or device', async () => {
    const { calls, controls } = setup()
    calls.members.set('!dm', [
      { userId: '@bob:t', deviceId: 'B' },
      { userId: '@me:t', deviceId: 'OTHER' }
    ])

    expect(await controls.fetchIncomingCalls('@me:t')).toEqual([])
  })

  it('rings for a group while the ring of whoever started the call lasts', async () => {
    const { calls, controls } = setup()
    calls.members.set('!team', [{ userId: '@bob:t', deviceId: 'B' }])
    calls.rung.add('!team')

    expect(await controls.fetchIncomingCalls('@me:t')).toEqual(['!team'])

    calls.rung.delete('!team')
    expect(await controls.fetchIncomingCalls('@me:t')).toEqual([])
  })

  it('does not ring for a direct call started without ringing', async () => {
    const { calls, controls } = setup()
    calls.members.set('!dm', [
      { userId: '@bob:t', deviceId: 'B', joinedAt: Date.now() - 1_000 }
    ])
    const rings = await calls.fetchRings()
    calls.fetchRings = () =>
      Promise.resolve([
        ...rings,
        {
          roomId: '!dm',
          eventId: '$quiet',
          until: Date.now() + 120_000,
          isDeclined: false,
          isQuiet: true
        }
      ])

    expect(await controls.fetchIncomingCalls('@me:t')).toEqual([])
  })

  it('stops ringing once the user declined, on any device, a direct call too', async () => {
    const { calls, controls } = setup()
    calls.members.set('!dm', [{ userId: '@bob:t', deviceId: 'B' }])
    calls.rung.add('!dm')
    expect(await controls.fetchIncomingCalls('@me:t')).toEqual(['!dm'])

    await controls.decline('!dm', 'pointer')

    expect(calls.declines.has('!dm')).toBe(true)
    expect(await controls.fetchIncomingCalls('@me:t')).toEqual([])
  })

  it('tells no one of a decline when no ring is known', async () => {
    const { calls, controls } = setup()
    calls.members.set('!dm', [{ userId: '@bob:t', deviceId: 'B' }])

    await controls.decline('!dm', 'pointer')

    expect(calls.declines.has('!dm')).toBe(false)
  })

  it('leaves a direct call the other declined, and says so', async () => {
    const { calls, controls } = setup()
    calls.members.set('!dm', [{ userId: '@me:t', deviceId: 'D' }])
    await controls.join('!dm', CHOICE, true, 'pointer')
    expect(controls.declinedCalls()).toBe(0)

    calls.ownRingsDeclined.add('!dm')
    calls.notify()
    await new Promise(resolve => setTimeout(resolve))

    expect(controls.currentRoomId()).toBeNull()
    expect(calls.left).toEqual(['!dm'])
    expect(controls.declinedCalls()).toBe(1)
  })

  it('stays in a group call someone declined', async () => {
    const { calls, controls } = setup()
    calls.members.set('!team', [{ userId: '@me:t', deviceId: 'D' }])
    await controls.join('!team', CHOICE, false, 'pointer')

    calls.ownRingsDeclined.add('!team')
    calls.notify()
    await new Promise(resolve => setTimeout(resolve))

    expect(controls.currentRoomId()).toBe('!team')
    expect(controls.declinedCalls()).toBe(0)
  })

  it('stops ringing for a direct call without a ring once a ring would have ended', async () => {
    const { calls, controls } = setup()
    calls.members.set('!dm', [
      { userId: '@bob:t', deviceId: 'B', joinedAt: Date.now() - 59_000 }
    ])
    expect(await controls.fetchIncomingCalls('@me:t')).toEqual(['!dm'])

    calls.members.set('!dm', [
      { userId: '@bob:t', deviceId: 'B', joinedAt: Date.now() - 61_000 }
    ])
    expect(await controls.fetchIncomingCalls('@me:t')).toEqual([])
  })

  it('refuses a call this device holds from another tab, which LiveKit would drop', async () => {
    const { calls, controls } = setup()
    calls.members.set('!dm', [{ userId: '@me:t', deviceId: 'D' }])
    calls.joinedElsewhere.add('!dm')

    expect(await controls.join('!dm', CHOICE, true, 'pointer')).toEqual({
      ok: false,
      error: 'joined_elsewhere'
    })
    expect(calls.joined).toEqual([])
  })

  it('rings everyone of the room when starting its call', async () => {
    const { calls, controls } = setup()

    await controls.join('!team', CHOICE, false, 'pointer')

    expect(calls.joined).toEqual([
      { roomId: '!team', isVideo: false, isRinging: true, isEncrypted: false }
    ])
  })

  it('rings nobody when joining a voice room, whose call is always open (D61)', async () => {
    const { calls, controls } = setup('none', {
      ...room('!lounge', 'discussion'),
      isVoice: true
    })

    await controls.join('!lounge', CHOICE, false, 'pointer')

    expect(calls.joined).toEqual([
      {
        roomId: '!lounge',
        isVideo: false,
        isRinging: false,
        isEncrypted: false
      }
    ])
  })

  it('counts a person in the call once, whatever their devices', async () => {
    const { calls, controls } = setup()
    calls.members.set('!team', [
      { userId: '@bob:t', deviceId: 'A' },
      { userId: '@bob:t', deviceId: 'B' },
      { userId: '@zoe:t', deviceId: 'C' }
    ])

    expect((await controls.fetchCall('!team')).peopleCount).toBe(2)
  })
})
