import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import {
  InMemoryCallMedia,
  InMemoryCalls
} from '@/adapters/memory/InMemoryCalls'
import { InMemoryChatRepository } from '@/adapters/memory/InMemoryChatRepository'
import { DEFAULT_CALL_CHOICE } from '@/domain/call'
import { type Room } from '@/domain/room'

import { makeCallControls } from './calls'

const room = (id: string, kind: Room['kind']): Room => ({
  id,
  name: id,
  kind,
  isSpace: false,
  postPowerLevel: 0,
  parentSpaceIds: []
})

const setup = (): {
  calls: InMemoryCalls
  callMedia: InMemoryCallMedia
  analytics: InMemoryAnalytics
  controls: ReturnType<typeof makeCallControls>
} => {
  const calls = new InMemoryCalls()
  const callMedia = new InMemoryCallMedia()
  const analytics = new InMemoryAnalytics()
  const chatRepository = new InMemoryChatRepository({
    rooms: [room('!dm', 'direct'), room('!team', 'discussion')]
  })
  return {
    calls,
    callMedia,
    analytics,
    controls: makeCallControls({ calls, callMedia, chatRepository, analytics })
  }
}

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
      { roomId: '!dm', isVideo: false, isRinging: true }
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

    expect(
      await controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')
    ).toEqual({ ok: false, error: 'no_focus' })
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
})

describe('callControls in an encrypted room', () => {
  it('hands the media keys of MatrixRTC to the media before it connects', async () => {
    const { calls, callMedia, controls } = setup()
    calls.encryptedRooms.add('!dm')
    calls.mediaKeys.set('!dm', [
      { key: new Uint8Array([1]), index: 0, participantId: '@bob:t:B' }
    ])

    await controls.join('!dm', DEFAULT_CALL_CHOICE, true, 'pointer')

    expect(callMedia.connected?.server.isEncrypted).toBe(true)
    expect(callMedia.keys).toEqual([{ index: 0, participantId: '@bob:t:B' }])
  })

  it('sets no key in a room that is not encrypted', async () => {
    const { calls, callMedia, controls } = setup()
    calls.mediaKeys.set('!team', [
      { key: new Uint8Array([1]), index: 0, participantId: '@bob:t:B' }
    ])

    await controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')

    expect(callMedia.keys).toEqual([])
  })
})

describe('callControls.leave and incoming calls', () => {
  it('leaves the call and its media', async () => {
    const { calls, callMedia, controls } = setup()
    await controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')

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
