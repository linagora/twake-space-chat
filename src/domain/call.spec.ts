import {
  RING_FALLBACK_GRACE_MS,
  RING_MS,
  currentDeviceId,
  findCallThread,
  recordingModeOf,
  ringAsks,
  shouldMirror,
  type CallMember,
  type CallRing
} from './call'
import { type Message } from './message'

type Line = Pick<Message, 'id' | 'sentAt' | 'isCallThreadRoot'>

const NOW = 1_800_000_000_000
const MINUTE = 60_000
const root = (id: string, minutesAgo: number): Line => ({
  id,
  sentAt: NOW - minutesAgo * MINUTE,
  isCallThreadRoot: true
})
const message = (id: string, minutesAgo: number): Line => ({
  id,
  sentAt: NOW - minutesAgo * MINUTE
})

describe('findCallThread (D105)', () => {
  it('takes the newest root of the channel', () => {
    expect(
      findCallThread(
        [root('$old', 120), message('$a', 60), root('$new', 5)],
        NOW
      )
    ).toBe('$new')
  })

  it('takes the first of two roots sent at once', () => {
    expect(findCallThread([root('$first', 5), root('$second', 4.8)], NOW)).toBe(
      '$first'
    )
  })

  it('finds none without a root, nor with one of an earlier day', () => {
    expect(findCallThread([message('$a', 1)], NOW)).toBe(null)
    expect(findCallThread([root('$yesterday', 13 * 60)], NOW)).toBe(null)
  })
})

describe('shouldMirror', () => {
  const tile = { isLocal: true, isScreen: false, facingMode: null } as const
  it('mirrors the own selfie camera only', () => {
    expect(shouldMirror(tile)).toBe(true)
    expect(shouldMirror({ ...tile, facingMode: 'user' })).toBe(true)
    expect(shouldMirror({ ...tile, isLocal: false })).toBe(false)
    expect(shouldMirror({ ...tile, isScreen: true })).toBe(false)
    expect(shouldMirror({ ...tile, facingMode: 'environment' })).toBe(false)
  })
})

describe('currentDeviceId', () => {
  const devices = [
    { id: 'default', label: 'Default' },
    { id: 'usb', label: 'USB' }
  ]

  test('the device in use', () => {
    expect(currentDeviceId(devices, 'usb')).toBe('usb')
  })

  test('none known, or one no longer plugged: the first, the default of the browser', () => {
    expect(currentDeviceId(devices, null)).toBe('default')
    expect(currentDeviceId(devices, 'unplugged')).toBe('default')
  })

  test('no device at all: none', () => {
    expect(currentDeviceId([], 'usb')).toBeNull()
  })
})

describe('the mode of a recording', () => {
  it('reads the transcription in the metadata of the room', () => {
    expect(recordingModeOf(true, '{"recording_mode":"transcript"}')).toBe(
      'transcript'
    )
  })

  it('reads nothing when the call server says nothing records', () => {
    expect(recordingModeOf(false, '{"recording_mode":"transcript"}')).toBeNull()
    expect(recordingModeOf(false, undefined)).toBeNull()
  })

  it.each([
    undefined,
    '',
    'not json',
    'null',
    '{}',
    '{"recording_mode":"other"}'
  ])('takes %j for a plain recording while one runs', metadata => {
    expect(recordingModeOf(true, metadata)).toBe('screen_recording')
  })
})

describe('ringAsks: a call started without ringing', () => {
  const justJoined = [
    { userId: '@bob:t', deviceId: 'B', joinedAt: NOW - 1_000 }
  ]
  const ring = (extra: Partial<CallRing> = {}): CallRing => ({
    roomId: '!dm',
    eventId: '$r',
    until: NOW + RING_MS,
    isDeclined: false,
    ...extra
  })

  it('does not ask for the user in a direct room, though the other just joined', () => {
    expect(
      ringAsks(ring({ isQuiet: true }), justJoined, '@me:t', true, NOW)
    ).toBe(false)
  })

  const joined = (msAgo: number): CallMember[] => [
    { userId: '@bob:t', deviceId: 'B', joinedAt: NOW - msAgo }
  ]

  it('still asks when no ring is known: a client that sends none, once the grace is over', () => {
    expect(RING_FALLBACK_GRACE_MS).toBe(2_000)
    expect(ringAsks(undefined, joined(2_500), '@me:t', true, NOW)).toBe(true)
  })

  it('waits for the ring before it asks: the other joined 500 ms ago, none known', () => {
    expect(ringAsks(undefined, joined(500), '@me:t', true, NOW)).toBe(false)
  })

  it('asks at once for a known real ring, though the other joined 100 ms ago', () => {
    expect(ringAsks(ring(), joined(100), '@me:t', true, NOW)).toBe(true)
  })

  it('never asks for a quiet ring, in or after the grace', () => {
    expect(
      ringAsks(ring({ isQuiet: true }), joined(500), '@me:t', true, NOW)
    ).toBe(false)
    expect(
      ringAsks(ring({ isQuiet: true }), joined(2_500), '@me:t', true, NOW)
    ).toBe(false)
  })

  it('stops asking once a ring would have ended, with no ring known', () => {
    expect(ringAsks(undefined, joined(RING_MS + 1), '@me:t', true, NOW)).toBe(
      false
    )
  })

  it('asks while a real ring lasts, until declined', () => {
    expect(ringAsks(ring(), justJoined, '@me:t', true, NOW)).toBe(true)
    expect(
      ringAsks(ring({ isDeclined: true }), justJoined, '@me:t', true, NOW)
    ).toBe(false)
  })
})
