import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { DEFAULT_CALL_CHOICE } from '@/domain/call'
import { aRoom } from '@/test/builders'
import { FakeCallFrame } from '@/test/fakes/FakeCallFrame'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeCallControls } from './calls'

/**
 * The state machine of the call in a frame (D657) where things overlap: a
 * second join while the first user is being announced, the frame leaving
 * while it is being announced, a frame whose open never answers or rejects.
 * Rooms: `!team` is A (always in a frame), `!other` is B.
 */
const CHOICE = { ...DEFAULT_CALL_CHOICE, withCamera: true }
const A = '!team'
const B = '!other'

const setup = (): {
  calls: InMemoryCalls
  callMedia: InMemoryCallMedia
  frame: FakeCallFrame
  analytics: InMemoryAnalytics
  controls: ReturnType<typeof makeCallControls>
} => {
  const calls = new InMemoryCalls()
  const callMedia = new InMemoryCallMedia()
  const frame = new FakeCallFrame()
  const analytics = new InMemoryAnalytics()
  const repository = new InMemoryChatRepository({
    rooms: [
      aRoom({ id: A, name: A, kind: 'discussion' }),
      aRoom({ id: B, name: B, kind: 'discussion' })
    ]
  })
  const controls = makeCallControls({
    calls,
    callMedia,
    ...chatPorts(repository),
    analytics,
    callFrame: frame,
    meetUrl: 'https://meet.test'
  })
  return { calls, callMedia, frame, analytics, controls }
}

type S = ReturnType<typeof setup>

const names = (s: S): string[] => s.analytics.events.map(e => e.name)

const settle = (): Promise<void> => jest.advanceTimersByTimeAsync(0)

/** The announcement (`saveJoin`) of one room waits for the returned release. */
const gateSaveJoin = (s: S, roomId: string): (() => void) => {
  let release = (): void => undefined
  const gate = new Promise<void>(resolve => {
    release = resolve
  })
  const save = s.calls.saveJoin.bind(s.calls)
  s.calls.saveJoin = async (id, ...rest) => {
    if (id === roomId) await gate
    return save(id, ...rest)
  }
  return release
}

const joinInFrame = (s: S, roomId: string): ReturnType<S['controls']['join']> =>
  s.controls.join(roomId, CHOICE, false, 'pointer', undefined, true)

describe('callControls.join of another room while the first user is being announced', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  /** A is announced (its `saveJoin` waits), then the user joins B. */
  const startAThenB = async (
    s: S,
    bKind: 'frame' | 'native'
  ): Promise<{
    a: ReturnType<S['controls']['join']>
    b: ReturnType<S['controls']['join']>
    releaseA: () => void
    releaseB: () => void
  }> => {
    const releaseA = gateSaveJoin(s, A)
    const releaseB = gateSaveJoin(s, B)
    const a = joinInFrame(s, A)
    await settle()
    s.frame.opened[0]?.handlers.onJoined()
    await settle()
    if (bKind === 'native') s.calls.encryptedRooms.add(B)
    const b =
      bKind === 'frame'
        ? joinInFrame(s, B)
        : s.controls.join(B, CHOICE, false, 'pointer')
    await settle()
    if (bKind === 'frame') {
      s.frame.opened[1]?.handlers.onJoined()
      await settle()
    }
    return { a, b, releaseA, releaseB }
  }

  /** Counts the stops of the media keys of each room. */
  const watchKeys = (s: S): Record<string, number> => {
    const stops: Record<string, number> = {}
    s.calls.subscribeMediaKeys = roomId => {
      stops[roomId] = 0
      return () => {
        stops[roomId] = (stops[roomId] ?? 0) + 1
      }
    }
    return stops
  }

  describe.each([['frame'], ['native']] as const)('B in a %s', bKind => {
    const isFrame = bKind === 'frame'
    /** Closes of the frames opened so far: A's, then B's when B is a frame. */
    const closesWhileBStands = isFrame ? [1, 0] : [1]

    /** Once both announcements are done: only A is undone, B stands. */
    const expectOnlyAUndone = async (
      s: S,
      stops: Record<string, number>
    ): Promise<void> => {
      expect(s.calls.left).toEqual([A])
      expect(s.frame.closeCounts).toEqual(closesWhileBStands)
      expect(s.controls.currentRoomId()).toBe(B)
      expect(stops[B] ?? 0).toBe(0)
      expect(names(s)).not.toContain('call_failed')
      expect(s.controls.frameState()).toBe(isFrame ? 'in' : 'none')
      expect(s.controls.frameRoomId()).toBe(isFrame ? B : null)
      expect(s.controls.isEncrypted()).toBe(!isFrame)
      expect(s.callMedia.connected?.server.token).toBe(
        isFrame ? undefined : `t-${B}`
      )

      // The call on screen is B's: leaving hangs B up, and closes B's frame
      await s.controls.leave('pointer')
      expect(s.calls.left).toEqual([A, B])
      expect(s.frame.closeCounts).toEqual(isFrame ? [1, 1] : [1])
      expect(s.callMedia.connected).toBe(null)
    }

    it('undoes only the announcement of A and keeps B (A finishes first)', async () => {
      const s = setup()
      const stops = watchKeys(s)
      const { a, b, releaseA, releaseB } = await startAThenB(s, bKind)

      releaseA()
      expect(await a).toEqual({ ok: false, error: 'frame_failed' })
      // B is not touched yet: its session, media, keys and frame stand
      expect(s.calls.left).toEqual([A])
      expect(s.frame.closeCounts[0]).toBe(1)
      expect(s.controls.currentRoomId()).toBe(null)
      releaseB()
      expect(await b).toEqual({ ok: true })

      await expectOnlyAUndone(s, stops)
    })

    it('undoes only the announcement of A and keeps B (B finishes first)', async () => {
      const s = setup()
      const stops = watchKeys(s)
      const { a, b, releaseA, releaseB } = await startAThenB(s, bKind)

      releaseB()
      expect(await b).toEqual({ ok: true })
      expect(s.calls.left).toEqual([])
      releaseA()
      expect(await a).toEqual({ ok: false, error: 'frame_failed' })

      await expectOnlyAUndone(s, stops)
    })
  })
})

