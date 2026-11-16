/** @jest-environment jsdom */
import { BrowserNotifier } from './BrowserNotifier'

/** The Web Locks of the browser, one lock name, first come first served. */
function fakeLocks(): object {
  const queue: (() => void)[] = []
  let held = false
  const next = (): void => {
    const waiting = queue.shift()
    if (waiting) waiting()
    else held = false
  }
  const request = (
    _name: string,
    options: { signal?: AbortSignal },
    callback: () => Promise<void>
  ): Promise<void> =>
    new Promise((resolve, reject) => {
      const hold = async (): Promise<void> => {
        held = true
        await callback()
        resolve()
        next()
      }
      const run = (): void => {
        void hold()
      }
      if (!held) {
        run()
        return
      }
      queue.push(run)
      options.signal?.addEventListener('abort', () => {
        const index = queue.indexOf(run)
        if (index >= 0) queue.splice(index, 1)
        reject(new DOMException('Aborted', 'AbortError'))
      })
    })
  return { request }
}

/** Counts the notes each context plays; a running context, as after a click. */
class FakeAudioContext {
  static notes = 0
  state = 'running'
  currentTime = 0
  destination = {}
  createOscillator(): object {
    FakeAudioContext.notes += 1
    return {
      frequency: { value: 0 },
      connect: (node: unknown) => node,
      start: () => undefined,
      stop: () => undefined
    }
  }
  createGain(): object {
    return {
      gain: {
        setValueAtTime: () => undefined,
        exponentialRampToValueAtTime: () => undefined
      },
      connect: (node: unknown) => node
    }
  }
  resume(): Promise<void> {
    return Promise.resolve()
  }
}

const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve))

