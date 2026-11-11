import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { DEFAULT_CALL_CHOICE } from '@/domain/call'
import { aRoom } from '@/test/builders'
import { FakeCallFrame } from '@/test/fakes/FakeCallFrame'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeCallControls } from './calls'

/**
 * A call drawn by the page of Meet in a frame (D657, D658): the same join and
 * leave, the media is the frame's, the membership is announced once the frame
 * says the user is in. Asked with the sixth argument of `join`, `true`.
 */
const CHOICE = { ...DEFAULT_CALL_CHOICE, withCamera: true }
const IN_FRAME = true

const setup = (
  options: {
    withFrame?: boolean
    frameJoinTimeoutMs?: number
    /** The Meet of the well-known; `null` or absent: none configured. */
    meetUrl?: string | null
  } = {}
): {
  calls: InMemoryCalls
  callMedia: InMemoryCallMedia
  frame: FakeCallFrame
  analytics: InMemoryAnalytics
  controls: ReturnType<typeof makeCallControls>
  notified: { count: number }
} => {
  const calls = new InMemoryCalls()
  const callMedia = new InMemoryCallMedia()
  const frame = new FakeCallFrame()
  const analytics = new InMemoryAnalytics()
  const repository = new InMemoryChatRepository({
    rooms: [
      aRoom({ id: '!dm', name: '!dm', kind: 'direct' }),
      aRoom({ id: '!team', name: '!team', kind: 'discussion' }),
      aRoom({ id: '!other', name: '!other', kind: 'discussion' }),
      aRoom({
        id: '!lounge',
        name: '!lounge',
        kind: 'discussion',
        isVoice: true
      })
    ]
  })
  const controls = makeCallControls({
    calls,
    callMedia,
    ...chatPorts(repository),
    analytics,
    // The well-known of the deployment says where Meet is (D30)
    meetUrl:
      options.meetUrl === undefined ? 'https://meet.test' : options.meetUrl,
    ...(options.withFrame === false ? {} : { callFrame: frame }),
    ...(options.frameJoinTimeoutMs === undefined
      ? {}
      : { frameJoinTimeoutMs: options.frameJoinTimeoutMs })
  })
  const notified = { count: 0 }
  controls.subscribe(() => {
    notified.count += 1
  })
  return { calls, callMedia, frame, analytics, controls, notified }
}

/** Lets the pending promises of the use case run. */
const flush = (): Promise<void> =>
  new Promise(resolve => {
    setTimeout(resolve, 0)
  })

/** Starts a call in the frame and answers `joined` from the frame. */
const joinInFrame = async (
  s: ReturnType<typeof setup>,
  roomId = '!team',
  threadRoot?: string
): Promise<void> => {
  const pending = s.controls.join(
    roomId,
    CHOICE,
    roomId === '!dm',
    'pointer',
    threadRoot,
    IN_FRAME
  )
  await flush()
  s.frame.joined()
  await pending
}

