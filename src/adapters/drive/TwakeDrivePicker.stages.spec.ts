/** @jest-environment jsdom */
// « Add from Twake Drive » that fails says at which stage (#1257, D760), so
// that a dev stack that refuses the exchange is told from a Drive that never
// shows: `sdk` (no client of the stack can be built), `token` (the exchange
// of the ID token is refused), `intent-create` (the stack gives no picker),
// `intent-timeout` (the picker never shows). A picker that never shows is
// given up after 30 s, as the composer of Mail and the form of Calendar
// (`READY_TIMEOUT_MS`), and leaves no frame behind.
//
// The stack and the frame are the real cozy-interapp and twake-sdk; only
// `fetch` answers for the stack. jsdom loads no frame: it stays silent.
import { type DrivePickOptions } from '@/application/ports/DrivePicker'

import { TwakeDrivePicker } from './TwakeDrivePicker'
import { WorkplaceStack } from './WorkplaceStack'
import { sso, stackAnswer, TOKEN_EXCHANGE } from './testing'

const ID_TOKEN = 'eyJhbGciOiJSUzI1NiJ9.c2VjcmV0LWlkLXRva2Vu.c2ln'
const SERVICE = 'https://alice-drive.twake.app'
const READY_TIMEOUT_MS = 30_000

const options = (): DrivePickOptions => ({
  attachLabel: 'Attach',
  linkLabel: 'Send a link',
  theme: 'light',
  maxFileSize: 1,
  onReady: jest.fn(),
  onCloseButton: jest.fn()
})

type Answer = () => Promise<Partial<Response>>
const refused = (status: number): Answer => {
  return () =>
    Promise.resolve({
      ok: false,
      status,
      headers: new Headers({ 'Content-Type': 'application/json' }),
      json: () => Promise.resolve({ error: 'refused' })
    })
}
const INTENT_WITH_DRIVE: Answer = () =>
  stackAnswer({
    data: {
      id: 'i',
      type: 'io.cozy.intents',
      attributes: { services: [{ slug: 'drive', href: `${SERVICE}/pick` }] }
    }
  })

/** The stack of alice.twake.app: what it answers to the exchange and to the intent. */
function aStack(answers: { exchange?: Answer; intents?: Answer }): void {
  global.fetch = jest.fn((input: string | URL) => {
    const url = input.toString()
    if (url.endsWith('/auth/token_exchange'))
      return (answers.exchange ?? (() => stackAnswer(TOKEN_EXCHANGE)))()
    if (url.endsWith('/intents'))
      return (answers.intents ?? INTENT_WITH_DRIVE)()
    return Promise.reject(new TypeError(`unexpected ${url}`))
  }) as never
}

const aPicker = (
  given: Partial<typeof sso> = {},
  template = 'https://{workplaceFqdn}'
): TwakeDrivePicker =>
  new TwakeDrivePicker(
    new WorkplaceStack(
      template,
      { ...sso, getIdToken: () => ID_TOKEN, ...given },
      'alice'
    )
  )

/** How a pick ended: what it rejected with, or `'pending'` / `'resolved'`. */
function watch(pick: Promise<unknown>): { outcome: () => unknown } {
  let outcome: unknown = 'pending'
  void pick.then(
    () => (outcome = 'resolved'),
    (error: unknown) => (outcome = error)
  )
  return { outcome: () => outcome }
}

const realFetch = global.fetch
afterEach(() => {
  jest.useRealTimers()
  global.fetch = realFetch
})

