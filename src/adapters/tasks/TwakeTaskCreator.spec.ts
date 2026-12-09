/** @jest-environment jsdom */
// « Create a task » (ToM-Private#13): the form of Twake Tasks, a cozy-stack
// intent `CREATE com.twake.tasks`, data `{ title?, description? }` (any other
// shape fails the intent), as the composer of Twake Mail (D65) and the form
// of Twake Calendar (D672). Tasks gives back `{ id, key, title, url }` once
// saved, or null when closed.
import { type IntentDocument } from 'cozy-interapp'

import { WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { sso, stackAnswer, TOKEN_EXCHANGE } from '@/adapters/drive/testing'

import { READY_TIMEOUT_MS, TwakeTaskCreator } from './TwakeTaskCreator'

const INTENT: IntentDocument = {
  id: 'intent-1',
  attributes: { action: 'CREATE', type: 'com.twake.tasks' }
}

const TASK = {
  id: 'task-1',
  key: 'CHAT-12',
  title: 'Fix the login',
  url: 'https://tasks.twake.test/tasks/CHAT-12'
}

const DRAFT = { title: 'Fix the login', description: '> Fix the login' }

const EVENTS = {
  onReady: () => undefined,
  onHideCross: () => undefined
}

const creatorOf = (session = sso): TwakeTaskCreator =>
  new TwakeTaskCreator(
    new WorkplaceStack('https://{workplaceFqdn}', session, 'alice')
  )

interface StartOptions {
  onReadyToUse?: () => void
  onHideCross?: () => void
}

/**
 * cozy-interapp as Tasks answers through it: `service` is what the started
 * intent settles with.
 */
async function tasksAnswers(
  service: (options: StartOptions) => Promise<unknown>
): Promise<{
  /** `Intents.create`, spied: each call as its list of arguments. */
  create: { mock: { calls: unknown[][] } }
  stop: jest.Mock
  calls: string[]
}> {
  const calls: string[] = []
  global.fetch = jest.fn((input: string | URL) => {
    calls.push(input.toString())
    return stackAnswer(TOKEN_EXCHANGE)
  }) as never
  const intents = await import('cozy-interapp')
  const stop = jest.fn()
  const create = jest
    .spyOn(intents.default.prototype, 'create')
    .mockImplementation(() =>
      Object.assign(Promise.resolve(INTENT), {
        start: (_element: HTMLElement, options?: unknown) =>
          Object.assign(service((options ?? {}) as StartOptions), {
            stop,
            sendData: () => undefined
          })
      })
    )
  return { create, stop, calls }
}

describe('TwakeTaskCreator', () => {
  const realFetch = global.fetch

  afterEach(() => {
    global.fetch = realFetch
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('is signed in only with an ID token of the SSO', () => {
    expect(creatorOf().isSignedIn()).toBe(true)
    expect(creatorOf({ ...sso, getIdToken: () => null }).isSignedIn()).toBe(
      false
    )
  })

  it('signs in as the Drive picker does: the hidden frame, never a popup', async () => {
    let idToken: string | null = null
    const silently = jest.fn(() => {
      idToken = 'id'
      return Promise.resolve()
    })
    global.fetch = jest.fn(() => stackAnswer(TOKEN_EXCHANGE)) as never

    await creatorOf({
      ...sso,
      getIdToken: () => idToken,
      startLoginSilently: silently
    }).signIn()

    expect(silently).toHaveBeenCalledTimes(1)
  })

  it('refuses to show the form before the sign-in', async () => {
    await expect(
      creatorOf({ ...sso, getIdToken: () => null }).create(
        document.createElement('div'),
        DRAFT,
        EVENTS
      )
    ).rejects.toThrow('not_signed_in')
  })

  it('creates CREATE com.twake.tasks with the title and the description, and gives back the task', async () => {
    const { create, calls } = await tasksAnswers(() => Promise.resolve(TASK))

    await expect(
      creatorOf().create(document.createElement('div'), DRAFT, EVENTS)
    ).resolves.toEqual(TASK)

    expect(calls[0]).toBe('https://alice.twake.app/auth/token_exchange')
    expect(create).toHaveBeenCalledTimes(1)
    expect(create.mock.calls[0]?.slice(0, 3)).toEqual([
      'CREATE',
      'com.twake.tasks',
      DRAFT
    ])
  })

  it('sends the title and the description alone: any other shape fails the intent', async () => {
    const { create } = await tasksAnswers(() => Promise.resolve(null))

    await creatorOf().create(
      document.createElement('div'),
      { ...DRAFT, roomId: '!r:t' } as typeof DRAFT,
      EVENTS
    )

    expect(create.mock.calls[0]?.[2]).toStrictEqual(DRAFT)
  })

  it('passes on that Tasks is ready and draws its own close button', async () => {
    await tasksAnswers(options => {
      options.onReadyToUse?.()
      options.onHideCross?.()
      return Promise.resolve(null)
    })
    const onReady = jest.fn()
    const onHideCross = jest.fn()

    await creatorOf().create(document.createElement('div'), DRAFT, {
      onReady,
      onHideCross
    })

    expect(onReady).toHaveBeenCalledTimes(1)
    expect(onHideCross).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['closed without saving', null],
    ['nothing', undefined],
    ['a text', 'task-1'],
    ['a number', 1],
    ['an empty object', {}],
    ['a list', [TASK]],
    ['an id that is no text', { ...TASK, id: 12 }],
    ['no id', { key: TASK.key, title: TASK.title, url: TASK.url }],
    ['a title that is no text', { ...TASK, title: { html: 'x' } }]
  ])(
    'gives null when Tasks answers %s: its result is untrusted',
    async (_case, answer) => {
      await tasksAnswers(() => Promise.resolve(answer))

      await expect(
        creatorOf().create(document.createElement('div'), DRAFT, EVENTS)
      ).resolves.toBeNull()
    }
  )

  it('rejects when Tasks fails', async () => {
    await tasksAnswers(() => Promise.reject(new Error('session ended')))

    await expect(
      creatorOf().create(document.createElement('div'), DRAFT, EVENTS)
    ).rejects.toThrow('session ended')
  })

  it('gives up, the frame removed, when Tasks does not show in 30 s', async () => {
    expect(READY_TIMEOUT_MS).toBe(30_000)
    jest.useFakeTimers()
    const { stop } = await tasksAnswers(
      () => new Promise<never>(() => undefined)
    )

    const creating = creatorOf().create(
      document.createElement('div'),
      DRAFT,
      EVENTS
    )
    const failure = creating.then(
      () => null,
      (error: unknown) => error
    )
    await jest.advanceTimersByTimeAsync(READY_TIMEOUT_MS)

    expect(await failure).toEqual(new Error('not_ready'))
    expect(stop).toHaveBeenCalled()
  })

  it('gives null once stopped, the form removed', async () => {
    let show: () => void = () => undefined
    const shown = new Promise<void>(resolve => {
      show = resolve
    })
    const { stop } = await tasksAnswers(options => {
      options.onReadyToUse?.()
      show()
      return new Promise<never>(() => undefined)
    })
    const creator = creatorOf()

    const creating = creator.create(
      document.createElement('div'),
      DRAFT,
      EVENTS
    )
    await shown
    creator.stop()

    await expect(creating).resolves.toBeNull()
    expect(stop).toHaveBeenCalled()
  })
})