describe('callControls.join in a frame', () => {
  it('opens the frame with the token of the call server, the choice of the user, and no media of Chat', async () => {
    const s = setup()

    const pending = s.controls.join(
      '!team',
      CHOICE,
      false,
      'pointer',
      undefined,
      IN_FRAME
    )
    await flush()

    expect(s.frame.opened).toHaveLength(1)
    expect(s.frame.opened[0]?.options).toMatchObject({
      roomId: '!team',
      server: { url: 'wss://sfu.test', token: 't-!team' },
      withCamera: true,
      withMicrophone: true
    })
    expect(s.frame.opened[0]?.options.server).toEqual({
      url: 'wss://sfu.test',
      token: 't-!team'
    })
    expect(s.callMedia.connected).toBe(null)
    s.frame.joined()
    await pending
  })

  it('hands the frame the address of Meet the well-known gave, as it is', async () => {
    const s = setup({ meetUrl: 'https://meet.example.org/api' })

    const pending = s.controls.join(
      '!team',
      CHOICE,
      false,
      'pointer',
      undefined,
      IN_FRAME
    )
    await flush()

    expect(s.frame.opened[0]?.options.meetUrl).toBe(
      'https://meet.example.org/api'
    )
    s.frame.joined()
    await pending
  })

  it('does not announce the user before the frame says they are in', async () => {
    const s = setup()

    const pending = s.controls.join(
      '!team',
      CHOICE,
      false,
      'pointer',
      undefined,
      IN_FRAME
    )
    await flush()

    expect(s.calls.joined).toEqual([])
    expect(s.controls.currentRoomId()).toBe(null)
    expect(s.analytics.events.map(event => event.name)).toEqual([
      'call_started'
    ])

    s.frame.joined()
    expect(await pending).toEqual({ ok: true })
    expect(s.calls.joined).toEqual([
      { roomId: '!team', isVideo: true, isRinging: true, isEncrypted: false }
    ])
    expect(s.controls.currentRoomId()).toBe('!team')
    expect(s.analytics.events.map(event => event.name)).toEqual([
      'call_started',
      'call_joined'
    ])
  })

  it('tells the listeners when the user is in the call', async () => {
    const s = setup()

    await joinInFrame(s)

    expect(s.notified.count).toBeGreaterThan(0)
  })

  it('says the call is in a frame, and not any more once left', async () => {
    const s = setup()

    await joinInFrame(s)
    expect(s.controls.frameState()).toBe('in')

    await s.controls.leave('pointer')
    expect(s.controls.frameState()).toBe('none')
  })

  it('opens the thread of the call of a channel once in, as a native call does (D105)', async () => {
    const s = setup()

    await joinInFrame(s, '!team', 'Call started')

    expect(s.calls.threadRoots).toEqual([
      { roomId: '!team', text: 'Call started' }
    ])
  })

  it('opens no thread in a direct conversation', async () => {
    const s = setup()

    await joinInFrame(s, '!dm', 'Call started')

    expect(s.calls.threadRoots).toEqual([])
  })

  it('ends the call and tells the room when the user leaves from inside the frame', async () => {
    const s = setup()
    await joinInFrame(s)

    s.frame.left()
    await flush()

    expect(s.calls.left).toEqual(['!team'])
    expect(s.controls.currentRoomId()).toBe(null)
    expect(s.controls.frameState()).toBe('none')
    expect(s.analytics.events.map(event => event.name)).toEqual([
      'call_started',
      'call_joined',
      'call_left'
    ])
  })

  it('closes the frame, once, when the user leaves from Chat, and a late left of the frame changes nothing', async () => {
    const s = setup()
    await joinInFrame(s)

    await s.controls.leave('pointer')
    s.frame.left()
    await flush()

    expect(s.frame.closeCount).toBe(1)
    expect(s.calls.left).toEqual(['!team'])
    expect(s.controls.currentRoomId()).toBe(null)
    expect(
      s.analytics.events.filter(event => event.name === 'call_left')
    ).toHaveLength(1)
  })

  it('closes the frame and announces nothing when the frame fails before the user is in', async () => {
    const s = setup()

    const pending = s.controls.join(
      '!team',
      CHOICE,
      false,
      'pointer',
      undefined,
      IN_FRAME
    )
    await flush()
    s.frame.fail('room_full')
    const result = await pending

    expect(result.ok).toBe(false)
    expect(s.frame.closeCount).toBe(1)
    expect(s.calls.joined).toEqual([])
    expect(s.calls.left).toEqual([])
    expect(s.controls.currentRoomId()).toBe(null)
    expect(s.controls.frameState()).toBe('none')
    expect(s.analytics.events.map(event => event.name)).toEqual([
      'call_started',
      'call_failed'
    ])
  })

  it('returns an error and announces nothing when the frame cannot open', async () => {
    const s = setup()
    s.frame.openError = 'frame_unavailable'

    const result = await s.controls.join(
      '!team',
      CHOICE,
      false,
      'pointer',
      undefined,
      IN_FRAME
    )

    expect(result.ok).toBe(false)
    expect(s.calls.joined).toEqual([])
    expect(s.controls.currentRoomId()).toBe(null)
    expect(s.controls.frameState()).toBe('none')
    expect(s.analytics.events.map(event => event.name)).toEqual([
      'call_started',
      'call_failed'
    ])
  })

  it('closes the frame and returns the error when the room refuses the announcement', async () => {
    const s = setup()
    s.calls.joinError = 'no_permission'

    const pending = s.controls.join(
      '!team',
      CHOICE,
      false,
      'pointer',
      undefined,
      IN_FRAME
    )
    await flush()
    s.frame.joined()
    const result = await pending

    expect(result).toEqual({ ok: false, error: 'no_permission' })
    expect(s.frame.closeCount).toBe(1)
    expect(s.controls.currentRoomId()).toBe(null)
    expect(s.analytics.events.map(event => event.name)).toEqual([
      'call_started',
      'call_failed'
    ])
  })

  it('refuses a room held by another tab of this device, and opens no frame', async () => {
    const s = setup()
    s.calls.joinedElsewhere.add('!team')

    const result = await s.controls.join(
      '!team',
      CHOICE,
      false,
      'pointer',
      undefined,
      IN_FRAME
    )

    expect(result).toEqual({ ok: false, error: 'joined_elsewhere' })
    expect(s.frame.opened).toEqual([])
  })

  it('opens no frame without a call server, and gives the same error as a native call', async () => {
    const noFocus = setup()
    noFocus.calls.focusUrl = null
    const noToken = setup()
    noToken.calls.serverError = 'token_failed'

    expect(
      await noFocus.controls.join(
        '!team',
        CHOICE,
        false,
        'pointer',
        undefined,
        IN_FRAME
      )
    ).toEqual({ ok: false, error: 'no_focus' })
    expect(
      await noToken.controls.join(
        '!team',
        CHOICE,
        false,
        'pointer',
        undefined,
        IN_FRAME
      )
    ).toEqual({ ok: false, error: 'token_failed' })
    expect(noFocus.frame.opened).toEqual([])
    expect(noToken.frame.opened).toEqual([])
  })

  it('closes the frame of the first room when another room is joined in a frame', async () => {
    const s = setup()
    await joinInFrame(s, '!team')

    await joinInFrame(s, '!other')

    expect(s.frame.closeCount).toBe(1)
    expect(s.controls.currentRoomId()).toBe('!other')
  })
})

