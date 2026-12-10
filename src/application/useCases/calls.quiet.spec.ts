import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { DEFAULT_CALL_CHOICE } from '@/domain/call'
import { type Room } from '@/domain/room'
import { aRoom } from '@/test/builders'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'

import { makeCallControls } from './calls'

/*
 * Need of 2026-12-10 (Clément): starting a video call must not always
 * interrupt the other person. At the start there is a choice: « Call » (it
 * rings, as before) or « Start without ringing » (the others get a plain
 * notification, MSC4075 `notification_type: "notification"`, and join when
 * they want).
 *
 * Shape assumed (names are free where not listed): `CallChoice` gains
 * `withoutRing?: true`; `Calls.saveJoin` options gain `isQuiet?: true`, set
 * only for a quiet start, with `isRinging: false` then. `isQuiet` is absent
 * (not false) otherwise, so the existing exact assertions keep holding.
 * `call_started` gains `isQuiet: true` for a quiet start.
 */
const QUIET = { ...DEFAULT_CALL_CHOICE, withoutRing: true as const }

const room = (id: string, kind: Room['kind'], isVoice = false): Room => ({
  ...aRoom({ id, name: id, kind }),
  ...(isVoice && { isVoice })
})

function setup(): {
  calls: InMemoryCalls
  analytics: InMemoryAnalytics
  controls: ReturnType<typeof makeCallControls>
} {
  const calls = new InMemoryCalls()
  const analytics = new InMemoryAnalytics()
  const chatRepository = new InMemoryChatRepository({
    rooms: [
      room('!dm', 'direct'),
      room('!team', 'discussion'),
      room('!lounge', 'discussion', true)
    ]
  })
  return {
    calls,
    analytics,
    controls: makeCallControls({
      calls,
      callMedia: new InMemoryCallMedia(),
      roomList: chatRepository,
      analytics
    })
  }
}

describe('starting a call, with or without ringing', () => {
  it('« Call » rings the room, as before', async () => {
    const { calls, controls } = setup()

    await controls.join('!dm', DEFAULT_CALL_CHOICE, true, 'pointer')

    expect(calls.joined).toEqual([
      expect.objectContaining({ roomId: '!dm', isRinging: true })
    ])
    expect(calls.joined[0]).not.toHaveProperty('isQuiet', true)
  })

  it('« Start without ringing » asks for a plain notification and no ring', async () => {
    const { calls, controls } = setup()

    const result = await controls.join('!dm', QUIET, true, 'pointer')

    expect(result).toEqual({ ok: true })
    expect(calls.joined).toEqual([
      expect.objectContaining({
        roomId: '!dm',
        isRinging: false,
        isQuiet: true
      })
    ])
  })

  it('does the same in a channel', async () => {
    const { calls, controls } = setup()

    await controls.join('!team', QUIET, false, 'pointer')

    expect(calls.joined).toEqual([
      expect.objectContaining({
        roomId: '!team',
        isRinging: false,
        isQuiet: true
      })
    ])
  })

  it('a voice room neither rings nor notifies, whatever the choice (D61)', async () => {
    const { calls, controls } = setup()

    await controls.join('!lounge', QUIET, false, 'pointer')

    expect(calls.joined).toEqual([
      expect.objectContaining({ roomId: '!lounge', isRinging: false })
    ])
    expect(calls.joined[0]).not.toHaveProperty('isQuiet', true)
  })

  it('joining a call that already goes on notifies nobody, whatever the choice', async () => {
    const { calls, controls } = setup()
    calls.members.set('!dm', [{ userId: '@bob:t', deviceId: 'D' }])

    await controls.join('!dm', QUIET, true, 'pointer')

    expect(calls.joined).toEqual([
      expect.objectContaining({ roomId: '!dm', isRinging: false })
    ])
    expect(calls.joined[0]).not.toHaveProperty('isQuiet', true)
  })

  it('tells analytics the call was started without ringing', async () => {
    const { analytics, controls } = setup()

    await controls.join('!dm', QUIET, true, 'pointer')

    expect(analytics.events).toContainEqual(
      expect.objectContaining({ name: 'call_started', isQuiet: true })
    )
  })
})