describe('BrowserNotifier ring', () => {
  beforeEach(() => {
    FakeAudioContext.notes = 0
    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      value: FakeAudioContext
    })
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: fakeLocks()
    })
  })

  it('rings in one tab at a time, the next one once the first stops', async () => {
    const first = new BrowserNotifier(localStorage)
    const second = new BrowserNotifier(localStorage)

    const stopFirst = first.startRing()
    const stopSecond = second.startRing()
    await flush()
    const rungByFirst = FakeAudioContext.notes

    expect(rungByFirst).toBeGreaterThan(0)

    stopFirst()
    await flush()

    // The second tab still rings: it takes over
    expect(FakeAudioContext.notes).toBe(rungByFirst * 2)
    stopSecond()
  })

  it('stays silent until the browser lets the page play', async () => {
    class Suspended extends FakeAudioContext {
      override state = 'suspended'
    }
    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      value: Suspended
    })

    const stop = new BrowserNotifier(localStorage).startRing()
    await flush()

    expect(FakeAudioContext.notes).toBe(0)
    stop()
  })

  it('plays the sound of the Flutter client once for a burst', () => {
    const play = jest.fn(() => Promise.resolve())
    class FakeAudio {
      currentTime = 0
      constructor(public src: string) {}
      play = play
    }
    Object.defineProperty(globalThis, 'Audio', {
      configurable: true,
      value: FakeAudio
    })
    const notifier = new BrowserNotifier(localStorage)

    notifier.playSound()
    notifier.playSound()

    expect(play).toHaveBeenCalledTimes(1)
  })

  it('plays whatever the visibility of the page, and primes at the first gesture (D240)', async () => {
    const play = jest.fn(() => Promise.resolve())
    class FakeAudio {
      currentTime = 0
      muted = false
      constructor(public src: string) {}
      play = play
      pause = jest.fn()
    }
    Object.defineProperty(globalThis, 'Audio', {
      configurable: true,
      value: FakeAudio
    })
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden'
    })
    const notifier = new BrowserNotifier(localStorage)

    document.dispatchEvent(new Event('pointerdown'))
    await Promise.resolve()
    // Every notifier of the file listens: at least this one primed
    expect(play).toHaveBeenCalled()

    play.mockClear()
    notifier.playSound()
    expect(play).toHaveBeenCalledTimes(1)
  })

  it('has the sound on unless the user turned it off (D240)', () => {
    localStorage.setItem(
      'twake-chat.notifications',
      JSON.stringify({ browser: true, sound: false, showText: true })
    )
    const notifier = new BrowserNotifier(localStorage)
    expect(notifier.fetchPreferences().sound).toBe(true)

    notifier.savePreferences({ browser: true, sound: false, showText: true })
    expect(notifier.fetchPreferences().sound).toBe(false)
    localStorage.clear()
  })

  it('shows a notification that is never silent (D240)', async () => {
    const showNotification = jest.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        getRegistration: () => Promise.resolve({ active: {}, showNotification })
      }
    })
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      value: { permission: 'granted' }
    })

    new BrowserNotifier(localStorage).show({
      title: 'Bob',
      body: 'hi',
      tag: '$1',
      roomId: '!a'
    })
    await new Promise(resolve => setTimeout(resolve))

    expect(showNotification).toHaveBeenCalledWith(
      'Bob',
      expect.objectContaining({ silent: false })
    )
  })

  it('shows the notification of a message sent without sound with no sound of the system (#1185)', async () => {
    const showNotification = jest.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        getRegistration: () => Promise.resolve({ active: {}, showNotification })
      }
    })
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      value: { permission: 'granted' }
    })

    new BrowserNotifier(localStorage).show({
      title: 'Bob',
      body: 'hi',
      tag: '$1',
      roomId: '!a',
      silent: true
    })
    await new Promise(resolve => setTimeout(resolve))

    expect(showNotification).toHaveBeenCalledWith(
      'Bob',
      expect.objectContaining({ silent: true })
    )
  })

  it('keeps a call on screen with its button, until the worker closes it', async () => {
    const showNotification = jest.fn(() => Promise.resolve())
    const postMessage = jest.fn()
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        getRegistration: () =>
          Promise.resolve({ active: { postMessage }, showNotification })
      }
    })
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      value: { permission: 'granted' }
    })

    new BrowserNotifier(localStorage).show({
      title: 'Bob',
      body: 'is calling you',
      tag: 'call:!a',
      roomId: '!a',
      answerLabel: 'Join the call',
      declineLabel: 'Decline',
      ring: { eventId: '$ring', until: 4242 }
    })
    await new Promise(resolve => setTimeout(resolve))

    expect(showNotification).toHaveBeenCalledWith(
      'Bob',
      expect.objectContaining({
        requireInteraction: true,
        actions: [
          { action: 'answer', title: 'Join the call' },
          { action: 'decline', title: 'Decline' }
        ],
        data: { roomId: '!a', userId: null, until: 4242, eventId: '$ring' }
      })
    )
    expect(postMessage).toHaveBeenCalledWith({
      type: 'twake-chat.close-call',
      tag: 'call:!a',
      until: 4242
    })
  })

  it('offers no decline for a call whose ring is unknown, which lasts as a ring of ours', async () => {
    const showNotification = jest.fn<
      Promise<void>,
      [string, { actions: { action: string }[]; data: { until: number } }]
    >(() => Promise.resolve())
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        getRegistration: () =>
          Promise.resolve({
            active: { postMessage: jest.fn() },
            showNotification
          })
      }
    })
    const before = Date.now()

    new BrowserNotifier(localStorage).show({
      title: 'Bob',
      body: 'is calling you',
      tag: 'call:!a',
      roomId: '!a',
      answerLabel: 'Join the call',
      declineLabel: 'Decline'
    })
    await new Promise(resolve => setTimeout(resolve))

    const options = showNotification.mock.calls[0]?.[1]
    expect(options?.actions.map(({ action }) => action)).toEqual(['answer'])
    expect(options?.data.until).toBeGreaterThanOrEqual(before + 60_000)
    expect(options?.data.until).toBeLessThan(before + 65_000)
  })

  it('opens the room and answers the call from the button of the worker', () => {
    const listeners: ((event: MessageEvent) => void)[] = []
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        addEventListener: (_: string, listener: (e: MessageEvent) => void) => {
          listeners.push(listener)
        },
        removeEventListener: () => undefined,
        startMessages: () => undefined
      }
    })
    const opened: [string, boolean][] = []
    new BrowserNotifier(localStorage, '@me:t').subscribeToOpen(
      (roomId, isAnswer) => {
        opened.push([roomId, isAnswer])
      }
    )

    const send = (data: object): void => {
      listeners[0]?.({ data } as MessageEvent)
    }
    send({ type: 'twake-chat.open-room', roomId: '!a', userId: '@me:t' })
    send({
      type: 'twake-chat.open-room',
      roomId: '!b',
      userId: '@me:t',
      isAnswer: true
    })

    expect(opened).toEqual([
      ['!a', false],
      ['!b', true]
    ])
  })

  it('stops listening to the worker with its last subscriber', () => {
    const removed = jest.fn()
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        addEventListener: () => undefined,
        removeEventListener: removed,
        startMessages: () => undefined
      }
    })
    const notifier = new BrowserNotifier(localStorage, '@me:t')
    const stopFirst = notifier.subscribeToOpen(() => undefined)
    const stopLast = notifier.subscribeToOpen(() => undefined)

    stopFirst()
    expect(removed).not.toHaveBeenCalled()
    stopLast()
    expect(removed).toHaveBeenCalledTimes(1)
  })

  describe('a page opened by the button of the notification', () => {
    const NOW = 1_000_000
    /** A store of the browser, as the push worker leaves it. */
    const storedAnswer = (
      request: object | null
    ): { deleted: jest.Mock; open: jest.Mock } => {
      let body = request === null ? null : JSON.stringify(request)
      const deleted = jest.fn(() => {
        const had = body !== null
        body = null
        return Promise.resolve(had)
      })
      const open = jest.fn(() =>
        Promise.resolve({
          match: () =>
            Promise.resolve(
              body === null
                ? undefined
                : { json: () => Promise.resolve(JSON.parse(body ?? '')) }
            ),
          delete: deleted
        })
      )
      Object.defineProperty(globalThis, 'caches', {
        configurable: true,
        value: { open }
      })
      return { deleted, open }
    }
    const openedBy = async (userId: string): Promise<[string, boolean][]> => {
      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: {
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          startMessages: () => undefined
        }
      })
      const opened: [string, boolean][] = []
      new BrowserNotifier(localStorage, userId).subscribeToOpen(
        (roomId, isAnswer) => {
          opened.push([roomId, isAnswer])
        }
      )
      await new Promise(resolve => setTimeout(resolve))
      return opened
    }

    beforeEach(() => {
      jest.spyOn(Date, 'now').mockReturnValue(NOW)
    })

    afterEach(() => {
      delete (globalThis as { caches?: unknown }).caches
      jest.restoreAllMocks()
    })

    it('answers its call, once', async () => {
      storedAnswer({ roomId: '!a', userId: '@me:t', until: NOW + 1 })

      expect(await openedBy('@me:t')).toEqual([['!a', true]])
      expect(await openedBy('@me:t')).toEqual([])
    })

    it('leaves the click of another account to that account', async () => {
      const { deleted } = storedAnswer({
        roomId: '!a',
        userId: '@other:t',
        until: NOW + 1
      })

      expect(await openedBy('@me:t')).toEqual([])
      expect(deleted).not.toHaveBeenCalled()
    })

    it('forgets a click of long ago: its ring is over', async () => {
      const { deleted } = storedAnswer({
        roomId: '!a',
        userId: '@me:t',
        until: NOW
      })

      expect(await openedBy('@me:t')).toEqual([])
      expect(deleted).toHaveBeenCalled()
    })

    it('answers nothing from a value that is not a click', async () => {
      storedAnswer({ userId: '@me:t', until: NOW + 1 })

      expect(await openedBy('@me:t')).toEqual([])
    })

    it('answers nothing without a click, or without the store', async () => {
      storedAnswer(null)
      expect(await openedBy('@me:t')).toEqual([])

      delete (globalThis as { caches?: unknown }).caches
      expect(await openedBy('@me:t')).toEqual([])
    })

    it('never answers from a frame: its page may not be on screen', async () => {
      const { open } = storedAnswer({
        roomId: '!a',
        userId: '@me:t',
        until: NOW + 1
      })
      const inFrame = jest
        .spyOn(window, 'self', 'get')
        .mockReturnValue({} as Window & typeof globalThis)

      expect(await openedBy('@me:t')).toEqual([])
      expect(open).not.toHaveBeenCalled()
      inFrame.mockRestore()
    })
  })
})