describe('callControls.join of B right after the frame of A failed', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('keeps B opening: the failure of A does not end the try of B', async () => {
    const s = setup()
    const a = joinInFrame(s, A)
    await settle()

    s.frame.fail('boom')
    const b = joinInFrame(s, B)
    await settle()

    expect(await a).toEqual({ ok: false, error: 'frame_failed' })
    expect(s.controls.frameState()).toBe('opening')
    expect(s.controls.frameRoomId()).toBe(B)

    s.frame.joined()
    expect(await b).toEqual({ ok: true })
    expect(s.controls.frameState()).toBe('in')
    expect(s.controls.frameRoomId()).toBe(B)
  })
})

describe('callControls.join in a frame that leaves while the user is announced', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it.each([
    [
      'left',
      (s: S) => {
        s.frame.left()
      }
    ],
    [
      'an error',
      (s: S) => {
        s.frame.fail('connection_lost')
      }
    ],
    [
      'left, then an error',
      (s: S) => {
        s.frame.left()
        s.frame.fail('connection_lost')
      }
    ]
  ])(
    'hangs the call up once announced when the frame says %s meanwhile',
    async (_name, say) => {
      const s = setup()
      const release = gateSaveJoin(s, A)
      const pending = joinInFrame(s, A)
      await settle()
      s.frame.joined()
      await settle()

      say(s)
      await settle()
      release()
      const result = await pending

      expect(result).toEqual({ ok: false, error: 'frame_failed' })
      // The ring went out with the announcement, and is followed by the hang up
      expect(s.calls.joined.map(call => call.roomId)).toEqual([A])
      expect(s.calls.left).toEqual([A])
      expect(s.controls.currentRoomId()).toBe(null)
      expect(s.controls.frameState()).toBe('none')
      expect(s.controls.frameRoomId()).toBe(null)
      expect(s.frame.closeCount).toBe(1)
      expect(s.analytics.events.filter(e => e.name === 'call_failed')).toEqual([
        { name: 'call_failed', roomId: A, errorCode: 'frame_failed' }
      ])
      // As many hang ups as announcements
      expect(names(s).filter(n => n === 'call_left')).toHaveLength(
        names(s).filter(n => n === 'call_joined').length
      )
    }
  )
})

