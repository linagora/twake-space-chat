// One suite of behaviours for `CallFrame`, run against the fake (`npm test`)
// and, when the intent adapter exists, against it with a page of Meet that
// the subject drives (`npm run test:integration`). A bug from a gap between
// the two adds a case here.
import {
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
}

const OPTIONS: CallFrameOptions = {
  roomId: '!room:test',
  server: { url: 'wss://sfu.test', token: 'jwt' },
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

  it('opens, and gives a way to close', async () => {
    const result = await subject.port.open(OPTIONS, handlers().on)

    expect(result.ok).toBe(true)
  })

  it('tells when the user is in the room, then when they left', async () => {
    const { events, on } = handlers()
    await subject.port.open(OPTIONS, on)

    await subject.joined()
    await subject.left()

    expect(events).toEqual(['joined', 'left'])
  })

  it('tells the code of a failure of the frame', async () => {
    const { events, on } = handlers()
    await subject.port.open(OPTIONS, on)

    await subject.fail('room_full')

    expect(events).toEqual(['error:room_full'])
  })

  it('fails to open when the page of Meet cannot be reached', async () => {
    subject.makeUnreachable()

    const result = await subject.port.open(OPTIONS, handlers().on)

    expect(result).toEqual({ ok: false, error: 'frame_unavailable' })
  })

  it('hears nothing more once closed, and closing twice does no harm', async () => {
    const { events, on } = handlers()
    const result = await subject.port.open(OPTIONS, on)
    if (!result.ok) throw new Error('did not open')

    result.close()
    result.close()
    await subject.joined()
    await subject.left()

    expect(events).toEqual([])
    expect(subject.closed()).toBeGreaterThanOrEqual(1)
  })
}