describe('callControls.join keeps the native path when the frame does not apply', () => {
  it.each([
    ['the request is not for a frame', '!team', false, true, false],
    ['no frame is provided', '!team', true, false, false],
    ['the room is encrypted (D430)', '!team', true, true, true],
    ['the room is a voice room (D61)', '!lounge', true, true, false]
  ])(
    'when %s: the media connects, no frame opens, the call is not in a frame',
    async (_name, roomId, inFrame, withFrame, isEncrypted) => {
      const s = setup({ withFrame })
      if (isEncrypted) s.calls.encryptedRooms.add(roomId)

      const result = await s.controls.join(
        roomId,
        CHOICE,
        false,
        'pointer',
        undefined,
        inFrame
      )

      expect(result).toEqual({ ok: true })
      expect(s.callMedia.connected).not.toBe(null)
      expect(s.frame.opened).toEqual([])
      expect(s.controls.frameState()).toBe('none')
      expect(s.calls.joined).toHaveLength(1)
    }
  )

  it('when the well-known gives no Meet: the native call, no frame, no error', async () => {
    // A short delay: were the frame asked, it would fail here, not hang
    const s = setup({ frameJoinTimeoutMs: 50, meetUrl: null })

    const result = await s.controls.join(
      '!team',
      CHOICE,
      false,
      'pointer',
      undefined,
      IN_FRAME
    )

    expect(result).toEqual({ ok: true })
    expect(s.callMedia.connected).not.toBe(null)
    expect(s.frame.opened).toEqual([])
    expect(s.controls.frameState()).toBe('none')
    expect(s.calls.joined).toHaveLength(1)
  })

  it('hangs a native call up before it opens a frame for another room', async () => {
    const s = setup()
    await s.controls.join('!other', CHOICE, false, 'pointer')
    expect(s.callMedia.connected).not.toBe(null)

    await joinInFrame(s, '!team')

    expect(s.callMedia.connected).toBe(null)
    expect(s.controls.currentRoomId()).toBe('!team')
  })

  it('closes the frame when a native call starts in another room', async () => {
    const s = setup()
    await joinInFrame(s, '!team')

    await s.controls.join('!lounge', CHOICE, false, 'pointer', undefined, true)

    expect(s.frame.closeCount).toBe(1)
    expect(s.controls.frameState()).toBe('none')
    expect(s.controls.currentRoomId()).toBe('!lounge')
  })
})

/**
 * Between the opening of the frame and the user being in it (D657): the host
 * draws the frame at once, so the use case says "opening", with the room, and
 * tells the screens at every change. Leaving or joining another room then
 * cancels the opening: that is not a failure.
 */
const analyticsNames = (s: ReturnType<typeof setup>): string[] =>
  s.analytics.events.map(event => event.name)