describe('callControls.join when the frame never answers its open', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] })
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  /** The open of the frame answers when the returned function is called. */
  const holdOpen = (s: S): (() => Promise<void>) => {
    let answer = (): void => undefined
    const gate = new Promise<void>(resolve => {
      answer = resolve
    })
    const open = s.frame.open.bind(s.frame)
    jest.spyOn(s.frame, 'open').mockImplementation(async (options, on) => {
      await gate
      return open(options, on)
    })
    return async () => {
      answer()
      await settle()
    }
  }

  it('ends the join and the leave at once on leave, without waiting for the open', async () => {
    const s = setup()
    holdOpen(s)
    let isDone = false
    const pending = joinInFrame(s, A).then(result => {
      isDone = true
      return result
    })
    await settle()
    expect(s.controls.frameState()).toBe('opening')

    await s.controls.leave('pointer')
    await settle()

    expect(isDone).toBe(true)
    expect(await pending).toEqual({ ok: false, error: 'frame_failed' })
    expect(s.controls.frameState()).toBe('none')
    expect(s.controls.frameRoomId()).toBe(null)
    expect(names(s)).not.toContain('call_failed')
  })

  it('closes the frame, once, when the open finally answers after the leave', async () => {
    const s = setup()
    const answer = holdOpen(s)
    const pending = joinInFrame(s, A)
    await settle()
    await s.controls.leave('pointer')
    await pending
    expect(s.frame.closeCount).toBe(0)

    await answer()

    expect(s.frame.closeCount).toBe(1)
    expect(s.calls.joined).toEqual([])
    expect(s.controls.frameState()).toBe('none')
  })

  it('fails with frame_failed at the delay, and closes the frame if the open answers after', async () => {
    const s = setup()
    const answer = holdOpen(s)
    const pending = joinInFrame(s, A)
    await settle()

    await jest.advanceTimersByTimeAsync(30_000)

    expect(await pending).toEqual({ ok: false, error: 'frame_failed' })
    expect(s.controls.frameState()).toBe('none')
    expect(s.analytics.events).toContainEqual({
      name: 'call_failed',
      roomId: A,
      errorCode: 'frame_failed'
    })
    await answer()
    expect(s.frame.closeCount).toBe(1)
  })
})

describe('callControls.join when the open of the frame rejects', () => {
  const unhandled: unknown[] = []
  const onUnhandled = (reason: unknown): void => {
    unhandled.push(reason)
  }
  const realTick = (): Promise<void> =>
    new Promise(resolve => {
      setImmediate(resolve)
    })

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] })
    unhandled.length = 0
    process.on('unhandledRejection', onUnhandled)
  })
  afterEach(() => {
    process.off('unhandledRejection', onUnhandled)
    jest.useRealTimers()
  })

  it('fails at once with frame_failed and tracks it, not after the delay', async () => {
    const s = setup()
    jest.spyOn(s.frame, 'open').mockRejectedValue(new Error('no host'))
    let isDone = false
    const pending = joinInFrame(s, A).then(result => {
      isDone = true
      return result
    })

    await settle()
    await realTick()

    expect(isDone).toBe(true)
    expect(await pending).toEqual({ ok: false, error: 'frame_failed' })
    expect(s.controls.frameState()).toBe('none')
    expect(s.controls.frameRoomId()).toBe(null)
    expect(s.calls.joined).toEqual([])
    expect(s.analytics.events).toContainEqual({
      name: 'call_failed',
      roomId: A,
      errorCode: 'frame_failed'
    })
  })

  it('leaves no unhandled rejection', async () => {
    const s = setup()
    jest.spyOn(s.frame, 'open').mockRejectedValue(new Error('no host'))
    void joinInFrame(s, A)

    await settle()
    await realTick()
    await realTick()

    expect(unhandled).toEqual([])
  })

  it('resolves the join and leaves no unhandled rejection when the user left before the rejection', async () => {
    const s = setup()
    let reject = (_error: Error): void => undefined
    jest.spyOn(s.frame, 'open').mockImplementation(
      () =>
        new Promise((_resolve, _reject) => {
          reject = _reject
        })
    )
    const pending = joinInFrame(s, A)
    await settle()
    await s.controls.leave('pointer')

    reject(new Error('no host'))
    await settle()
    await realTick()

    await expect(pending).resolves.toEqual({
      ok: false,
      error: 'frame_failed'
    })
    expect(unhandled).toEqual([])
    expect(names(s)).not.toContain('call_failed')
  })
})
