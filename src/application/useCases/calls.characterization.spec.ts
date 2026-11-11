import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { DEFAULT_CALL_CHOICE } from '@/domain/call'
import { aRoom } from '@/test/builders'
import { FakeCallFrame } from '@/test/fakes/FakeCallFrame'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeCallControls } from './calls'

/**
 * What join and leave do today, whatever way the call is drawn: every call
 * goes through them. Pinned before the announcement of the membership is
 * moved (D657), so that nothing changes when the Meet frame is off.
 */
const CHOICE = DEFAULT_CALL_CHOICE

class LoggedCalls extends InMemoryCalls {
  readonly log: string[]
  readonly stopped: string[] = []
  constructor(log: string[]) {
    super()
    this.log = log
  }
  override saveJoin(
    ...args: Parameters<InMemoryCalls['saveJoin']>
  ): ReturnType<InMemoryCalls['saveJoin']> {
    this.log.push('saveJoin')
    return super.saveJoin(...args)
  }
  override saveLeave(roomId: string): Promise<void> {
    this.log.push('saveLeave')
    return super.saveLeave(roomId)
  }
  override subscribeMediaKeys(
    ...args: Parameters<InMemoryCalls['subscribeMediaKeys']>
  ): () => void {
    this.log.push(`keys:${args[0]}`)
    super.subscribeMediaKeys(...args)
    return () => {
      this.log.push(`stopKeys:${args[0]}`)
    }
  }
}

class LoggedMedia extends InMemoryCallMedia {
  readonly log: string[]
  constructor(log: string[]) {
    super()
    this.log = log
  }
  override connect(
    ...args: Parameters<InMemoryCallMedia['connect']>
  ): ReturnType<InMemoryCallMedia['connect']> {
    this.log.push('connect')
    return super.connect(...args)
  }
  override disconnect(): Promise<void> {
    this.log.push('disconnect')
    return super.disconnect()
  }
}

const setup = (
  options: { withFrame?: boolean } = {}
): {
  log: string[]
  calls: LoggedCalls
  callMedia: LoggedMedia
  analytics: InMemoryAnalytics
  controls: ReturnType<typeof makeCallControls>
  notified: { count: number }
} => {
  const log: string[] = []
  const calls = new LoggedCalls(log)
  const callMedia = new LoggedMedia(log)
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
    ...(options.withFrame ? { callFrame: new FakeCallFrame() } : {})
  })
  const notified = { count: 0 }
  controls.subscribe(() => {
    notified.count += 1
  })
  return { log, calls, callMedia, analytics, controls, notified }
}