/** Starts a call in the frame; the caller settles the clock to let it open. */
const startOpening = (
  s: ReturnType<typeof setup>,
  roomId = '!team'
): ReturnType<ReturnType<typeof setup>['controls']['join']> =>
  s.controls.join(
    roomId,
    CHOICE,
    roomId === '!dm',
    'pointer',
    undefined,
    IN_FRAME
  )

describe('callControls.frameState', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('is none without a call', () => {
    const s = setup()

    expect(s.controls.frameState()).toBe('none')
    expect(s.controls.frameRoomId()).toBe(null)
  })

  it('is opening, with the room, while the frame has not said the user is in, and the user is not yet announced', async () => {
    const s = setup()

    const pending = startOpening(s, '!team')

    await jest.advanceTimersByTimeAsync(0)
    await jest.advanceTimersByTimeAsync(0)

    expect(s.frame.opened).toHaveLength(1)
    expect(s.controls.frameState()).toBe('opening')
    expect(s.controls.frameRoomId()).toBe('!team')
    expect(s.calls.joined).toEqual([])

    s.frame.joined()
    expect(await pending).toEqual({ ok: true })
    expect(s.controls.frameState()).toBe('in')
    expect(s.controls.frameRoomId()).toBe('!team')
  })

  it('is already opening when the frame is asked to open', async () => {
    const s = setup()
    const seen: string[] = []
    const open = s.frame.open.bind(s.frame)
    jest.spyOn(s.frame, 'open').mockImplementation((options, handlers) => {
      seen.push(s.controls.frameState())
      return open(options, handlers)
    })

    const pending = startOpening(s)

    await jest.advanceTimersByTimeAsync(0)
    s.frame.joined()
    await pending

    expect(seen).toEqual(['opening'])
  })

  it('tells the listeners at every change: opening, in, none', async () => {
    const s = setup()
    const states: string[] = []
    s.controls.subscribe(() => {
      states.push(s.controls.frameState())
    })

    const pending = startOpening(s)

    await jest.advanceTimersByTimeAsync(0)
    expect(states).toContain('opening')
    s.frame.joined()
    await pending
    expect(states.at(-1)).toBe('in')

    await s.controls.leave('pointer')
    expect(states.at(-1)).toBe('none')
    expect(states.indexOf('opening')).toBeLessThan(states.indexOf('in'))
  })

  it('goes back to none, and tells the listeners, when the frame cannot open', async () => {
    const s = setup()
    s.frame.openError = 'frame_unavailable'
    const states: string[] = []
    s.controls.subscribe(() => {
      states.push(s.controls.frameState())
    })

    const result = await s.controls.join(
      '!team',
      CHOICE,
      false,
      'pointer',
      undefined,
      IN_FRAME
    )

    expect(result).toEqual({ ok: false, error: 'frame_failed' })
    expect(s.controls.frameState()).toBe('none')
    expect(s.controls.frameRoomId()).toBe(null)
    expect(states.at(-1)).toBe('none')
  })

  it('is never opening for a call of the media of Chat', async () => {
    const s = setup()
    s.calls.encryptedRooms.add('!other')
    const states: string[] = []
    s.controls.subscribe(() => {
      states.push(s.controls.frameState())
    })

    await s.controls.join('!team', CHOICE, false, 'pointer')
    await s.controls.join('!lounge', CHOICE, false, 'pointer', undefined, true)
    await s.controls.join('!other', CHOICE, false, 'pointer', undefined, true)

    expect(states.length).toBeGreaterThan(0)
    expect(new Set(states)).toEqual(new Set(['none']))
    expect(s.controls.frameRoomId()).toBe(null)
  })

  it('is none again, with no room, once the call is left', async () => {
    const s = setup()
    const pending = startOpening(s)
    await jest.advanceTimersByTimeAsync(0)
    s.frame.joined()
    await pending

    await s.controls.leave('pointer')

    expect(s.controls.frameState()).toBe('none')
    expect(s.controls.frameRoomId()).toBe(null)
  })
})

