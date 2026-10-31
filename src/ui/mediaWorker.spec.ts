import { canStreamMedia, startMediaWorker } from './mediaWorker'

const AUTH = {
  homeserverUrl: 'https://matrix.test/',
  accessToken: 'secret',
  userId: '@a:matrix.test'
}

function fakeServiceWorker(controller: boolean): {
  posted: unknown[]
  listeners: Map<string, (event: unknown) => void>
  register: jest.Mock
} {
  const posted: unknown[] = []
  const listeners = new Map<string, (event: unknown) => void>()
  const register = jest.fn(() => Promise.resolve({}))
  const container = {
    register,
    controller: controller
      ? {
          postMessage: (message: unknown): void => {
            posted.push(message)
          }
        }
      : null,
    addEventListener: (type: string, listener: (event: unknown) => void) => {
      listeners.set(type, listener)
    },
    removeEventListener: (type: string) => {
      listeners.delete(type)
    }
  }
  Object.defineProperty(navigator, 'serviceWorker', {
    value: container,
    configurable: true
  })
  return { posted, listeners, register }
}

afterEach(() => {
  Reflect.deleteProperty(navigator, 'serviceWorker')
})

const flush = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0))

describe('startMediaWorker', () => {
  it('does nothing without service worker support', () => {
    expect(canStreamMedia()).toBe(false)
    const stop = startMediaWorker(() => Promise.resolve(AUTH))
    expect(() => {
      stop()
    }).not.toThrow()
  })

  it('registers the worker and hands over the token of its origin', async () => {
    const { posted, register } = fakeServiceWorker(true)
    const stop = startMediaWorker(() => Promise.resolve(AUTH))
    await flush()
    expect(canStreamMedia()).toBe(true)
    expect(register).toHaveBeenCalledWith('/push-sw.js', {
      scope: '/',
      updateViaCache: 'none'
    })
    expect(posted).toEqual([
      {
        type: 'twake-chat.media-token',
        origin: 'https://matrix.test',
        token: 'secret',
        userId: '@a:matrix.test'
      }
    ])
    stop()
    expect(posted.at(-1)).toEqual({
      type: 'twake-chat.media-token',
      origin: 'https://matrix.test',
      token: null
    })
  })

  it('answers the worker only for its own homeserver', async () => {
    const { listeners } = fakeServiceWorker(false)
    startMediaWorker(() => Promise.resolve(AUTH))
    await flush()
    const ask = async (origin: string): Promise<unknown> => {
      const answers: unknown[] = []
      listeners.get('message')?.({
        data: { type: 'twake-chat.media-token-request', origin },
        ports: [
          {
            postMessage: (answer: unknown): void => {
              answers.push(answer)
            }
          }
        ]
      })
      await flush()
      return answers[0]
    }
    expect(await ask('https://matrix.test')).toEqual({
      token: 'secret',
      userId: '@a:matrix.test'
    })
    expect(await ask('https://evil.test')).toEqual({ token: null })
  })

  it('survives a registration that fails (frame of another site)', async () => {
    const { register } = fakeServiceWorker(false)
    register.mockRejectedValueOnce(new Error('denied'))
    startMediaWorker(() => Promise.resolve(AUTH))
    await flush()
    expect(canStreamMedia()).toBe(false)
  })
})
