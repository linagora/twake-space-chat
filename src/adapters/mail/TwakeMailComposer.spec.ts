/** @jest-environment jsdom */
import { type IntentDocument } from 'cozy-interapp'

import { WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { sso, stackAnswer, TOKEN_EXCHANGE } from '@/adapters/drive/testing'

import {
  READY_TIMEOUT_MS,
  TwakeMailComposer,
  outcomeOf
} from './TwakeMailComposer'

/** What the stack answers to create(): the composer reads none of it */
const INTENT: IntentDocument = {
  id: 'intent-1',
  attributes: { action: 'CREATE', type: 'io.cozy.mails' }
}

describe('outcomeOf', () => {
  it('reads how the composer of Twake Mail closed', () => {
    expect(outcomeOf({ status: 'sent' })).toBe('sent')
    expect(outcomeOf({ status: 'draft', draftId: 'd1' })).toBe('draft')
    expect(outcomeOf(null)).toBe('cancelled')
    expect(outcomeOf({ status: 'other' })).toBe('cancelled')
  })
})

describe('TwakeMailComposer', () => {
  it('is signed in only with an ID token of the SSO', () => {
    expect(
      new TwakeMailComposer(
        new WorkplaceStack('https://{workplaceFqdn}', sso, 'alice')
      ).isSignedIn()
    ).toBe(true)
    expect(
      new TwakeMailComposer(
        new WorkplaceStack(
          'https://{workplaceFqdn}',
          { ...sso, getIdToken: () => null },
          'alice'
        )
      ).isSignedIn()
    ).toBe(false)
  })

  // « Send an e-mail » signs in as the Drive picker does (Clément, 2026-11-11):
  // the hidden frame, never a popup
  it('signs in to the stack of the workplace as the Drive picker does', async () => {
    let idToken: string | null = null
    const silently = jest.fn(() => {
      idToken = 'id'
      return Promise.resolve()
    })
    const composer = new TwakeMailComposer(
      new WorkplaceStack(
        'https://{workplaceFqdn}',
        {
          ...sso,
          getIdToken: () => idToken,
          startLoginSilently: silently
        },
        'alice'
      )
    )
    expect(composer.isSignedIn()).toBe(false)
    const realFetch = global.fetch
    global.fetch = jest.fn(() => stackAnswer(TOKEN_EXCHANGE)) as never

    await composer.signIn()
    global.fetch = realFetch

    expect(silently).toHaveBeenCalledTimes(1)
    expect(composer.isSignedIn()).toBe(true)
  })

  it('refuses to compose before the sign-in', async () => {
    const composer = new TwakeMailComposer(
      new WorkplaceStack(
        'https://{workplaceFqdn}',
        { ...sso, getIdToken: () => null },
        'alice'
      )
    )
    await expect(
      composer.compose(
        document.createElement('div'),
        { to: ['bob@twake.app'] },
        { onHideCross: () => undefined, onReady: () => undefined }
      )
    ).rejects.toThrow('not_signed_in')
  })

  it('exchanges the ID token on the stack, creates CREATE io.cozy.mails and reads the outcome', async () => {
    const calls: string[] = []
    const realFetch = global.fetch
    // Only what the SDK reads of a response
    global.fetch = jest.fn((input: string | URL) => {
      calls.push(input.toString())
      return stackAnswer(TOKEN_EXCHANGE)
    }) as never
    const intents = await import('cozy-interapp')
    let started: unknown = null
    const create = jest
      .spyOn(intents.default.prototype, 'create')
      .mockImplementation(() =>
        Object.assign(Promise.resolve(INTENT), {
          start: (_element: HTMLElement, options?: unknown) => {
            started = options
            return Object.assign(Promise.resolve({ status: 'sent' }), {
              stop: () => undefined,
              sendData: () => undefined
            })
          }
        })
      )
    const onHideCross = jest.fn()
    try {
      const composer = new TwakeMailComposer(
        new WorkplaceStack('https://{workplaceFqdn}', sso, 'alice')
      )
      await expect(
        composer.compose(
          document.createElement('div'),
          { to: ['bob@twake.app'] },
          { onHideCross, onReady: () => undefined }
        )
      ).resolves.toBe('sent')
      expect(calls[0]).toBe('https://alice.twake.app/auth/token_exchange')
      expect(create).toHaveBeenCalledWith('CREATE', 'io.cozy.mails', {
        to: ['bob@twake.app']
      })
      expect(started).toEqual(expect.objectContaining({ onHideCross }))
    } finally {
      global.fetch = realFetch
      create.mockRestore()
    }
  })

  it('tells when Twake Mail is ready to use', async () => {
    const realFetch = global.fetch
    global.fetch = jest.fn(() => stackAnswer(TOKEN_EXCHANGE)) as never
    const intents = await import('cozy-interapp')
    const started: { onReadyToUse?: () => void }[] = []
    const create = jest
      .spyOn(intents.default.prototype, 'create')
      .mockImplementation(() =>
        Object.assign(Promise.resolve(INTENT), {
          start: (
            _element: HTMLElement,
            options?: { onReadyToUse?: () => void }
          ) => {
            if (options) started.push(options)
            return Object.assign(new Promise<never>(() => undefined), {
              stop: () => undefined,
              sendData: () => undefined
            })
          }
        })
      )
    const onReady = jest.fn()
    const composer = new TwakeMailComposer(
      new WorkplaceStack('https://{workplaceFqdn}', sso, 'alice')
    )
    try {
      void composer.compose(
        document.createElement('div'),
        { to: ['bob@twake.app'] },
        { onHideCross: () => undefined, onReady }
      )
      for (let tries = 0; started.length === 0 && tries < 50; tries += 1) {
        await new Promise(resolve => {
          setTimeout(resolve, 0)
        })
      }
      expect(started).toHaveLength(1)
      expect(onReady).not.toHaveBeenCalled()

      started[0]?.onReadyToUse?.()

      expect(onReady).toHaveBeenCalledTimes(1)
    } finally {
      composer.stop()
      global.fetch = realFetch
      create.mockRestore()
    }
  })

  describe('when Twake Mail does not show', () => {
    const realFetch = global.fetch
    let released = false
    let answer: (() => void) | null = null
    // Letting it go before the exchange asks is as good as after
    const release = (): void => {
      released = true
      answer?.()
    }

    beforeEach(() => {
      released = false
      answer = null
      // The token exchange answers when the test lets it
      global.fetch = jest.fn(
        () =>
          new Promise(resolve => {
            answer = () => {
              resolve(stackAnswer(TOKEN_EXCHANGE))
            }
            if (released) answer()
          })
      ) as never
    })

    afterEach(() => {
      global.fetch = realFetch
      jest.restoreAllMocks()
      jest.useRealTimers()
    })

    async function spyOnStart(): Promise<{ stop: jest.Mock }> {
      const intents = await import('cozy-interapp')
      const stop = jest.fn()
      jest.spyOn(intents.default.prototype, 'create').mockImplementation(() =>
        Object.assign(Promise.resolve(INTENT), {
          // Twake Mail never says it is ready nor answers
          start: () =>
            Object.assign(new Promise<never>(() => undefined), {
              stop,
              sendData: () => undefined
            })
        })
      )
      return { stop }
    }

    it('gives up and removes the frame once the delay is over', async () => {
      jest.useFakeTimers()
      const { stop } = await spyOnStart()
      const composer = new TwakeMailComposer(
        new WorkplaceStack('https://{workplaceFqdn}', sso, 'alice')
      )

      const composing = composer.compose(
        document.createElement('div'),
        { to: ['bob@twake.app'] },
        { onHideCross: () => undefined, onReady: () => undefined }
      )
      // Caught at once: the rejection comes while the timers run
      const failure = composing.then(
        () => null,
        (error: unknown) => error
      )
      release()
      await jest.advanceTimersByTimeAsync(READY_TIMEOUT_MS)

      expect(await failure).toEqual(new Error('not_ready'))
      expect(stop).toHaveBeenCalled()
    })

    it('shows no frame when stopped during the sign-in to the stack', async () => {
      const intents = await import('cozy-interapp')
      const create = jest.spyOn(intents.default.prototype, 'create')
      const composer = new TwakeMailComposer(
        new WorkplaceStack('https://{workplaceFqdn}', sso, 'alice')
      )

      const composing = composer.compose(
        document.createElement('div'),
        { to: ['bob@twake.app'] },
        { onHideCross: () => undefined, onReady: () => undefined }
      )
      composer.stop()
      release()

      await expect(composing).resolves.toBe('cancelled')
      expect(create).not.toHaveBeenCalled()
    })
  })

  describe('with cozy-interapp, when the stack answers late', () => {
    const realFetch = global.fetch
    let answerIntent: (() => void) | null = null

    beforeEach(() => {
      answerIntent = null
      global.fetch = jest.fn((input: string | URL) => {
        if (input.toString().endsWith('/auth/token_exchange')) {
          return stackAnswer(TOKEN_EXCHANGE)
        }
        // POST /intents: answered when the test lets it
        return new Promise(resolve => {
          answerIntent = () => {
            resolve(
              stackAnswer({
                data: {
                  id: 'i',
                  type: 'io.cozy.intents',
                  attributes: {
                    client: 'https://chat.twake.app',
                    services: [
                      {
                        slug: 'mail',
                        href: 'https://mail.twake.app/intents?intent=i'
                      }
                    ]
                  }
                }
              })
            )
          }
        })
      }) as never
    })

    afterEach(() => {
      global.fetch = realFetch
      jest.restoreAllMocks()
      jest.useRealTimers()
    })

    async function untilTheIntentIsAsked(): Promise<void> {
      for (let tries = 0; answerIntent === null && tries < 50; tries += 1) {
        await Promise.resolve()
        await new Promise(resolve => {
          setTimeout(resolve, 0)
        })
      }
      expect(answerIntent).not.toBe(null)
    }

    async function settle(): Promise<void> {
      for (let tries = 0; tries < 10; tries += 1) {
        await new Promise(resolve => {
          setTimeout(resolve, 0)
        })
      }
    }

    function messageListeners(): () => number {
      const added = jest.spyOn(window, 'addEventListener')
      const removed = jest.spyOn(window, 'removeEventListener')
      return () =>
        added.mock.calls.filter(([type]) => type === 'message').length -
        removed.mock.calls.filter(([type]) => type === 'message').length
    }

    it('leaves no frame nor listener when stopped before the stack answers', async () => {
      const listeners = messageListeners()
      const container = document.createElement('div')
      const composer = new TwakeMailComposer(
        new WorkplaceStack('https://{workplaceFqdn}', sso, 'alice')
      )

      const composing = composer.compose(
        container,
        { to: ['bob@twake.app'] },
        { onHideCross: () => undefined, onReady: () => undefined }
      )
      await untilTheIntentIsAsked()
      composer.stop()
      await expect(composing).resolves.toBe('cancelled')
      answerIntent?.()
      await settle()

      expect(container.querySelector('iframe')).toBe(null)
      expect(listeners()).toBe(0)
    })

    it('leaves no frame when the delay is over before the stack answers', async () => {
      jest.useFakeTimers()
      const container = document.createElement('div')
      const composer = new TwakeMailComposer(
        new WorkplaceStack('https://{workplaceFqdn}', sso, 'alice')
      )

      const composing = composer.compose(
        container,
        { to: ['bob@twake.app'] },
        { onHideCross: () => undefined, onReady: () => undefined }
      )
      const failure = composing.then(
        () => null,
        (error: unknown) => error
      )
      for (let tries = 0; answerIntent === null && tries < 50; tries += 1) {
        await jest.advanceTimersByTimeAsync(1)
      }
      await jest.advanceTimersByTimeAsync(READY_TIMEOUT_MS)
      expect(await failure).toEqual(new Error('not_ready'))
      answerIntent?.()
      await jest.advanceTimersByTimeAsync(10)

      expect(container.querySelector('iframe')).toBe(null)
    })
  })

  it('keeps waiting for Twake Mail once its composer shows', async () => {
    jest.useFakeTimers()
    const realFetch = global.fetch
    global.fetch = jest.fn(() => stackAnswer(TOKEN_EXCHANGE)) as never
    const intents = await import('cozy-interapp')
    let answer: (result: unknown) => void = () => undefined
    jest.spyOn(intents.default.prototype, 'create').mockImplementation(() =>
      Object.assign(Promise.resolve(INTENT), {
        start: (
          _element: HTMLElement,
          options?: { onReadyToUse?: () => void }
        ) => {
          options?.onReadyToUse?.()
          return Object.assign(
            new Promise(resolve => {
              answer = resolve
            }),
            { stop: () => undefined, sendData: () => undefined }
          )
        }
      })
    )
    try {
      const composer = new TwakeMailComposer(
        new WorkplaceStack('https://{workplaceFqdn}', sso, 'alice')
      )
      const composing = composer.compose(
        document.createElement('div'),
        { to: ['bob@twake.app'] },
        { onHideCross: () => undefined, onReady: () => undefined }
      )

      await jest.advanceTimersByTimeAsync(READY_TIMEOUT_MS * 2)
      answer({ status: 'draft', draftId: 'd1' })

      await expect(composing).resolves.toBe('draft')
    } finally {
      global.fetch = realFetch
      jest.restoreAllMocks()
      jest.useRealTimers()
    }
  })
})