describe('callControls.join, as every call lives it', () => {
  it('connects the media before it announces the user (D25)', async () => {
    const { log, controls } = setup()

    await controls.join('!team', CHOICE, false, 'pointer')

    expect(log).toEqual(['connect', 'saveJoin'])
  })

  it('rings in every room but a voice room, and writes the encryption of the room', async () => {
    const { calls, controls } = setup()
    calls.encryptedRooms.add('!team')

    await controls.join(
      '!team',
      { ...CHOICE, withCamera: true },
      false,
      'pointer'
    )
    await controls.leave('pointer')
    await controls.join('!lounge', CHOICE, false, 'pointer')

    expect(calls.joined).toEqual([
      { roomId: '!team', isVideo: true, isRinging: true, isEncrypted: true },
      {
        roomId: '!lounge',
        isVideo: false,
        isRinging: false,
        isEncrypted: false
      }
    ])
  })

  it('hangs the media up, then returns the error, when the room refuses the announcement', async () => {
    const { log, calls, analytics, controls, notified } = setup()
    calls.joinError = 'no_permission'

    const result = await controls.join('!team', CHOICE, false, 'pointer')

    expect(result).toEqual({ ok: false, error: 'no_permission' })
    expect(log).toEqual(['connect', 'saveJoin', 'disconnect'])
    expect(controls.currentRoomId()).toBe(null)
    expect(analytics.events.map(event => event.name)).toEqual([
      'call_started',
      'call_failed'
    ])
    expect(analytics.events[1]).toMatchObject({
      roomId: '!team',
      errorCode: 'no_permission'
    })
    expect(notified.count).toBe(0)
  })

  it('opens a thread for no voice room, and a failing thread does not fail the call (D105)', async () => {
    const { calls, controls } = setup()

    await controls.join('!lounge', CHOICE, false, 'pointer', 'Meeting')
    await controls.leave('pointer')
    calls.saveCallThreadRoot = () => Promise.reject(new Error('no thread'))
    const result = await controls.join(
      '!team',
      CHOICE,
      false,
      'pointer',
      'Meeting'
    )

    expect(calls.threadRoots).toEqual([])
    expect(result).toEqual({ ok: true })
    expect(controls.currentRoomId()).toBe('!team')
  })

  it('opens the thread only after the user is announced', async () => {
    const { calls, controls } = setup()
    let sawJoin = false
    calls.saveCallThreadRoot = (roomId, text) => {
      sawJoin = calls.joined.length === 1
      calls.threadRoots.push({ roomId, text })
      return Promise.resolve()
    }

    await controls.join('!team', CHOICE, false, 'pointer', 'Meeting')

    expect(sawJoin).toBe(true)
  })

  it('refuses a call held by another tab without connecting, announcing or disturbing the call at hand', async () => {
    const { log, calls, analytics, controls } = setup()
    await controls.join('!team', CHOICE, false, 'pointer')
    log.length = 0
    calls.joinedElsewhere.add('!other')

    const result = await controls.join('!other', CHOICE, false, 'keyboard')

    expect(result).toEqual({ ok: false, error: 'joined_elsewhere' })
    expect(log).toEqual([])
    expect(controls.currentRoomId()).toBe('!team')
    expect(analytics.events.map(event => event.name)).toEqual([
      'call_started',
      'call_joined',
      'call_started',
      'call_failed'
    ])
    expect(analytics.events[3]).toMatchObject({
      roomId: '!other',
      errorCode: 'joined_elsewhere'
    })
  })

  it('rejoins the room of its own call without asking whether another tab holds it', async () => {
    const { calls, controls } = setup()
    await controls.join('!team', CHOICE, false, 'pointer')
    calls.joinedElsewhere.add('!team')

    expect(await controls.join('!team', CHOICE, false, 'pointer')).toEqual({
      ok: true
    })
  })

  it('leaves the media of the call at hand before it connects another', async () => {
    const { log, controls } = setup()
    await controls.join('!team', CHOICE, false, 'pointer')
    log.length = 0

    await controls.join('!other', CHOICE, false, 'pointer')

    expect(log.slice(0, 3)).toEqual(['disconnect', 'connect', 'saveJoin'])
    expect(controls.currentRoomId()).toBe('!other')
  })

  it('starts the keys before the media connects, and stops them on a failed connection', async () => {
    const { log, calls, callMedia, controls } = setup()
    calls.encryptedRooms.add('!team')

    await controls.join('!team', CHOICE, false, 'pointer')
    expect(log).toEqual(['keys:!team', 'connect', 'saveJoin'])

    log.length = 0
    callMedia.connectError = 'media_failed'
    await controls.join('!team', CHOICE, false, 'pointer')
    expect(log).toEqual([
      'disconnect',
      'stopKeys:!team',
      'keys:!team',
      'connect'
    ])
  })

  it('tracks the start with the camera and input, then the join, and tells the screens', async () => {
    const { analytics, controls, notified } = setup()

    await controls.join(
      '!team',
      { ...CHOICE, withCamera: true },
      false,
      'keyboard'
    )

    expect(analytics.events).toEqual([
      expect.objectContaining({
        name: 'call_started',
        roomId: '!team',
        isVideo: true,
        input: 'keyboard'
      }),
      expect.objectContaining({ name: 'call_joined', roomId: '!team' })
    ])
    expect(notified.count).toBe(1)
  })

  it('tracks a failed call with its error and no join', async () => {
    const { calls, analytics, controls } = setup()
    calls.focusUrl = null

    await controls.join('!team', CHOICE, false, 'pointer')

    expect(analytics.events.map(event => event.name)).toEqual([
      'call_started',
      'call_failed'
    ])
    expect(analytics.events[1]).toMatchObject({ errorCode: 'no_focus' })
  })
})

