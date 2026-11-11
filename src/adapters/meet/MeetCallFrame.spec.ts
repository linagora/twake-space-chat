/** @jest-environment jsdom */
import {
  CALL_FRAME_CONTAINER_WAIT_MS,
  type CallFrame,
  type CallFrameOptions
} from '@/application/ports/CallFrame'
import {
  describeCallFrameContract,
  MEET_ROOM,
  MEET_TOKEN,
  MEET_URL
} from '@/application/ports/contracts/CallFrame.contract'
import { FakeMeetPage } from '@/test/fakes/FakeMeetPage'

import { MeetCallFrame } from './MeetCallFrame'

const OPTIONS: CallFrameOptions = {
  roomId: '!room:test',
  server: { url: 'wss://sfu.test', token: MEET_TOKEN },
  meetUrl: MEET_URL,
  withCamera: true,
  withMicrophone: false
}

const flush = (): Promise<void> =>
  new Promise(resolve => {
    setTimeout(resolve, 0)
  })

/** An element as the screen owns one, in the document (jsdom needs that). */
const aContainer = (label = 'Call'): HTMLElement => {
  const container = document.createElement('div')
  container.setAttribute('aria-label', label)
  document.body.append(container)
  return container
}

afterEach(() => {
  jest.useRealTimers()
  document.body.innerHTML = ''
})

