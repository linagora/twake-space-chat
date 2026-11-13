// One suite of behaviours for `CallFrame`, run against the fake and against
// `MeetCallFrame` (both in `npm test`, the second in jsdom with a page of Meet
// the subject drives: `FakeMeetPage`). A bug from a gap between the two adds
// a case here.
import {
  CALL_FRAME_CONTAINER_WAIT_MS,
  type CallFrame,
  type CallFrameOptions
} from '@/application/ports/CallFrame'

export interface CallFrameSubject {
  port: CallFrame
  /** The frame opened last tells that the user is in the room. */
  joined(): Promise<void>
  /** The frame opened last tells that the user left. */
  left(): Promise<void>
  /** The frame opened last tells that it failed, with this code. */
  fail(code: string): Promise<void>
  /** The next open cannot reach the page of Meet. */
  makeUnreachable(): void
  /** How many frames the caller closed. */
  closed(): number
  /** An element, as the screen would own one. */
  makeContainer(): HTMLElement
  /** The element the frame open now is drawn in; null when none is open. */
  drawnIn(): HTMLElement | null
}

/** A token as the token service gives one: its `video.room` is the Meet room. */
export const MEET_ROOM = '3f0c8a52-6a39-4d7e-9a47-0b1f5c2d8e11'
export const MEET_TOKEN = [
  'e30',
  btoa(JSON.stringify({ video: { room: MEET_ROOM } })),
  'sig'
].join('.')
export const MEET_URL = 'https://meet.test'

const OPTIONS: CallFrameOptions = {
  roomId: '!room:test',
  server: { url: 'wss://sfu.test', token: MEET_TOKEN },
  meetUrl: MEET_URL,
  withCamera: false,
  withMicrophone: true
}

export function describeCallFrameContract(
  make: () => Promise<CallFrameSubject>
): void {
  let subject: CallFrameSubject
  const handlers = (): {
    events: string[]
    on: Parameters<CallFrame['open']>[1]
  } => {
    const events: string[] = []
    return {
      events,
      on: {
        onJoined: () => events.push('joined'),
        onLeft: () => events.push('left'),
        onError: code => events.push(`error:${code}`)
      }
    }
  }

  beforeEach(async () => {
    subject = await make()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  /** Opens with a container attached first, as the host of the frame does. */
  const openAttached = (
    on: Parameters<CallFrame['open']>[1]
  ): Promise<Awaited<ReturnType<CallFrame['open']>>> => {
    subject.port.attach(subject.makeContainer())
    return subject.port.open(OPTIONS, on)
  }

  it('opens, and gives a way to close', async () => {
    const result = await openAttached(handlers().on)

    expect(result.ok).toBe(true)
  })

  it('tells when the user is in the room, then when they left', async () => {
    const { events, on } = handlers()
    await openAttached(on)

    await subject.joined()
    await subject.left()

    expect(events).toEqual(['joined', 'left'])
  })

  it('tells the code of a failure of the frame', async () => {
    const { events, on } = handlers()
    await openAttached(on)

    await subject.fail('room_full')

    expect(events).toEqual(['error:room_full'])
  })

  it('fails to open when the page of Meet cannot be reached', async () => {
    subject.makeUnreachable()

    const result = await openAttached(handlers().on)

    expect(result).toEqual({ ok: false, error: 'frame_unavailable' })
  })

  it('hears nothing more once closed, and closing twice does no harm', async () => {
    const { events, on } = handlers()
    const result = await openAttached(on)
    if (!result.ok) throw new Error('did not open')

    result.close()
    result.close()
    await subject.joined()
    await subject.left()

    expect(events).toEqual([])
    expect(subject.closed()).toBeGreaterThanOrEqual(1)
  })

  it('draws the frame in the element the screen attached', async () => {
    const container = subject.makeContainer()
    subject.port.attach(container)

    await subject.port.open(OPTIONS, handlers().on)

    expect(subject.drawnIn()).toBe(container)
  })

  it('waits for the element when opened before it exists, then draws in it', async () => {
    jest.useFakeTimers()
    const container = subject.makeContainer()
    const opening = subject.port.open(OPTIONS, handlers().on)

    await jest.advanceTimersByTimeAsync(CALL_FRAME_CONTAINER_WAIT_MS - 1)
    subject.port.attach(container)
    const result = await opening

    expect(result.ok).toBe(true)
    expect(subject.drawnIn()).toBe(container)
  })

  it('gives up after 5 s without an element: the frame is unavailable', async () => {
    jest.useFakeTimers()
    const opening = subject.port.open(OPTIONS, handlers().on)

    await jest.advanceTimersByTimeAsync(CALL_FRAME_CONTAINER_WAIT_MS)

    await expect(opening).resolves.toEqual({
      ok: false,
      error: 'frame_unavailable'
    })
    expect(subject.drawnIn()).toBeNull()
  })

  it('does not wait on an element withdrawn before the open', async () => {
    jest.useFakeTimers()
    subject.port.attach(subject.makeContainer())
    subject.port.attach(null)
    const opening = subject.port.open(OPTIONS, handlers().on)

    await jest.advanceTimersByTimeAsync(CALL_FRAME_CONTAINER_WAIT_MS)

    await expect(opening).resolves.toEqual({
      ok: false,
      error: 'frame_unavailable'
    })
  })

  it('stays in its first element when another is attached during the call', async () => {
    const first = subject.makeContainer()
    subject.port.attach(first)
    await subject.port.open(OPTIONS, handlers().on)

    subject.port.attach(subject.makeContainer())

    expect(subject.drawnIn()).toBe(first)
  })

  it('loses the frame, as a user who left, when the element goes during the call', async () => {
    const { events, on } = handlers()
    await openAttached(on)
    await subject.joined()

    subject.port.attach(null)
    await subject.left()

    expect(events).toEqual(['joined', 'left'])
    expect(subject.drawnIn()).toBeNull()
  })

  it('says nothing when the element goes after the caller closed the frame', async () => {
    const { events, on } = handlers()
    const result = await openAttached(on)
    if (!result.ok) throw new Error('did not open')

    result.close()
    subject.port.attach(null)

    expect(events).toEqual([])
    expect(subject.drawnIn()).toBeNull()
  })

  it('draws the next frame in the element attached after the previous one closed', async () => {
    const first = await openAttached(handlers().on)
    if (!first.ok) throw new Error('did not open')
    first.close()
    subject.port.attach(null)
    const second = subject.makeContainer()
    subject.port.attach(second)

    await subject.port.open(OPTIONS, handlers().on)

    expect(subject.drawnIn()).toBe(second)
  })
}