describe('callControls.leave, as every call lives it', () => {
  it('stops the keys, hangs the media up, then leaves the membership', async () => {
    const { log, calls, analytics, controls, notified } = setup()
    calls.encryptedRooms.add('!team')
    await controls.join('!team', CHOICE, false, 'pointer')
    log.length = 0
    notified.count = 0

    await controls.leave('keyboard')

    expect(log).toEqual(['stopKeys:!team', 'disconnect', 'saveLeave'])
    expect(calls.left).toEqual(['!team'])
    expect(controls.currentRoomId()).toBe(null)
    expect(analytics.events.at(-1)).toMatchObject({
      name: 'call_left',
      roomId: '!team',
      input: 'keyboard'
    })
    expect(notified.count).toBe(1)
  })

  it('has the session gone before the media is hung up', async () => {
    const { callMedia, controls } = setup()
    await controls.join('!team', CHOICE, false, 'pointer')
    let during: string | null = 'unset'
    const disconnect = callMedia.disconnect.bind(callMedia)
    callMedia.disconnect = () => {
      during = controls.currentRoomId()
      return disconnect()
    }

    await controls.leave('pointer')

    expect(during).toBe(null)
  })

  it('does nothing when in no call: nothing sent, tracked or announced', async () => {
    const { log, calls, analytics, controls, notified } = setup()

    await controls.leave('pointer')

    expect(log).toEqual([])
    expect(calls.left).toEqual([])
    expect(analytics.events).toEqual([])
    expect(notified.count).toBe(0)
  })

  it('does nothing the second time', async () => {
    const { calls, analytics, controls } = setup()
    await controls.join('!team', CHOICE, false, 'pointer')
    await controls.leave('pointer')
    const events = analytics.events.length

    await controls.leave('pointer')

    expect(calls.left).toEqual(['!team'])
    expect(analytics.events).toHaveLength(events)
  })
})

/**
 * D25 and the cost of the frame (D657): a call that is not drawn in a frame
 * reaches the media as fast as before the frame existed. The turns of the
 * microtask queue that pass before `connect` are counted, so that a new
 * `await` before it shows.
 */
const TURNS_BEFORE_CONNECT = 4

const turnsBeforeConnect = async (
  options: { withFrame?: boolean },
  inFrame?: boolean
): Promise<number> => {
  const { log, controls } = setup(options)
  const pending = controls.join(
    '!team',
    CHOICE,
    false,
    'pointer',
    undefined,
    inFrame
  )
  let turns = 0
  while (!log.includes('connect') && turns < 100) {
    await Promise.resolve()
    turns += 1
  }
  await pending
  return turns
}

describe('callControls.join, a call that is not for a frame', () => {
  it('reaches the media in as many turns whether the frame is asked for as false, left out, or not offered', async () => {
    const left = await turnsBeforeConnect({ withFrame: true })
    const asFalse = await turnsBeforeConnect({ withFrame: true }, false)
    const withoutFrame = await turnsBeforeConnect({})

    expect(left).toBe(TURNS_BEFORE_CONNECT)
    expect(asFalse).toBe(TURNS_BEFORE_CONNECT)
    expect(withoutFrame).toBe(TURNS_BEFORE_CONNECT)
  })

  it('keeps the same journal with a frame offered but not asked for', async () => {
    const left = setup({ withFrame: true })
    const asFalse = setup({ withFrame: true })

    await left.controls.join('!team', CHOICE, false, 'pointer')
    await asFalse.controls.join(
      '!team',
      CHOICE,
      false,
      'pointer',
      undefined,
      false
    )

    expect(left.log).toEqual(['connect', 'saveJoin'])
    expect(asFalse.log).toEqual(['connect', 'saveJoin'])
  })
})