describe('MeetCallFrame keeps the contract of CallFrame', () => {
  describeCallFrameContract(() => {
    const adapter = new MeetCallFrame()
    const page = new FakeMeetPage(document.body)
    let unreachable = false
    let closes = 0
    let readyFor: HTMLIFrameElement | null = null
    const port: CallFrame = {
      attach: container => {
        adapter.attach(container)
      },
      open: async (options, handlers) => {
        // A token that tells no room: the page of Meet cannot be addressed
        const asked = unreachable
          ? { ...options, server: { ...options.server, token: 'garbage' } }
          : options
        const result = await adapter.open(asked, handlers)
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
    // Meet says `ready` once per frame, before anything else
    const ensureReady = (): void => {
      const frame = page.frame()
      if (frame !== readyFor) {
        readyFor = frame
        page.ready()
      }
    }
    return Promise.resolve({
      port,
      joined: () => {
        ensureReady()
        page.joined()
        return Promise.resolve()
      },
      left: () => {
        ensureReady()
        page.left()
        return Promise.resolve()
      },
      fail: code => {
        ensureReady()
        page.error(code)
        return Promise.resolve()
      },
      makeUnreachable: () => {
        unreachable = true
      },
      closed: () => closes,
      makeContainer: () => aContainer(),
      drawnIn: () => page.frame()?.parentElement ?? null
    })
  })
})

/** Opens a frame in a fresh container and returns what the specs need. */
const setup = async (
  options: { readyTimeoutMs?: number; opening?: Partial<CallFrameOptions> } = {}
): Promise<{
  adapter: MeetCallFrame
  container: HTMLElement
  page: FakeMeetPage
  events: string[]
  close: () => void
}> => {
  const adapter =
    options.readyTimeoutMs === undefined
      ? new MeetCallFrame()
      : new MeetCallFrame({ readyTimeoutMs: options.readyTimeoutMs })
  const container = aContainer('Call of the team')
  adapter.attach(container)
  const events: string[] = []
  const result = await adapter.open(
    { ...OPTIONS, ...options.opening },
    {
      onJoined: () => events.push('joined'),
      onLeft: () => events.push('left'),
      onError: code => events.push(`error:${code}`)
    }
  )
  if (!result.ok) throw new Error('did not open')
  const page = new FakeMeetPage(document.body)
  page.frame()
  return { adapter, container, page, events, close: result.close }
}

describe('the frame MeetCallFrame draws', () => {
  it('is one iframe in the element, on the embed page of the Meet room of the token', async () => {
    const { container } = await setup()

    const frames = container.querySelectorAll('iframe')
    expect(frames).toHaveLength(1)
    expect(frames[0]?.getAttribute('src')).toBe(
      `${MEET_URL}/embed/${MEET_ROOM}`
    )
  })

  it('never puts the token in the page, whatever the attribute', async () => {
    const { container } = await setup()

    const frame = container.querySelector('iframe')
    if (!frame) throw new Error('no frame')
    const secrets = [MEET_TOKEN, MEET_TOKEN.split('.')[1] ?? '']
    for (const { value } of Array.from(frame.attributes)) {
      for (const secret of secrets) expect(value).not.toContain(secret)
    }
    expect(document.body.innerHTML).not.toContain(MEET_TOKEN)
  })

  it('is named as the element is: the title is its aria-label', async () => {
    const { container } = await setup()

    expect(container.querySelector('iframe')?.getAttribute('title')).toBe(
      'Call of the team'
    )
  })

  it('may use the camera, the microphone, the screen and full screen, and no picture in picture', async () => {
    const { container } = await setup()

    const allow = (
      container.querySelector('iframe')?.getAttribute('allow') ?? ''
    )
      .split(';')
      .map(item => item.trim())
    expect(allow).toEqual(
      expect.arrayContaining([
        'camera',
        'microphone',
        'display-capture',
        'fullscreen',
        'autoplay'
      ])
    )
    expect(allow.join(' ')).not.toContain('picture-in-picture')
  })

  it('is not sandboxed in a way that breaks Meet: scripts and its own storage stay', async () => {
    const { container } = await setup()

    // Meet needs scripts and its origin (storage, LiveKit); a sandbox that
    // takes them away is no frame of Meet. None at all is fine.
    const sandbox = container.querySelector('iframe')?.getAttribute('sandbox')
    expect((sandbox ?? 'allow-scripts allow-same-origin').split(/\s+/)).toEqual(
      expect.arrayContaining(['allow-scripts', 'allow-same-origin'])
    )
  })

  it('tells Meet the origin of Chat and no more', async () => {
    const { container } = await setup()

    expect(
      container.querySelector('iframe')?.getAttribute('referrerpolicy')
    ).toMatch(/^(origin|strict-origin)$/)
  })

  it('fills its element: full width and height, no border, a block', async () => {
    const { container } = await setup()

    const { style } = container.querySelector('iframe') ?? {}
    expect(style?.width).toBe('100%')
    expect(style?.height).toBe('100%')
    expect(style?.border).toMatch(/^(0|0px|none)\b/)
    expect(style?.display).toBe('block')
  })

  it('is not drawn, and the call is unavailable, when the token tells no Meet room', async () => {
    const adapter = new MeetCallFrame()
    const container = aContainer()
    adapter.attach(container)

    const notAToken = await adapter.open(
      { ...OPTIONS, server: { url: 'wss://sfu.test', token: 'garbage' } },
      { onJoined: jest.fn(), onLeft: jest.fn(), onError: jest.fn() }
    )
    const noRoom = await adapter.open(
      {
        ...OPTIONS,
        server: {
          url: 'wss://sfu.test',
          token: `e30.${btoa(JSON.stringify({ video: {} }))}.sig`
        }
      },
      { onJoined: jest.fn(), onLeft: jest.fn(), onError: jest.fn() }
    )

    expect(notAToken).toEqual({ ok: false, error: 'frame_unavailable' })
    expect(noRoom).toEqual({ ok: false, error: 'frame_unavailable' })
    expect(container.querySelector('iframe')).toBeNull()
  })

  it('is drawn once the element comes, when opened before it', async () => {
    jest.useFakeTimers()
    const adapter = new MeetCallFrame()
    const opening = adapter.open(OPTIONS, {
      onJoined: jest.fn(),
      onLeft: jest.fn(),
      onError: jest.fn()
    })
    await jest.advanceTimersByTimeAsync(CALL_FRAME_CONTAINER_WAIT_MS - 1)
    const container = aContainer()
    adapter.attach(container)

    await expect(opening).resolves.toMatchObject({ ok: true })
    expect(container.querySelectorAll('iframe')).toHaveLength(1)
  })
})

describe('the talk with the page of Meet', () => {
  it('sends nothing before Meet says it is ready', async () => {
    const { page } = await setup()

    await flush()

    expect(page.posted).toEqual([])
  })

  it('answers ready with the token and the choice of the user, to the origin of Meet alone', async () => {
    const { page } = await setup()

    page.ready()

    expect(page.posted).toEqual([
      {
        data: {
          source: 'twake-meet-embed',
          v: 1,
          type: 'join',
          token: MEET_TOKEN,
          audio: false,
          video: true
        },
        targetOrigin: MEET_URL
      }
    ])
  })

  it('tells the opener when the user is in, and when they left', async () => {
    const { page, events } = await setup()
    page.ready()

    page.joined()
    page.left('user')

    expect(events).toEqual(['joined', 'left'])
  })

  it('tells the code Meet gave when it could not join', async () => {
    const { page, events } = await setup()
    page.ready()

    page.error('token_rejected')

    expect(events).toEqual(['error:token_rejected'])
  })

  describe('ignores, without a failure, what does not come from the page of Meet', () => {
    const NOT_FROM_MEET: [string, (page: FakeMeetPage) => void][] = [
      [
        'another origin',
        page => {
          page.say('joined', {}, { origin: 'https://evil.test' })
        }
      ],
      [
        'an origin that only starts like it',
        page => {
          page.say('joined', {}, { origin: `${MEET_URL}.evil.test` })
        }
      ],
      [
        'the same host on another scheme',
        page => {
          page.say('joined', {}, { origin: 'http://meet.test' })
        }
      ],
      [
        'the same host on another port',
        page => {
          page.say('joined', {}, { origin: `${MEET_URL}:8443` })
        }
      ],
      [
        'no source',
        page => {
          page.say('joined', {}, { source: null })
        }
      ],
      [
        'another window as source',
        page => {
          page.say('joined', {}, { source: window })
        }
      ],
      [
        'another source field',
        page => {
          page.say('joined', {}, { envelope: { source: 'other' } })
        }
      ],
      [
        'another version',
        page => {
          page.say('joined', {}, { envelope: { v: 2 } })
        }
      ],
      [
        'no version',
        page => {
          page.say('joined', {}, { envelope: { v: undefined } })
        }
      ],
      [
        'an unknown type',
        page => {
          page.say('hello')
        }
      ],
      [
        'an error without a code',
        page => {
          page.say('error')
        }
      ],
      [
        'an error whose code is no text',
        page => {
          page.say('error', { code: 7 })
        }
      ],
      [
        'a left whose reason is no text',
        page => {
          page.say('left', { reason: 7 })
        }
      ],
      [
        'text',
        page => {
          page.send('joined', { source: page.windowOf(0) })
        }
      ],
      [
        'null',
        page => {
          page.send(null, { source: page.windowOf(0) })
        }
      ],
      [
        'a list',
        page => {
          page.send([], { source: page.windowOf(0) })
        }
      ]
    ]

    it.each(NOT_FROM_MEET)('%s', async (_name, send) => {
      const { page, events } = await setup()
      page.ready()

      expect(() => {
        send(page)
      }).not.toThrow()

      expect(events).toEqual([])
    })

    it('a ready of another origin or window does not get the token', async () => {
      const { page } = await setup()

      page.say('ready', {}, { origin: 'https://evil.test' })
      page.say('ready', {}, { source: window })

      expect(page.posted).toEqual([])
    })
  })

  it('never uses "*" as the target of a message', async () => {
    const { page, close } = await setup()
    page.ready()

    close()

    expect(page.posted.length).toBeGreaterThanOrEqual(2)
    for (const { targetOrigin } of page.posted) {
      expect(targetOrigin).toBe(MEET_URL)
    }
  })
})

describe('when Meet does not answer', () => {
  it('says "unreachable" if no ready comes within 15 s by default', async () => {
    jest.useFakeTimers()
    const { events } = await setup()

    await jest.advanceTimersByTimeAsync(14_999)
    expect(events).toEqual([])
    await jest.advanceTimersByTimeAsync(1)

    expect(events).toEqual(['error:unreachable'])
  })

  it('a wait of 0 ms is a wait of 0 ms, not the default', async () => {
    jest.useFakeTimers()
    const { events } = await setup({ readyTimeoutMs: 0 })

    await jest.advanceTimersByTimeAsync(0)

    expect(events).toEqual(['error:unreachable'])
  })

  it('waits as long as it was told to', async () => {
    jest.useFakeTimers()
    const { events } = await setup({ readyTimeoutMs: 2000 })

    await jest.advanceTimersByTimeAsync(2000)

    expect(events).toEqual(['error:unreachable'])
  })

  it('says nothing once ready came, however long the call lasts', async () => {
    jest.useFakeTimers()
    const { page, events } = await setup({ readyTimeoutMs: 2000 })
    page.ready()

    await jest.advanceTimersByTimeAsync(60_000)

    expect(events).toEqual([])
  })

  it('says nothing once closed', async () => {
    jest.useFakeTimers()
    const { events, close } = await setup({ readyTimeoutMs: 2000 })

    close()
    await jest.advanceTimersByTimeAsync(60_000)

    expect(events).toEqual([])
  })
})

/** jsdom has no SecurityPolicyViolationEvent: a plain Event with its fields. */
const violation = (
  fields: {
    blockedURI: string
    effectiveDirective: string
    violatedDirective?: string
  } = {
    blockedURI: `${MEET_URL}/embed/${MEET_ROOM}`,
    effectiveDirective: 'frame-src'
  }
): void => {
  document.dispatchEvent(
    Object.assign(new Event('securitypolicyviolation', { bubbles: true }), {
      violatedDirective: fields.effectiveDirective,
      ...fields
    })
  )
}

describe('when the policy of Chat forbids Meet', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it.each(['frame-src', 'child-src'])(
    'a %s violation on the origin of Meet says "unreachable" at once, once, and takes the frame out',
    async directive => {
      jest.useFakeTimers()
      const { container, events } = await setup()

      violation({
        blockedURI: `${MEET_URL}/embed/${MEET_ROOM}`,
        effectiveDirective: directive
      })

      expect(events).toEqual(['error:unreachable'])
      expect(container.querySelector('iframe')).toBeNull()
      // the ready timer is cancelled: 15 s later there is still one error
      await jest.advanceTimersByTimeAsync(20_000)
      expect(events).toEqual(['error:unreachable'])
    }
  )

  it('knows the origin of Meet in a blocked URI that is the origin alone', async () => {
    const { events } = await setup()

    violation({ blockedURI: MEET_URL, effectiveDirective: 'frame-src' })

    expect(events).toEqual(['error:unreachable'])
  })

  it('reads the violated directive too when the effective one is not a frame one', async () => {
    const { events } = await setup()

    violation({
      blockedURI: MEET_URL,
      effectiveDirective: 'default-src',
      violatedDirective: 'frame-src'
    })

    expect(events).toEqual(['error:unreachable'])
  })

  it('ignores a violation of another origin, and the wait goes on', async () => {
    jest.useFakeTimers()
    const { container, events } = await setup()

    violation({
      blockedURI: 'https://other.test/embed/x',
      effectiveDirective: 'frame-src'
    })

    expect(events).toEqual([])
    expect(container.querySelector('iframe')).not.toBeNull()
    await jest.advanceTimersByTimeAsync(15_000)
    expect(events).toEqual(['error:unreachable'])
  })

  it('ignores a violation of another directive on Meet', async () => {
    const { container, events } = await setup()

    violation({ blockedURI: MEET_URL, effectiveDirective: 'script-src' })
    violation({ blockedURI: MEET_URL, effectiveDirective: 'img-src' })

    expect(events).toEqual([])
    expect(container.querySelector('iframe')).not.toBeNull()
  })

  it('says nothing once ready came: Meet is shown', async () => {
    const { page, events } = await setup()
    page.ready()

    violation()

    expect(events).toEqual([])
  })

  it('listens on the document from the opening to the closing, once', async () => {
    const add = jest.spyOn(document, 'addEventListener')
    const remove = jest.spyOn(document, 'removeEventListener')
    const calls = (spy: jest.SpyInstance): unknown[] =>
      spy.mock.calls
        .filter(([type]: [string]) => type === 'securitypolicyviolation')
        .map(([, listener]: [string, unknown]) => listener)

    const { close } = await setup()
    expect(calls(add)).toHaveLength(1)
    expect(calls(remove)).toHaveLength(0)
    close()

    expect(calls(remove)).toEqual(calls(add))
  })

  it('is deaf to a violation after the close', async () => {
    const { events, close } = await setup()
    close()

    violation()

    expect(events).toEqual([])
  })
})

describe('closing the frame', () => {
  it('tells Meet to leave, then removes the frame', async () => {
    const { page, container, close } = await setup()
    page.ready()

    close()

    expect(page.postedOf('leave')).toEqual([
      {
        data: { source: 'twake-meet-embed', v: 1, type: 'leave' },
        targetOrigin: MEET_URL
      }
    ])
    expect(container.querySelector('iframe')).toBeNull()
  })

  it('hears nothing more, whatever Meet says after', async () => {
    const { page, events, close } = await setup()
    page.ready()
    close()

    page.joined()
    page.left('user')
    page.error('unknown')

    expect(events).toEqual([])
  })

  it('does it once: closing again sends nothing and breaks nothing', async () => {
    const { page, close } = await setup()
    page.ready()

    close()
    expect(() => {
      close()
    }).not.toThrow()

    expect(page.postedOf('leave')).toHaveLength(1)
  })

  it('a frame lost with its element tells the opener it left, once, then is silent', async () => {
    const { adapter, page, container, events } = await setup()
    page.ready()
    page.joined()

    adapter.attach(null)
    page.left('disconnected')

    expect(events).toEqual(['joined', 'left'])
    expect(container.querySelector('iframe')).toBeNull()
  })

  it('a frame lost with its element does not talk to Meet any more: no leave is sent', async () => {
    const { adapter, page } = await setup()
    page.ready()

    adapter.attach(null)

    expect(page.postedOf('leave')).toEqual([])
  })
})

describe('opening again while a frame lives', () => {
  const again = async (
    s: Awaited<ReturnType<typeof setup>>
  ): Promise<{ events: string[]; close: () => void }> => {
    const events: string[] = []
    const result = await s.adapter.open(OPTIONS, {
      onJoined: () => events.push('joined'),
      onLeft: () => events.push('left'),
      onError: code => events.push(`error:${code}`)
    })
    if (!result.ok) throw new Error('did not open')
    s.page.frame()
    return { events, close: result.close }
  }

  it('closes the first frame before: one iframe is left, and Meet was told to leave the first', async () => {
    const s = await setup()
    s.page.ready()

    await again(s)

    expect(s.container.querySelectorAll('iframe')).toHaveLength(1)
    expect(s.page.postedOf('leave')).toHaveLength(1)
  })

  it('the first opener hears nothing of the second frame, nor of its own old one', async () => {
    const s = await setup()
    s.page.ready()
    const old = s.page.windowOf(0)
    const second = await again(s)

    s.page.say('joined', {}, { source: old })
    s.page.ready()
    s.page.joined()

    expect(s.events).toEqual([])
    expect(second.events).toEqual(['joined'])
  })

  it('the close of the first call leaves the second frame alone', async () => {
    const s = await setup()
    s.page.ready()
    await again(s)

    s.close()

    expect(s.container.querySelectorAll('iframe')).toHaveLength(1)
  })
})

describe('the one listener of messages', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  /** Listeners of `message` the window has, from the calls it saw. */
  const alive = (
    add: jest.SpyInstance,
    remove: jest.SpyInstance
  ): unknown[] => {
    const listeners = (spy: jest.SpyInstance): unknown[] =>
      spy.mock.calls
        .filter(([type]: [string]) => type === 'message')
        .map(([, listener]: [string, unknown]) => listener)
    const removed = listeners(remove)
    return listeners(add).filter(listener => !removed.includes(listener))
  }

  it('is registered when the frame opens, once, and removed when it closes', async () => {
    const add = jest.spyOn(window, 'addEventListener')
    const remove = jest.spyOn(window, 'removeEventListener')

    const { close } = await setup()
    expect(alive(add, remove)).toHaveLength(1)
    close()

    expect(alive(add, remove)).toHaveLength(0)
  })

  it('stays one when opened again with a frame alive', async () => {
    const add = jest.spyOn(window, 'addEventListener')
    const remove = jest.spyOn(window, 'removeEventListener')
    const s = await setup()

    await s.adapter.open(OPTIONS, {
      onJoined: jest.fn(),
      onLeft: jest.fn(),
      onError: jest.fn()
    })

    expect(alive(add, remove)).toHaveLength(1)
  })

  it('is removed when the element goes with the frame', async () => {
    const add = jest.spyOn(window, 'addEventListener')
    const remove = jest.spyOn(window, 'removeEventListener')
    const { adapter } = await setup()

    adapter.attach(null)

    expect(alive(add, remove)).toHaveLength(0)
  })
})

