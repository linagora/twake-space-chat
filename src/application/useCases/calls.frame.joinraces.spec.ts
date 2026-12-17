import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { DEFAULT_CALL_CHOICE } from '@/domain/call'
import { aRoom } from '@/test/builders'
import { FakeCallFrame } from '@/test/fakes/FakeCallFrame'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeCallControls } from './calls'

const CHOICE = { ...DEFAULT_CALL_CHOICE, withCamera: true }
const A = '!team'
const B = '!other'

const setup = (): {
  calls: InMemoryCalls
  callMedia: InMemoryCallMedia
  frame: FakeCallFrame
  analytics: InMemoryAnalytics
  controls: ReturnType<typeof makeCallControls>
  ports: ReturnType<typeof chatPorts>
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
  const ports = chatPorts(repository)
  const controls = makeCallControls({
    calls,
    callMedia,
    ...ports,
    analytics,
    callFrame: frame,
    meetUrl: 'https://meet.test'
  })
  return { calls, callMedia, frame, analytics, controls, ports }
}

type S = ReturnType<typeof setup>

const names = (s: S): string[] => s.analytics.events.map(e => e.name)

const settle = (): Promise<void> => jest.advanceTimersByTimeAsync(0)

const finish = async <T>(promise: Promise<T>): Promise<T | 'hung'> => {
  let value: T | 'hung' = 'hung'
  void promise.then(done => {
    value = done
    return done
  })
  await settle()
  await settle()
  return value
}

const hold = (
  target: object,
  method: string,
  roomId?: string
): (() => void) => {
  let release = (): void => undefined
  const gate = new Promise<void>(resolve => {
    release = resolve
  })
  const bag = target as Record<string, (...args: unknown[]) => Promise<unknown>>
  const original = bag[method]?.bind(target)
  if (!original) throw new Error(`no method ${method}`)
  bag[method] = async (...args) => {
    if (roomId === undefined || args[0] === roomId) await gate
    return original(...args)
  }
  return release
}

const joinInFrame = (
  s: S,
  roomId: string,
  threadRoot?: string
): ReturnType<S['controls']['join']> =>
  s.controls.join(roomId, CHOICE, false, 'pointer', threadRoot, true)

beforeEach(() => {
  jest.useFakeTimers()
})
afterEach(() => {
  jest.useRealTimers()
})

const expectNothingStarted = (s: S): void => {
  expect(s.frame.opened).toHaveLength(0)
  expect(s.calls.joined).toEqual([])
  expect(s.controls.frameState()).toBe('none')
  expect(s.controls.currentRoomId()).toBeNull()
  expect(names(s)).not.toContain('call_failed')
}

describe('a leave while join waits for the decision (room encryption, voice room)', () => {
  it.each([
    ['the encryption of the room', 'calls'],
    ['the voice room check', 'roomList']
  ] as const)(
    'cancels the join waiting on %s: no frame opens afterwards',
    async (_label, port) => {
      const s = setup()
      const release =
        port === 'calls'
          ? hold(s.calls, 'fetchCallEncryption', A)
          : hold(s.ports.roomList, 'fetchRoomList')
      const pending = joinInFrame(s, A)
      await settle()

      await s.controls.leave('pointer')
      release()
      await settle()
      const result = await finish(pending)

      expect(result).toEqual({ ok: false, error: 'frame_failed' })
      expectNothingStarted(s)
    }
  )

  it('does not poison the next join: a new call after such a leave opens its frame', async () => {
    const s = setup()
    const release = hold(s.calls, 'fetchCallEncryption', A)
    const first = joinInFrame(s, A)
    await settle()
    await s.controls.leave('pointer')
    release()
    await settle()
    await finish(first)

    const second = joinInFrame(s, A)
    await settle()
    s.frame.opened[0]?.handlers.onJoined()
    const result = await finish(second)

    expect(result).toEqual({ ok: true })
    expect(s.frame.opened).toHaveLength(1)
    expect(s.controls.frameState()).toBe('in')
    expect(s.calls.joined.map(item => item.roomId)).toEqual([A])
  })

  it('a join of another room while the first still decides takes over: only the newer frame opens', async () => {
    const s = setup()
    const release = hold(s.calls, 'fetchCallEncryption', A)
    const first = joinInFrame(s, A)
    await settle()
    const second = joinInFrame(s, B)
    await settle()
    s.frame.opened[0]?.handlers.onJoined()
    await expect(finish(second)).resolves.toEqual({ ok: true })

    release()
    await settle()
    const result = await finish(first)

    expect(result).toEqual({ ok: false, error: 'frame_failed' })
    expect(s.frame.opened).toHaveLength(1)
    expect(s.frame.opened[0]?.options.roomId).toBe(B)
    expect(s.controls.currentRoomId()).toBe(B)
    expect(s.controls.frameRoomId()).toBe(B)
    expect(s.calls.joined.map(item => item.roomId)).toEqual([B])
    expect(s.calls.left).toEqual([])
    expect(names(s)).not.toContain('call_failed')
  })
})

