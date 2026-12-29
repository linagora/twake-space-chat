/** @jest-environment jsdom */
// Twake Docs from Chat: two cozy-stack intents on `application/vnd.twake.docs`.
// CREATE, data `{ title, content }` (markdown), gives back `{ id, url }` or
// null when cancelled; OPEN, data `{ url }`, never gives back a document.
import { type IntentDocument } from 'cozy-interapp'

import { WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { sso, stackAnswer, TOKEN_EXCHANGE } from '@/adapters/drive/testing'

import { READY_TIMEOUT_MS, TwakeDocs } from './TwakeDocs'

const DOCS = 'https://docs.twake.test'
const ID = '0b9f2c1e-7a3d-4c55-9e01-5d2f6a8b1c34'
const CREATED = { id: ID, url: `${DOCS}/docs/${ID}/` }
const DRAFT = { title: 'Plan', content: 'Plan\n\n[From](https://chat.test/r)' }

const EVENTS = {
  onReady: () => undefined,
  onHideCross: () => undefined
}

const docsOf = (session = sso): TwakeDocs =>
  new TwakeDocs(
    new WorkplaceStack('https://{workplaceFqdn}', session, 'alice'),
    DOCS
  )

interface StartOptions {
  onReadyToUse?: () => void
  onHideCross?: () => void
}

/**
 * cozy-interapp as Docs answers through it: `service` is what the started
 * intent settles with.
 */
async function docsAnswers(
  service: (options: StartOptions) => Promise<unknown>
): Promise<{
  /** `Intents.create`, spied: each call as its list of arguments. */
  create: { mock: { calls: unknown[][] } }
  stop: jest.Mock
}> {
  global.fetch = jest.fn(() => stackAnswer(TOKEN_EXCHANGE)) as never
  const intents = await import('cozy-interapp')
  const stop = jest.fn()
  const create = jest
    .spyOn(intents.default.prototype, 'create')
    .mockImplementation(
      (verb: string, type: string) =>
        Object.assign(
          Promise.resolve({
            id: 'intent-1',
            attributes: { action: verb, type }
          } as IntentDocument),
          {
            start: (_element: HTMLElement, options?: unknown) =>
              Object.assign(service((options ?? {}) as StartOptions), {
                stop,
                sendData: () => undefined
              })
          }
        ) as never
    )
  return { create, stop }
}

describe('TwakeDocs', () => {
  const realFetch = global.fetch

  afterEach(() => {
    global.fetch = realFetch
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('is signed in only with an ID token of the SSO', () => {
    expect(docsOf().isSignedIn()).toBe(true)
    expect(docsOf({ ...sso, getIdToken: () => null }).isSignedIn()).toBe(false)
  })

  it('refuses to show Docs before the sign-in', async () => {
    const signedOut = docsOf({ ...sso, getIdToken: () => null })

    await expect(
      signedOut.create(document.createElement('div'), DRAFT, EVENTS)
    ).rejects.toThrow('not_signed_in')
    await expect(
      signedOut.open(document.createElement('div'), CREATED.url, EVENTS)
    ).rejects.toThrow('not_signed_in')
  })

  describe('create', () => {
    it('asks CREATE application/vnd.twake.docs with the title and the content, and gives back the document', async () => {
      const { create } = await docsAnswers(() => Promise.resolve(CREATED))

      await expect(
        docsOf().create(document.createElement('div'), DRAFT, EVENTS)
      ).resolves.toEqual(CREATED)

      expect(create.mock.calls[0]?.slice(0, 3)).toEqual([
        'CREATE',
        'application/vnd.twake.docs',
        DRAFT
      ])
    })

    it('sends the title and the content alone', async () => {
      const { create } = await docsAnswers(() => Promise.resolve(null))

      await docsOf().create(
        document.createElement('div'),
        { ...DRAFT, roomId: '!r:t' } as typeof DRAFT,
        EVENTS
      )

      expect(create.mock.calls[0]?.[2]).toStrictEqual(DRAFT)
    })

    it('passes on that Docs is ready and draws its own close button', async () => {
      await docsAnswers(options => {
        options.onReadyToUse?.()
        options.onHideCross?.()
        return Promise.resolve(null)
      })
      const onReady = jest.fn()
      const onHideCross = jest.fn()

      await docsOf().create(document.createElement('div'), DRAFT, {
        onReady,
        onHideCross
      })

      expect(onReady).toHaveBeenCalledTimes(1)
      expect(onHideCross).toHaveBeenCalledTimes(1)
    })

    it.each([
      ['cancelled', null],
      ['nothing', undefined]
    ])('gives null when Docs answers %s', async (_case, answer) => {
      await docsAnswers(() => Promise.resolve(answer))

      await expect(
        docsOf().create(document.createElement('div'), DRAFT, EVENTS)
      ).resolves.toBeNull()
    })

    it.each([
      ['a text', ID],
      ['an empty object', {}],
      ['an id that is no text', { ...CREATED, id: 12 }],
      ['no address', { id: ID }],
      [
        'an address of another site',
        { id: ID, url: `https://evil.test/docs/${ID}/` }
      ],
      ['a script address', { id: ID, url: 'javascript:alert(1)' }]
    ])(
      'rejects when Docs answers %s: its result is untrusted, and the user is told',
      async (_case, answer) => {
        await docsAnswers(() => Promise.resolve(answer))

        await expect(
          docsOf().create(document.createElement('div'), DRAFT, EVENTS)
        ).rejects.toThrow('invalid_result')
      }
    )

    it('rejects when Docs fails', async () => {
      await docsAnswers(() => Promise.reject(new Error('no_session')))

      await expect(
        docsOf().create(document.createElement('div'), DRAFT, EVENTS)
      ).rejects.toThrow('no_session')
    })

    it('gives up, the frame removed, when Docs does not show in 30 s', async () => {
      expect(READY_TIMEOUT_MS).toBe(30_000)
      jest.useFakeTimers()
      const { stop } = await docsAnswers(
        () => new Promise<never>(() => undefined)
      )

      const creating = docsOf().create(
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
  })

  describe('open', () => {
    it('asks OPEN application/vnd.twake.docs with the link as written', async () => {
      const { create } = await docsAnswers(() => Promise.resolve(null))

      await docsOf().open(document.createElement('div'), CREATED.url, EVENTS)

      expect(create.mock.calls[0]?.slice(0, 3)).toEqual([
        'OPEN',
        'application/vnd.twake.docs',
        { url: CREATED.url }
      ])
    })

    it('ends when Docs closes, whatever it answers', async () => {
      await docsAnswers(() => Promise.resolve({ id: ID }))

      await expect(
        docsOf().open(document.createElement('div'), CREATED.url, EVENTS)
      ).resolves.toBeUndefined()
    })

    it('rejects when Docs fails', async () => {
      await docsAnswers(() => Promise.reject(new Error('not_found')))

      await expect(
        docsOf().open(document.createElement('div'), CREATED.url, EVENTS)
      ).rejects.toThrow('not_found')
    })
  })

  it('removes the page shown, and ends its promise, once stopped', async () => {
    let show: () => void = () => undefined
    const shown = new Promise<void>(resolve => {
      show = resolve
    })
    const { stop } = await docsAnswers(options => {
      options.onReadyToUse?.()
      show()
      return new Promise<never>(() => undefined)
    })
    const docs = docsOf()

    const opening = docs.open(
      document.createElement('div'),
      CREATED.url,
      EVENTS
    )
    await shown
    docs.stop()

    await expect(opening).resolves.toBeUndefined()
    expect(stop).toHaveBeenCalled()
  })
})