describe('what a log may tell', () => {
  it('never holds the token, along a whole call and its failure', async () => {
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map(
      method => jest.spyOn(console, method).mockImplementation(() => undefined)
    )
    const { page, close } = await setup()
    page.ready()
    page.joined()
    page.error('token_rejected')
    page.send('garbage', { source: page.windowOf(0) })
    close()

    const printed = logs
      .flatMap(spy => spy.mock.calls)
      .map(args => JSON.stringify(args))
      .join('\n')
    expect(printed).not.toContain(MEET_TOKEN)
    expect(printed).not.toContain(MEET_TOKEN.split('.')[1] ?? '')
  })
})

/**
 * The address of Meet is the `baseUrl` of `app.twake.chat.meet` of the
 * well-known (D30): the deployment decides where the frame goes. It may carry
 * a path; only its origin is a place to draw and to talk to.
 */
describe('the address of Meet the well-known gives', () => {
  const noop = {
    onJoined: jest.fn(),
    onLeft: jest.fn(),
    onError: jest.fn()
  }

  it('is reduced to its origin: a path or a slash after it changes neither the frame nor who is spoken to', async () => {
    const { container, page } = await setup({
      opening: { meetUrl: `${MEET_URL}/api/` }
    })

    page.ready()

    expect(container.querySelector('iframe')?.getAttribute('src')).toBe(
      `${MEET_URL}/embed/${MEET_ROOM}`
    )
    expect(page.postedOf('join')).toHaveLength(1)
    expect(page.postedOf('join')[0]?.targetOrigin).toBe(MEET_URL)
  })

  it('listens to the origin alone, not to the path it was given', async () => {
    const { page, events } = await setup({
      opening: { meetUrl: `${MEET_URL}/api` }
    })
    page.ready()

    page.say('joined', {}, { origin: `${MEET_URL}/api` })
    expect(events).toEqual([])
    page.joined()

    expect(events).toEqual(['joined'])
  })

  it.each([['http://localhost:8080'], ['http://127.0.0.1:8071']])(
    'may be a local stack: %s is drawn and spoken to',
    async local => {
      const adapter = new MeetCallFrame()
      const container = aContainer()
      adapter.attach(container)
      const page = new FakeMeetPage(document.body, local)

      const result = await adapter.open({ ...OPTIONS, meetUrl: local }, noop)
      page.frame()
      page.ready()

      expect(result).toMatchObject({ ok: true })
      expect(container.querySelector('iframe')?.getAttribute('src')).toBe(
        `${local}/embed/${MEET_ROOM}`
      )
      expect(page.postedOf('join')[0]?.targetOrigin).toBe(local)
    }
  )

  it.each([
    ['javascript:alert(1)'],
    ['data:text/html,<p>x</p>'],
    ['file:///etc/passwd'],
    ['ftp://meet.test'],
    // The LiveKit token goes to that page: in the clear, off the loopback, no (D210)
    ['http://meet.example.org'],
    ['wss://meet.test'],
    ['meet.test'],
    ['//meet.test'],
    // Credentials in the address, one of the two or both (D210)
    ['https://user@meet.test'],
    ['https://:secret@meet.test'],
    ['https://user:secret@meet.test'],
    [''],
    ['not a url']
  ])(
    'is refused when it is %p: no frame, the call is unavailable',
    async meetUrl => {
      const adapter = new MeetCallFrame()
      const container = aContainer()
      adapter.attach(container)

      const result = await adapter.open({ ...OPTIONS, meetUrl }, noop)

      expect(result).toEqual({ ok: false, error: 'frame_unavailable' })
      expect(container.querySelector('iframe')).toBeNull()
    }
  )
})