describe('callControls.leave while the frame opens', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('closes the frame once, announces and un-announces nothing, and ends the join without failing', async () => {
    const s = setup()
    const pending = startOpening(s)
    await jest.advanceTimersByTimeAsync(0)

    await s.controls.leave('pointer')
    const result = await pending

    expect(result).toEqual({ ok: false, error: 'frame_failed' })
    expect(s.frame.closeCount).toBe(1)
    expect(s.calls.joined).toEqual([])
    expect(s.calls.left).toEqual([])
    expect(s.controls.frameState()).toBe('none')
    expect(s.controls.frameRoomId()).toBe(null)
    expect(s.controls.currentRoomId()).toBe(null)
    expect(analyticsNames(s)).not.toContain('call_failed')
    expect(analyticsNames(s)).not.toContain('call_joined')
  })

  it('opens no frame when the user left while the call server was asked', async () => {
    const s = setup()
    let release: () => void = () => undefined
    const gate = new Promise<void>(resolve => {
      release = resolve
    })
    const ask = s.calls.fetchCallServer.bind(s.calls)
    s.calls.fetchCallServer = async (...args) => {
      await gate
      return ask(...args)
    }
    const pending = startOpening(s)
    await jest.advanceTimersByTimeAsync(0)

    await s.controls.leave('pointer')
    release()
    const result = await pending

    expect(result).toEqual({ ok: false, error: 'frame_failed' })
    expect(s.frame.opened).toEqual([])
    expect(s.controls.frameState()).toBe('none')
    expect(analyticsNames(s)).not.toContain('call_failed')
  })

  it('hangs up the call when the user left while they were being announced', async () => {
    const s = setup()
    let release: () => void = () => undefined
    const gate = new Promise<void>(resolve => {
      release = resolve
    })
    const save = s.calls.saveJoin.bind(s.calls)
    s.calls.saveJoin = async (...args) => {
      await gate
      return save(...args)
    }
    const pending = startOpening(s)
    await jest.advanceTimersByTimeAsync(0)
    s.frame.joined()
    await jest.advanceTimersByTimeAsync(0)

    await s.controls.leave('pointer')
    release()
    const result = await pending

    expect(result).toEqual({ ok: false, error: 'frame_failed' })
    expect(s.calls.left).toEqual(['!team'])
    expect(s.controls.frameState()).toBe('none')
    expect(s.controls.currentRoomId()).toBe(null)
  })

  it('tells the listeners the frame is gone', async () => {
    const s = setup()
    const pending = startOpening(s)
    await jest.advanceTimersByTimeAsync(0)
    const before = s.notified.count

    await s.controls.leave('pointer')
    await pending

    expect(s.notified.count).toBeGreaterThan(before)
  })

  it('ignores a joined that the cancelled frame says late', async () => {
    const s = setup()
    const pending = startOpening(s)
    await jest.advanceTimersByTimeAsync(0)
    await s.controls.leave('pointer')
    await pending

    s.frame.opened[0]?.handlers.onJoined()
    await jest.advanceTimersByTimeAsync(0)

    expect(s.calls.joined).toEqual([])
    expect(s.controls.frameState()).toBe('none')
    expect(s.frame.closeCount).toBe(1)
  })

  it('does not fire the timeout afterwards', async () => {
    const s = setup()
    const pending = startOpening(s)
    await jest.advanceTimersByTimeAsync(0)
    await s.controls.leave('pointer')
    await pending

    await jest.advanceTimersByTimeAsync(120_000)

    expect(s.frame.closeCount).toBe(1)
    expect(analyticsNames(s)).not.toContain('call_failed')
  })

  it('closes the frame as soon as it has opened, when the user left before the open answered', async () => {
    const s = setup()
    let release = (): void => undefined
    const gate = new Promise<void>(resolve => {
      release = resolve
    })
    const open = s.frame.open.bind(s.frame)
    jest
      .spyOn(s.frame, 'open')
      .mockImplementation(async (options, handlers) => {
        await gate
        return open(options, handlers)
      })
    const pending = startOpening(s)
    await jest.advanceTimersByTimeAsync(0)
    expect(s.controls.frameState()).toBe('opening')

    await s.controls.leave('pointer')
    expect(s.controls.frameState()).toBe('none')
    release()
    const result = await pending
    await jest.advanceTimersByTimeAsync(0)

    expect(result).toEqual({ ok: false, error: 'frame_failed' })
    expect(s.frame.closeCounts).toEqual([1])
    expect(s.calls.joined).toEqual([])
    expect(analyticsNames(s)).not.toContain('call_failed')
  })
})

