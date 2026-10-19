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

  it('plays whatever the visibility of the page, and primes at the first gesture (D239)', async () => {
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

  it('has the sound on unless the user turned it off (D239)', () => {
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

  it('shows a notification that is never silent (D239)', async () => {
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
})