/**
 * `ready` comes once per page. A second one means Meet loaded again in the
 * same frame: the first answer may have been lost, or the call is gone.
 */
describe('a second ready from Meet', () => {
  it('before the user is in: the answer is sent once more, and no more than once', async () => {
    const { page, events } = await setup()
    page.ready()

    page.ready()
    page.ready()

    expect(page.postedOf('join')).toHaveLength(2)
    expect(events).toEqual([])
  })

  it('after the user is in: Meet reloaded and the call is gone, so the user left, once, and the token is not sent again', async () => {
    const { page, events } = await setup()
    page.ready()
    page.joined()

    page.ready()
    page.ready()

    expect(events).toEqual(['joined', 'left'])
    expect(page.postedOf('join')).toHaveLength(1)
  })
})

const HANDLERS = {
  onJoined: () => undefined,
  onLeft: () => undefined,
  onError: () => undefined
}

describe('a container the document does not hold', () => {
  it('has no window to speak to: the iframe is taken out again and the frame is unavailable', async () => {
    const adapter = new MeetCallFrame()
    const detached = document.createElement('div')
    adapter.attach(detached)

    const result = await adapter.open(OPTIONS, HANDLERS)

    expect(result).toEqual({ ok: false, error: 'frame_unavailable' })
    expect(detached.querySelector('iframe')).toBeNull()
  })

  it('is not taken for the frame by a message without a source', async () => {
    const events: string[] = []
    const adapter = new MeetCallFrame()
    adapter.attach(document.createElement('div'))
    await adapter.open(OPTIONS, {
      ...HANDLERS,
      onJoined: () => events.push('joined')
    })

    new FakeMeetPage(document.body).say('joined', {}, { source: null })

    expect(events).toEqual([])
  })
})

describe('the title of the frame', () => {
  it('is none when the element has no aria-label', async () => {
    const adapter = new MeetCallFrame()
    const container = document.createElement('div')
    document.body.append(container)
    adapter.attach(container)

    await adapter.open(OPTIONS, HANDLERS)

    expect(container.querySelector('iframe')?.hasAttribute('title')).toBe(false)
  })
})