describe('callControls.join of another room while the frame opens', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('cancels the first opening without failing, then opens the second', async () => {
    const s = setup()
    const first = startOpening(s, '!team')
    await jest.advanceTimersByTimeAsync(0)

    const second = startOpening(s, '!other')
    await jest.advanceTimersByTimeAsync(0)

    expect(await first).toEqual({ ok: false, error: 'frame_failed' })
    expect(s.frame.closeCounts).toEqual([1, 0])
    expect(s.frame.opened.map(o => o.options.roomId)).toEqual([
      '!team',
      '!other'
    ])
    expect(s.controls.frameState()).toBe('opening')
    expect(s.controls.frameRoomId()).toBe('!other')

    s.frame.joined()
    expect(await second).toEqual({ ok: true })
    expect(s.frame.closeCounts).toEqual([1, 0])
    expect(s.calls.joined.map(call => call.roomId)).toEqual(['!other'])
    expect(s.calls.left).toEqual([])
    expect(s.controls.frameState()).toBe('in')
    expect(s.controls.frameRoomId()).toBe('!other')
    expect(
      s.analytics.events.filter(event => event.name === 'call_failed')
    ).toEqual([])
  })

  it('ignores what the first frame says once the second is open', async () => {
    const s = setup()
    const first = startOpening(s, '!team')
    await jest.advanceTimersByTimeAsync(0)
    const second = startOpening(s, '!other')
    await first

    s.frame.opened[0]?.handlers.onJoined()
    s.frame.opened[0]?.handlers.onError('late')
    s.frame.opened[0]?.handlers.onLeft()
    await jest.advanceTimersByTimeAsync(0)

    expect(s.controls.frameState()).toBe('opening')
    expect(s.controls.frameRoomId()).toBe('!other')
    expect(s.calls.joined).toEqual([])
    s.frame.joined()
    expect(await second).toEqual({ ok: true })
    expect(s.calls.joined.map(call => call.roomId)).toEqual(['!other'])
  })
})

describe('callControls.join waits for the frame no longer than a delay', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('closes the frame and fails with frame_failed when joined does not come in time', async () => {
    const s = setup({ frameJoinTimeoutMs: 1000 })
    const pending = startOpening(s)
    await jest.advanceTimersByTimeAsync(0)

    await jest.advanceTimersByTimeAsync(999)
    expect(s.controls.frameState()).toBe('opening')
    expect(s.frame.closeCount).toBe(0)
    await jest.advanceTimersByTimeAsync(1)
    const result = await pending

    expect(result).toEqual({ ok: false, error: 'frame_failed' })
    expect(s.frame.closeCount).toBe(1)
    expect(s.controls.frameState()).toBe('none')
    expect(s.controls.frameRoomId()).toBe(null)
    expect(s.calls.joined).toEqual([])
    expect(s.calls.left).toEqual([])
    expect(analyticsNames(s)).toEqual(['call_started', 'call_failed'])
  })

  it('fails at once when the delay is 0, not after the default 30 s', async () => {
    const s = setup({ frameJoinTimeoutMs: 0 })
    const pending = startOpening(s)

    await jest.advanceTimersByTimeAsync(1)

    expect(await pending).toEqual({ ok: false, error: 'frame_failed' })
    expect(s.frame.closeCount).toBe(1)
  })

  it('waits 30 s by default', async () => {
    const s = setup()
    const pending = startOpening(s)
    await jest.advanceTimersByTimeAsync(0)

    await jest.advanceTimersByTimeAsync(29_999)
    expect(s.controls.frameState()).toBe('opening')
    await jest.advanceTimersByTimeAsync(1)

    expect(await pending).toEqual({ ok: false, error: 'frame_failed' })
    expect(s.frame.closeCount).toBe(1)
  })

  it('does not hang up a call that went well when the delay passes', async () => {
    const s = setup({ frameJoinTimeoutMs: 1000 })
    const pending = startOpening(s)
    await jest.advanceTimersByTimeAsync(0)
    s.frame.joined()
    await pending

    await jest.advanceTimersByTimeAsync(60_000)

    expect(s.controls.frameState()).toBe('in')
    expect(s.frame.closeCount).toBe(0)
    expect(s.calls.left).toEqual([])
  })
})

