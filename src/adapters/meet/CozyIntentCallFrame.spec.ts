/** @jest-environment jsdom */
import { WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { sso, stackAnswer, TOKEN_EXCHANGE } from '@/adapters/drive/testing'
import {
  CALL_FRAME_CONTAINER_WAIT_MS,
  type CallFrame,
  type CallFrameHandlers,
  type CallFrameOptions
} from '@/application/ports/CallFrame'
import {
  describeCallFrameContract,
  MEET_ROOM,
  MEET_TOKEN
} from '@/application/ports/contracts/CallFrame.contract'

import { CozyIntentCallFrame } from './CozyIntentCallFrame'

// How long Meet has to say it is ready (`onReadyToUse`)
const READY_MS = 30_000

const options: CallFrameOptions = {
  roomId: '!room:example.org',
  server: { url: 'wss://livekit.example.org', token: MEET_TOKEN },
  meetUrl: 'https://meet.example.org/api',
  withCamera: true,
  withMicrophone: false
}

interface Started {
  onResult: (result: unknown) => void
  onReadyToUse: () => void
  settle: (result?: unknown) => void
  fail: (error: unknown) => void
  stop: jest.Mock
  sendData: jest.Mock
  container: HTMLElement
}

const realFetch = global.fetch
let created: unknown[][] = []
let started: Started[] = []

async function fakeIntents(): Promise<void> {
  const intents = await import('cozy-interapp')
  jest.spyOn(intents.default.prototype, 'create').mockImplementation(((
    ...args: unknown[]
  ) => {
    created.push(args)
    return Object.assign(Promise.resolve(), {
      start: (
        container: HTMLElement,
        callbacks: {
          onResult: (result: unknown) => void
          onReadyToUse: () => void
        }
      ) => {
        let settle: (result?: unknown) => void = () => undefined
        let fail: (error: unknown) => void = () => undefined
        const stop = jest.fn()
        const sendData = jest.fn()
        const run = Object.assign(
          new Promise<unknown>((resolve, reject) => {
            settle = resolve
            fail = reject
          }),
          { stop, sendData }
        )
        started.push({ ...callbacks, settle, fail, stop, sendData, container })
        return run
      }
    })
  }) as never)
}

function frameOf(signedIn = true): {
  frame: CozyIntentCallFrame
  stack: WorkplaceStack
} {
  const stack = new WorkplaceStack(
    'https://{workplaceFqdn}',
    signedIn ? sso : { ...sso, getIdToken: () => null },
    'alice'
  )
  return { frame: new CozyIntentCallFrame(stack), stack }
}

function handlers(): CallFrameHandlers & {
  onJoined: jest.Mock
  onLeft: jest.Mock
  onError: jest.Mock
} {
  return { onJoined: jest.fn(), onLeft: jest.fn(), onError: jest.fn() }
}

async function flush(): Promise<void> {
  for (let tries = 0; tries < 10; tries += 1) {
    await new Promise(resolve => {
      setTimeout(resolve, 0)
    })
  }
}

async function opened(): Promise<{
  frame: CozyIntentCallFrame
  container: HTMLElement
  h: ReturnType<typeof handlers>
  result: Awaited<ReturnType<CozyIntentCallFrame['open']>>
}> {
  const { frame } = frameOf()
  const container = document.createElement('div')
  frame.attach(container)
  const h = handlers()
  const result = await frame.open(options, h)
  return { frame, container, h, result }
}

beforeEach(async () => {
  created = []
  started = []
  global.fetch = jest.fn(() => stackAnswer(TOKEN_EXCHANGE)) as never
  await fakeIntents()
})

afterEach(() => {
  global.fetch = realFetch
  jest.restoreAllMocks()
  jest.useRealTimers()
})

describe('CozyIntentCallFrame keeps the contract of CallFrame', () => {
  describeCallFrameContract(() => {
    const { frame } = frameOf()
    let unreachable = false
    let closes = 0
    const last = (): Started | undefined => started[started.length - 1]
    const say = (event: unknown): Promise<void> => {
      last()?.onResult(event)
      return Promise.resolve()
    }
    const port: CallFrame = {
      attach: container => {
        frame.attach(container)
      },
      open: async (opened, on) => {
        // A token that tells no room: the service cannot be addressed
        const asked = unreachable
          ? { ...opened, server: { ...opened.server, token: 'garbage' } }
          : opened
        const result = await frame.open(asked, on)
        if (!result.ok) return result
        return {
          ok: true,
          close: () => {
            closes += 1
            result.close()
          }
        }
      }
    }
    return Promise.resolve({
      port,
      joined: () => say({ event: 'joined' }),
      left: () => say({ event: 'left' }),
      fail: code => say({ event: 'error', code }),
      makeUnreachable: () => {
        unreachable = true
      },
      closed: () => closes,
      makeContainer: () => document.createElement('div'),
      drawnIn: () => {
        const live = last()
        return live && live.stop.mock.calls.length === 0 ? live.container : null
      }
    })
  })
})

describe('CozyIntentCallFrame', () => {
  it('asks the stack for an OPEN of io.cozy.visio.rooms with the Meet room of the token, the token, the devices and no name, and no LiveKit token in any URL', async () => {
    const { result } = await opened()

    expect(result.ok).toBe(true)
    expect(created).toEqual([
      [
        'OPEN',
        'io.cozy.visio.rooms',
        { room: MEET_ROOM, token: MEET_TOKEN, audio: false, video: true }
      ]
    ])
    expect(Object.keys(created[0]?.[2] ?? {})).not.toContain('displayName')
    expect(JSON.stringify(created)).not.toContain('http')
  })

  it('gives the display name of the user to the service when there is one', async () => {
    const { frame } = frameOf()
    frame.attach(document.createElement('div'))

    await frame.open({ ...options, displayName: 'Alice' }, handlers())

    expect(created[0]?.[2]).toEqual({
      room: MEET_ROOM,
      token: MEET_TOKEN,
      audio: false,
      video: true,
      displayName: 'Alice'
    })
  })

  it.each([
    ['garbage', 'garbage'],
    ['a token with no room', `e30.${btoa(JSON.stringify({ video: {} }))}.sig`]
  ])(
    "answers 'frame_unavailable', when the token is %s",
    async (_name, token) => {
      const { frame } = frameOf()
      frame.attach(document.createElement('div'))

      await expect(
        frame.open(
          { ...options, server: { ...options.server, token } },
          handlers()
        )
      ).resolves.toEqual({ ok: false, error: 'frame_unavailable' })
      expect(created).toEqual([])
    }
  )

  it('starts the intent in the attached element', async () => {
    const { container } = await opened()

    expect(started).toHaveLength(1)
    expect(started[0]?.container).toBe(container)
  })

  describe('what the service of Meet says', () => {
    it('tells the user is in the room on { event: "joined" }', async () => {
      const { h } = await opened()

      started[0]?.onResult({ event: 'joined' })

      expect(h.onJoined).toHaveBeenCalledTimes(1)
      expect(h.onLeft).not.toHaveBeenCalled()
    })

    it('tells the user left on { event: "left" }, once, even if the intent then ends', async () => {
      const { h } = await opened()

      started[0]?.onResult({ event: 'left' })
      started[0]?.settle(null)
      await flush()

      expect(h.onLeft).toHaveBeenCalledTimes(1)
    })

    it('tells the user left when the service ends the intent (terminate or cancel)', async () => {
      const { h } = await opened()

      started[0]?.settle(null)
      await flush()

      expect(h.onLeft).toHaveBeenCalledTimes(1)
      expect(h.onError).not.toHaveBeenCalled()
    })

    it('gives the code of { event: "error", code }', async () => {
      const { h } = await opened()

      started[0]?.onResult({ event: 'error', code: 'room_full' })

      expect(h.onError).toHaveBeenCalledWith('room_full')
    })

    it('gives an error when the intent is rejected', async () => {
      const { h } = await opened()

      started[0]?.fail(new Error('boom'))
      await flush()

      expect(h.onError).toHaveBeenCalledTimes(1)
      expect(h.onLeft).not.toHaveBeenCalled()
    })

    it.each([
      ['null', null],
      ['a string', 'joined'],
      ['an unknown event', { event: 'dance' }],
      ['an error without a code', { event: 'error' }],
      ['an error with a numeric code', { event: 'error', code: 3 }],
      ['no event', { status: 'joined' }]
    ])('ignores %s', async (_name, message) => {
      const { h } = await opened()

      started[0]?.onResult(message)
      await flush()

      expect(h.onJoined).not.toHaveBeenCalled()
      expect(h.onLeft).not.toHaveBeenCalled()
      expect(h.onError).not.toHaveBeenCalled()
    })
  })

  describe('when Meet does not show', () => {
    it("answers 'unreachable' once the delay is over without onReadyToUse", async () => {
      jest.useFakeTimers()
      const { frame } = frameOf()
      frame.attach(document.createElement('div'))
      const h = handlers()
      const opening = frame.open(options, h)
      await jest.advanceTimersByTimeAsync(1)
      await opening

      await jest.advanceTimersByTimeAsync(READY_MS)

      expect(h.onError).toHaveBeenCalledWith('unreachable')
      expect(started[0]?.stop).toHaveBeenCalled()
    })

    it('keeps waiting for the call once Meet is ready', async () => {
      jest.useFakeTimers()
      const { frame } = frameOf()
      frame.attach(document.createElement('div'))
      const h = handlers()
      const opening = frame.open(options, h)
      await jest.advanceTimersByTimeAsync(1)
      await opening
      started[0]?.onReadyToUse()

      await jest.advanceTimersByTimeAsync(READY_MS * 2)

      expect(h.onError).not.toHaveBeenCalled()
    })

    it("answers 'frame_unavailable' with no sign-in to the stack", async () => {
      const { frame } = frameOf(false)
      frame.attach(document.createElement('div'))

      await expect(frame.open(options, handlers())).resolves.toEqual({
        ok: false,
        error: 'frame_unavailable'
      })
      expect(created).toEqual([])
    })

    it("answers 'frame_unavailable' when the stack refuses the sign-in", async () => {
      const { frame, stack } = frameOf()
      jest.spyOn(stack, 'sdk').mockRejectedValue(new Error('no_workplace'))
      frame.attach(document.createElement('div'))

      await expect(frame.open(options, handlers())).resolves.toEqual({
        ok: false,
        error: 'frame_unavailable'
      })
      expect(created).toEqual([])
    })

    it("answers 'frame_unavailable' when no element is attached within the delay", async () => {
      jest.useFakeTimers()
      const { frame } = frameOf()
      const opening = frame.open(options, handlers())

      await jest.advanceTimersByTimeAsync(CALL_FRAME_CONTAINER_WAIT_MS)

      await expect(opening).resolves.toEqual({
        ok: false,
        error: 'frame_unavailable'
      })
    })

    it('goes on when the element comes while open waits for it', async () => {
      const { frame } = frameOf()
      const opening = frame.open(options, handlers())
      const container = document.createElement('div')

      frame.attach(container)

      await expect(opening).resolves.toMatchObject({ ok: true })
      expect(started[0]?.container).toBe(container)
    })
  })

  describe('closing', () => {
    it('stops the started intent and says nothing after', async () => {
      const { h, result } = await opened()

      if (result.ok) result.close()
      started[0]?.onResult({ event: 'left' })
      started[0]?.settle(null)
      await flush()

      expect(started[0]?.stop).toHaveBeenCalled()
      expect(h.onLeft).not.toHaveBeenCalled()
      expect(h.onError).not.toHaveBeenCalled()
    })

    it('tears down with onLeft once when the element goes (attach(null))', async () => {
      const { frame, h } = await opened()

      frame.attach(null)
      started[0]?.settle(null)
      await flush()

      expect(started[0]?.stop).toHaveBeenCalled()
      expect(h.onLeft).toHaveBeenCalledTimes(1)
    })

    it('only forgets the element after close', async () => {
      const { frame, h, result } = await opened()
      if (result.ok) result.close()

      frame.attach(null)

      expect(h.onLeft).not.toHaveBeenCalled()
    })

    it('ignores another element while a frame is open', async () => {
      const { frame, container } = await opened()

      frame.attach(document.createElement('div'))

      expect(started[0]?.container).toBe(container)
      expect(started[0]?.stop).not.toHaveBeenCalled()
    })

    it('leaves no frame when closed during the sign-in to the stack', async () => {
      const { frame, stack } = frameOf()
      let release: (sdk: never) => void = () => undefined
      jest.spyOn(stack, 'sdk').mockImplementation(
        () =>
          new Promise(resolve => {
            release = resolve
          })
      )
      frame.attach(document.createElement('div'))
      const h = handlers()

      const opening = frame.open(options, h)
      frame.attach(null)
      release(undefined as never)
      const result = await opening
      await flush()

      expect(created).toEqual([])
      expect(started).toEqual([])
      expect(result).toEqual({ ok: false, error: 'frame_unavailable' })
      expect(h.onJoined).not.toHaveBeenCalled()
    })
  })

  describe('leaving gracefully (the service listens for { leave: true })', () => {
    const order = (mock: jest.Mock | undefined): number =>
      mock?.mock.invocationCallOrder[0] ?? Number.NaN

    it('close() sends { leave: true } to the service, then removes the frame', async () => {
      const { result } = await opened()

      if (result.ok) result.close()

      expect(started[0]?.sendData).toHaveBeenCalledTimes(1)
      expect(started[0]?.sendData).toHaveBeenCalledWith({ leave: true })
      expect(started[0]?.stop).toHaveBeenCalled()
      expect(order(started[0]?.sendData)).toBeLessThan(order(started[0]?.stop))
    })

    it('attach(null) with a frame open sends { leave: true } too, then removes the frame, onLeft once', async () => {
      const { frame, h } = await opened()

      frame.attach(null)
      started[0]?.settle(null)
      await flush()

      expect(started[0]?.sendData).toHaveBeenCalledWith({ leave: true })
      expect(order(started[0]?.sendData)).toBeLessThan(order(started[0]?.stop))
      expect(h.onLeft).toHaveBeenCalledTimes(1)
    })

    it('says onLeft once only after a close, whatever the service answers', async () => {
      const { h, result } = await opened()

      if (result.ok) result.close()
      started[0]?.onResult({ event: 'left' })
      started[0]?.settle(null)
      await flush()

      expect(h.onLeft).not.toHaveBeenCalled()
      expect(h.onError).not.toHaveBeenCalled()
    })

    it('closing twice sends one leave', async () => {
      const { result } = await opened()

      if (result.ok) {
        result.close()
        result.close()
      }

      expect(started[0]?.sendData).toHaveBeenCalledTimes(1)
    })

    it('still removes the frame when sendData throws', async () => {
      const { result } = await opened()
      started[0]?.sendData.mockImplementation(() => {
        throw new Error('no service')
      })

      expect(() => {
        if (result.ok) result.close()
      }).not.toThrow()

      expect(started[0]?.stop).toHaveBeenCalled()
    })

    it('still removes the frame and says onLeft when sendData throws on attach(null)', async () => {
      const { frame, h } = await opened()
      started[0]?.sendData.mockImplementation(() => {
        throw new Error('no service')
      })

      expect(() => {
        frame.attach(null)
      }).not.toThrow()

      expect(started[0]?.stop).toHaveBeenCalled()
      expect(h.onLeft).toHaveBeenCalledTimes(1)
    })

    it('sends no leave once the service ended the intent', async () => {
      const { result } = await opened()
      started[0]?.settle(null)
      await flush()

      if (result.ok) result.close()

      expect(started[0]?.sendData).not.toHaveBeenCalled()
    })

    it('sends no leave once the service said it left', async () => {
      const { result } = await opened()
      started[0]?.onResult({ event: 'left' })

      if (result.ok) result.close()

      expect(started[0]?.sendData).not.toHaveBeenCalled()
    })

    it('sends no leave when the intent never started (lost during the sign-in)', async () => {
      const { frame, stack } = frameOf()
      let release: (sdk: never) => void = () => undefined
      jest.spyOn(stack, 'sdk').mockImplementation(
        () =>
          new Promise(resolve => {
            release = resolve
          })
      )
      frame.attach(document.createElement('div'))
      const opening = frame.open(options, handlers())
      frame.attach(null)
      release(undefined as never)
      await opening
      await flush()

      expect(started).toEqual([])
    })

    it('sends no leave on attach(null) with no frame open', async () => {
      const { frame, result } = await opened()
      if (result.ok) result.close()
      started[0]?.sendData.mockClear()

      frame.attach(null)

      expect(started[0]?.sendData).not.toHaveBeenCalled()
    })
  })
})
