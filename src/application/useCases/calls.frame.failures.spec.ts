import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type CallError, DEFAULT_CALL_CHOICE } from '@/domain/call'
import { aRoom } from '@/test/builders'
import { FakeCallFrame } from '@/test/fakes/FakeCallFrame'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeCallControls } from './calls'

/*
 * Need of 2026-11-12 (Clément, « Erreurs en toast »): when the call drawn in
 * the frame of Meet fails to open, the user must be told, by a toast, and the
 * screen before the call is already closed by then. The controls therefore say
 * every failure of a try in the frame, once, to whoever listens
 * (`subscribeFrameFailures`, listener gets the CallError): a screen mounted
 * for the whole app turns it into a toast, whatever site asked for the call
 * (button, ring, voice room). A try that someone ended (Leave, another join)
 * is no failure and says nothing; neither does a call that goes on well, nor
 * the native call (its screen shows its own error).
 */
const CHOICE = { ...DEFAULT_CALL_CHOICE, withCamera: true }

interface Setup {
  calls: InMemoryCalls
  frame: FakeCallFrame
  controls: ReturnType<typeof makeCallControls>
  told: CallError[]
  stop: () => void
}

const setup = (options: { frameJoinTimeoutMs?: number } = {}): Setup => {
  const calls = new InMemoryCalls()
  const frame = new FakeCallFrame()
  const repository = new InMemoryChatRepository({
    rooms: [
      aRoom({ id: '!team', name: '!team', kind: 'discussion' }),
      aRoom({ id: '!other', name: '!other', kind: 'discussion' })
    ]
  })
  const controls = makeCallControls({
    calls,
    callMedia: new InMemoryCallMedia(),
    ...chatPorts(repository),
    analytics: new InMemoryAnalytics(),
    meetUrl: 'https://meet.test',
    callFrame: frame,
    ...(options.frameJoinTimeoutMs === undefined
      ? {}
      : { frameJoinTimeoutMs: options.frameJoinTimeoutMs })
  })
  const told: CallError[] = []
  const stop = controls.subscribeFrameFailures(error => {
    told.push(error)
  })
  return { calls, frame, controls, told, stop }
}
type S = Setup

const join = (
  s: S,
  roomId = '!team',
  inFrame = true
): ReturnType<S['controls']['join']> =>
  s.controls.join(roomId, CHOICE, false, 'pointer', undefined, inFrame)

const flush = (): Promise<void> =>
  new Promise(resolve => {
    setTimeout(resolve, 0)
  })

describe('callControls.subscribeFrameFailures', () => {
  it('says frame_failed once when the frame cannot open', async () => {
    const s = setup()
    s.frame.openError = 'frame_unavailable'

    await join(s)

    expect(s.told).toEqual(['frame_failed'])
  })

  it('says frame_failed once when Meet answers an error before the user is in', async () => {
    const s = setup()
    const pending = join(s)
    await flush()

    s.frame.fail('token_rejected')
    await pending

    expect(s.told).toEqual(['frame_failed'])
  })

  it('says frame_failed once when the frame closes before the user is in', async () => {
    const s = setup()
    const pending = join(s)
    await flush()

    s.frame.left()
    await pending

    expect(s.told).toEqual(['frame_failed'])
  })

  it('says the cause when the call server refuses (token_failed)', async () => {
    const s = setup()
    s.calls.serverError = 'token_failed'

    await join(s)

    expect(s.told).toEqual(['token_failed'])
  })

  it('says no_focus when the server offers no calls', async () => {
    const s = setup()
    s.calls.focusUrl = null

    await join(s)

    expect(s.told).toEqual(['no_focus'])
  })

  it('says the cause when the call cannot be announced', async () => {
    const s = setup()
    s.calls.joinError = 'no_permission'
    const pending = join(s)
    await flush()
    s.frame.joined()
    await pending

    expect(s.told).toEqual(['no_permission'])
  })

  it('says frame_failed once when the opening outlasts the limit', async () => {
    jest.useFakeTimers()
    try {
      const s = setup({ frameJoinTimeoutMs: 1000 })
      const pending = join(s)
      await jest.advanceTimersByTimeAsync(999)
      expect(s.told).toEqual([])

      await jest.advanceTimersByTimeAsync(1)
      await pending

      expect(s.told).toEqual(['frame_failed'])
    } finally {
      jest.useRealTimers()
    }
  })

  it('tells once for two callers of the same room (a double click)', async () => {
    const s = setup()
    s.frame.openError = 'frame_unavailable'

    await Promise.all([join(s), join(s)])

    expect(s.told).toEqual(['frame_failed'])
  })

  it('says nothing when the user leaves while it opens, even when the frame errors late', async () => {
    const s = setup()
    const pending = join(s)
    await flush()

    await s.controls.leave('pointer')
    await pending
    s.frame.fail('unknown')
    await flush()

    expect(s.told).toEqual([])
  })

  it('says nothing for the first try when a join of another room takes over', async () => {
    const s = setup()
    const first = join(s, '!team')
    await flush()

    const second = join(s, '!other')
    await first
    await flush()
    s.frame.joined()
    await second

    expect(s.told).toEqual([])
  })

  it('says nothing when the user leaves a call that was going well', async () => {
    const s = setup()
    const pending = join(s)
    await flush()
    s.frame.joined()
    await pending

    s.frame.left()
    await flush()

    expect(s.told).toEqual([])
  })

  it('says nothing for a call that went well', async () => {
    const s = setup()
    const pending = join(s)
    await flush()
    s.frame.joined()

    expect(await pending).toEqual({ ok: true })
    expect(s.told).toEqual([])
  })

  it('says nothing for the native call (its screen shows its own error)', async () => {
    const s = setup()
    s.calls.serverError = 'token_failed'

    await join(s, '!team', false)

    expect(s.told).toEqual([])
  })

  it('stops telling a listener that unsubscribed', async () => {
    const s = setup()
    s.frame.openError = 'frame_unavailable'
    s.stop()

    await join(s)

    expect(s.told).toEqual([])
  })
})