describe('callControls.join in a frame, when the frame says things twice or too late', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('announces the user once when joined comes twice at once', async () => {
    const s = setup()
    const pending = startOpening(s)
    await jest.advanceTimersByTimeAsync(0)

    s.frame.joined()
    s.frame.joined()
    await pending
    await jest.advanceTimersByTimeAsync(0)

    expect(s.calls.joined).toHaveLength(1)
    expect(
      analyticsNames(s).filter(name => name === 'call_joined')
    ).toHaveLength(1)
  })

  it('announces the user once when the frame reconnects and says joined again', async () => {
    const s = setup()
    const pending = startOpening(s)
    await jest.advanceTimersByTimeAsync(0)
    s.frame.joined()
    await pending

    s.frame.joined()
    await jest.advanceTimersByTimeAsync(0)

    expect(s.calls.joined).toHaveLength(1)
    expect(s.controls.frameState()).toBe('in')
    expect(s.calls.left).toEqual([])
  })

  it('ends the call once when left is followed by an error', async () => {
    const s = setup()
    const pending = startOpening(s)
    await jest.advanceTimersByTimeAsync(0)
    s.frame.joined()
    await pending

    const handlers = s.frame.opened[0]?.handlers
    handlers?.onLeft()
    handlers?.onError('after_the_end')
    await jest.advanceTimersByTimeAsync(0)

    expect(s.calls.left).toEqual(['!team'])
    expect(s.frame.closeCount).toBe(1)
    expect(analyticsNames(s).filter(name => name === 'call_left')).toHaveLength(
      1
    )
    expect(s.controls.frameState()).toBe('none')
  })

  it('ends the call once when an error is followed by left', async () => {
    const s = setup()
    const pending = startOpening(s)
    await jest.advanceTimersByTimeAsync(0)
    s.frame.joined()
    await pending

    const handlers = s.frame.opened[0]?.handlers
    handlers?.onError('boom')
    handlers?.onLeft()
    await jest.advanceTimersByTimeAsync(0)

    expect(s.calls.left).toEqual(['!team'])
    expect(analyticsNames(s).filter(name => name === 'call_left')).toHaveLength(
      1
    )
  })
})

describe('callControls.join in a frame, when the announcement fails after joined', () => {
  it('closes the frame, is none again, returns the error of the room and tracks the failure', async () => {
    const s = setup()
    s.calls.joinError = 'no_permission'

    const pending = s.controls.join(
      '!team',
      CHOICE,
      false,
      'pointer',
      undefined,
      IN_FRAME
    )
    await flush()
    s.frame.joined()
    const result = await pending

    expect(result).toEqual({ ok: false, error: 'no_permission' })
    expect(s.frame.closeCount).toBe(1)
    expect(s.controls.frameState()).toBe('none')
    expect(s.controls.frameRoomId()).toBe(null)
    expect(s.calls.left).toEqual([])
    expect(s.analytics.events).toContainEqual({
      name: 'call_failed',
      roomId: '!team',
      errorCode: 'no_permission'
    })
  })
})

describe('callControls, the frame fails in a call', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('ends the call as an automatic leave when the frame gives an error after joined', async () => {
    const s = setup()
    const pending = startOpening(s)
    await jest.advanceTimersByTimeAsync(0)
    s.frame.joined()
    await pending

    s.frame.fail('connection_lost')
    await jest.advanceTimersByTimeAsync(0)

    expect(s.calls.left).toEqual(['!team'])
    expect(s.controls.currentRoomId()).toBe(null)
    expect(s.frame.closeCount).toBe(1)
    expect(s.controls.frameState()).toBe('none')
    expect(s.controls.frameRoomId()).toBe(null)
    expect(s.analytics.events).toContainEqual({
      name: 'call_left',
      roomId: '!team',
      input: 'auto'
    })
    expect(analyticsNames(s)).not.toContain('call_failed')
  })

  it.each([
    [
      'left',
      (s: ReturnType<typeof setup>) => {
        s.frame.left()
      }
    ],
    [
      'an error',
      (s: ReturnType<typeof setup>) => {
        s.frame.fail('room_full')
      }
    ]
  ])(
    'when the frame says %s before the user is in: closes it, is none, fails with frame_failed',
    async (_name, say) => {
      const s = setup()
      const pending = startOpening(s)
      await jest.advanceTimersByTimeAsync(0)
      expect(s.controls.frameState()).toBe('opening')

      say(s)
      const result = await pending

      expect(result).toEqual({ ok: false, error: 'frame_failed' })
      expect(s.frame.closeCount).toBe(1)
      expect(s.controls.frameState()).toBe('none')
      expect(s.controls.frameRoomId()).toBe(null)
      expect(s.calls.joined).toEqual([])
      expect(s.calls.left).toEqual([])
      expect(analyticsNames(s)).toEqual(['call_started', 'call_failed'])
    }
  )
})