describe('a pick that fails says at which stage', () => {
  it('« sdk » when the workplace of the user is unknown', async () => {
    aStack({})
    const picker = aPicker({ getWorkplaceFqdn: () => null })

    await expect(
      picker.pick(document.createElement('div'), options())
    ).rejects.toMatchObject({ stage: 'sdk' })
  })

  it.each([
    ['refuses the origin', refused(403)],
    ['finds the ID token invalid', refused(400)],
    [
      'cannot be reached',
      () => Promise.reject(new TypeError('Failed to fetch'))
    ]
  ])('« token » when the stack %s at the exchange', async (_, exchange) => {
    aStack({ exchange })

    await expect(
      aPicker().pick(document.createElement('div'), options())
    ).rejects.toMatchObject({ stage: 'token' })
  })

  it('never carries the ID token in what it rejects with', async () => {
    aStack({ exchange: refused(403) })

    const error: unknown = await aPicker()
      .pick(document.createElement('div'), options())
      .catch((caught: unknown) => caught)

    expect(error).toMatchObject({ stage: 'token' })
    expect(`${String(error)} ${JSON.stringify(error)}`).not.toContain(ID_TOKEN)
  })

  // The client cannot read the text of the stack cleanly (SdkAuthError keeps
  // the status only), so the message promises the status, not the text.
  it.each([
    [400, 'invalid token'],
    [403, 'origin not allowed']
  ])(
    '« token » carries the status %i, never the ID token',
    async (status, text) => {
      aStack({
        exchange: () =>
          Promise.resolve({
            ok: false,
            status,
            headers: new Headers({ 'Content-Type': 'application/json' }),
            json: () => Promise.resolve({ error: text })
          })
      })

      const error: unknown = await aPicker()
        .pick(document.createElement('div'), options())
        .catch((caught: unknown) => caught)

      expect(error).toMatchObject({ stage: 'token' })
      const { message } = error as Error
      expect(message).toContain(String(status))
      expect(message).not.toContain(ID_TOKEN)
    }
  )

  it.each([
    ['refuses the intent', refused(403)],
    ['breaks on the intent', refused(500)],
    [
      'knows no app that serves the picker',
      () =>
        stackAnswer({
          data: {
            id: 'i',
            type: 'io.cozy.intents',
            attributes: { services: [] }
          }
        })
    ]
  ])('« intent-create » when the stack %s', async (_, intents) => {
    aStack({ intents })
    const container = document.createElement('div')

    await expect(aPicker().pick(container, options())).rejects.toMatchObject({
      stage: 'intent-create'
    })
    expect(container.querySelector('iframe')).toBeNull()
  })
})

describe('a picker of Drive that never shows', () => {
  it('is given up after 30 s as « intent-timeout », and its frame is removed', async () => {
    jest.useFakeTimers()
    aStack({})
    const container = document.createElement('div')
    document.body.append(container)

    const pick = watch(aPicker().pick(container, options()))
    await jest.advanceTimersByTimeAsync(READY_TIMEOUT_MS - 1)
    // The frame of Drive is there, silent: the wait is still on
    expect(container.querySelector('iframe')).not.toBeNull()
    expect(pick.outcome()).toBe('pending')

    await jest.advanceTimersByTimeAsync(1)

    expect(pick.outcome()).toMatchObject({ stage: 'intent-timeout' })
    expect(container.querySelector('iframe')).toBeNull()
    container.remove()
  })

  it('counts the 30 s from the click: a stack that never answers the exchange is given up too', async () => {
    jest.useFakeTimers()
    aStack({ exchange: () => new Promise(() => undefined) })

    const pick = watch(aPicker().pick(document.createElement('div'), options()))
    await jest.advanceTimersByTimeAsync(READY_TIMEOUT_MS)

    // Which of « token » and « intent-timeout » names it is left open
    expect(pick.outcome()).not.toBe('pending')
    expect(typeof (pick.outcome() as { stage?: unknown }).stage).toBe('string')
  })

  it('has no time limit once Drive is ready to use: the user browses as long as they need', async () => {
    jest.useFakeTimers()
    aStack({})
    const container = document.createElement('div')
    document.body.append(container)
    const given = options()

    const pick = watch(aPicker().pick(container, given))
    await jest.advanceTimersByTimeAsync(1_000)
    const frame = container.querySelector('iframe')
    for (const said of ['ready', 'readyToUse']) {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { type: `intent-i:${said}` },
          origin: SERVICE,
          source: frame?.contentWindow ?? null
        })
      )
    }
    expect(given.onReady).toHaveBeenCalledTimes(1)
    await jest.advanceTimersByTimeAsync(10 * 60_000)

    expect(pick.outcome()).toBe('pending')
    expect(container.querySelector('iframe')).not.toBeNull()
    container.remove()
  })
})