describe('a second join of the room whose frame is being asked for', () => {
  it('while the frame opens: ignored, one frame, both callers get the same outcome', async () => {
    const s = setup()
    const first = joinInFrame(s, A)
    await settle()
    expect(s.controls.frameState()).toBe('opening')

    const second = joinInFrame(s, A)
    await settle()
    s.frame.opened[0]?.handlers.onJoined()
    const results = await Promise.all([finish(first), finish(second)])

    expect(results).toEqual([{ ok: true }, { ok: true }])
    expect(s.frame.opened).toHaveLength(1)
    expect(s.frame.closeCounts).toEqual([0])
    expect(s.calls.joined).toHaveLength(1)
    expect(s.calls.left).toEqual([])
    expect(s.controls.frameState()).toBe('in')
    expect(names(s)).not.toContain('call_failed')
  })

  it('while join still decides (a double click): ignored too, one frame', async () => {
    const s = setup()
    const release = hold(s.calls, 'fetchCallEncryption', A)
    const first = joinInFrame(s, A)
    await settle()
    const second = joinInFrame(s, A)
    await settle()

    release()
    await settle()
    s.frame.opened[0]?.handlers.onJoined()
    const results = await Promise.all([finish(first), finish(second)])

    expect(results).toEqual([{ ok: true }, { ok: true }])
    expect(s.frame.opened).toHaveLength(1)
    expect(s.frame.closeCounts).toEqual([0])
    expect(s.calls.joined).toHaveLength(1)
    expect(names(s)).not.toContain('call_failed')
  })

  it('the frame failing ends both callers with frame_failed', async () => {
    const s = setup()
    const first = joinInFrame(s, A)
    await settle()
    const second = joinInFrame(s, A)
    await settle()

    s.frame.opened[0]?.handlers.onError('boom')
    const results = await Promise.all([finish(first), finish(second)])

    expect(results).toEqual([
      { ok: false, error: 'frame_failed' },
      { ok: false, error: 'frame_failed' }
    ])
    expect(s.frame.opened).toHaveLength(1)
    expect(s.calls.joined).toEqual([])
    expect(s.controls.frameState()).toBe('none')
  })
})

describe('a join made stale just before it is announced', () => {
  const joinedThenAnnouncing = async (
    s: S,
    roomId: string,
    threadRoot?: string
  ): Promise<{
    pending: ReturnType<S['controls']['join']>
    release: () => void
  }> => {
    const release = hold(s.calls, 'fetchCallMembers', roomId)
    const pending = joinInFrame(s, roomId, threadRoot)
    await settle()
    s.frame.opened[0]?.handlers.onJoined()
    await settle()
    return { pending, release }
  }

  it('a leave there rings nobody: no saveJoin, then no saveLeave, the frame closed', async () => {
    const s = setup()
    const { pending, release } = await joinedThenAnnouncing(s, A)

    await s.controls.leave('pointer')
    release()
    await settle()
    const result = await finish(pending)

    expect(result).toEqual({ ok: false, error: 'frame_failed' })
    expect(s.calls.joined).toEqual([])
    expect(s.calls.left).toEqual([])
    expect(s.frame.closeCounts).toEqual([1])
    expect(s.controls.frameState()).toBe('none')
    expect(s.controls.currentRoomId()).toBeNull()
    expect(names(s)).not.toContain('call_failed')
  })

  it('a join of another room there rings nobody in the first one', async () => {
    const s = setup()
    const { pending, release } = await joinedThenAnnouncing(s, A)

    const second = joinInFrame(s, B)
    await settle()
    s.frame.opened[1]?.handlers.onJoined()
    await expect(finish(second)).resolves.toEqual({ ok: true })
    release()
    await settle()
    const result = await finish(pending)

    expect(result).toEqual({ ok: false, error: 'frame_failed' })
    expect(s.calls.joined.map(item => item.roomId)).toEqual([B])
    expect(s.calls.left).toEqual([])
    expect(s.frame.closeCounts[0]).toBe(1)
    expect(s.frame.closeCounts[1]).toBe(0)
    expect(s.controls.currentRoomId()).toBe(B)
    expect(names(s)).not.toContain('call_failed')
  })

  it('the frame leaving there rings nobody and the join fails', async () => {
    const s = setup()
    const { pending, release } = await joinedThenAnnouncing(s, A)

    s.frame.opened[0]?.handlers.onLeft()
    release()
    await settle()
    const result = await finish(pending)

    expect(result === 'hung' ? 'hung' : result.ok).toBe(false)
    expect(s.calls.joined).toEqual([])
    expect(s.calls.left).toEqual([])
    expect(s.controls.frameState()).toBe('none')
    expect(s.controls.currentRoomId()).toBeNull()
  })

  it('a leave while the announcement itself is sent opens no thread for a call that ended', async () => {
    const s = setup()
    const release = hold(s.calls, 'saveJoin', A)
    const pending = joinInFrame(s, A, 'Call started')
    await settle()
    s.frame.opened[0]?.handlers.onJoined()
    await settle()

    await s.controls.leave('pointer')
    release()
    await settle()
    const result = await finish(pending)

    expect(result).toEqual({ ok: false, error: 'frame_failed' })
    expect(s.calls.threadRoots).toEqual([])
    expect(s.calls.left).toEqual([A])
    expect(s.controls.currentRoomId()).toBeNull()
    expect(names(s)).not.toContain('call_failed')
  })

  it('not stale, the same flow still announces and marks the thread (control)', async () => {
    const s = setup()
    const { pending, release } = await joinedThenAnnouncing(
      s,
      A,
      'Call started'
    )

    release()
    await settle()

    await expect(finish(pending)).resolves.toEqual({ ok: true })
    expect(s.calls.joined.map(item => item.roomId)).toEqual([A])
    expect(s.calls.threadRoots).toEqual([{ roomId: A, text: 'Call started' }])
  })
})
