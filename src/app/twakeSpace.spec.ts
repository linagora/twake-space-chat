/** @jest-environment jsdom */
import { type SpaceOverlay } from '@linagora/twake-mui'

import {
  claimPage,
  connectChatOverlay,
  connectTwakeSpace,
  getTwakeSpace,
  offTheCall,
  openCallInTwakeSpace,
  syncEmbedHistory,
  watchConversationScroll
} from './twakeSpace'

const SPACE = 'https://space.twake.test'

// The overlay of Twake Space is told by twake-mui; a fake stands for it
let mockOverlay: SpaceOverlay | null = null
jest.mock('@linagora/twake-mui', () => ({
  ...jest.requireActual<Record<string, unknown>>('@linagora/twake-mui'),
  connectSpaceOverlay: (): SpaceOverlay | null => mockOverlay
}))

/** An overlay that connects on demand, whose body a previous frame filled */
function staleOverlay(status: 'connecting' | 'connected' = 'connecting'): {
  body: HTMLElement
  overlay: SpaceOverlay
  connect: () => void
  notify: () => void
} {
  const body = document.createElement('body')
  body.append(document.createElement('div')) // the dialog a dead frame left
  let state = status
  const listeners = new Set<() => void>()
  const overlay: SpaceOverlay = {
    getStatus: () => state,
    getBody: () => (state === 'connected' ? body : null),
    subscribe: listener => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }
  }
  return {
    body,
    overlay,
    connect: () => {
      state = 'connected'
      listeners.forEach(listener => {
        listener()
      })
    },
    notify: () => {
      listeners.forEach(listener => {
        listener()
      })
    }
  }
}

/** Twake Space greets the frame on each of its loads */
function greet(parent: Window, origin: string = SPACE): void {
  window.dispatchEvent(
    new MessageEvent('message', {
      origin,
      source: parent,
      data: { type: 'twake-embed:hello' }
    })
  )
}

/** Before the greeting the app only says it is ready, to any origin */
function expectOnlyReady(post: jest.SpyInstance): void {
  expect(post).toHaveBeenCalledWith({ type: 'twake-embed:ready' }, '*')
  const others = (post.mock.calls as [{ type: string }, string][]).filter(
    ([message]) => message.type !== 'twake-embed:ready'
  )
  expect(others).toEqual([])
}

function connected(
  space: ReturnType<typeof connectTwakeSpace>
): NonNullable<ReturnType<typeof connectTwakeSpace>> {
  if (!space) throw new Error('not connected')
  return space
}

describe('the contract with Twake Space', () => {
  const realParent = window.parent
  let parent: Window
  let post: jest.SpyInstance

  beforeEach(() => {
    const frame = document.createElement('iframe')
    document.body.append(frame)
    if (!frame.contentWindow) throw new Error('no window')
    parent = frame.contentWindow
    post = jest.spyOn(parent, 'postMessage').mockImplementation(() => undefined)
    Object.defineProperty(window, 'parent', {
      value: parent,
      configurable: true
    })
    window.history.replaceState(null, '', '/embed/rooms/!a%3At')
  })
  afterEach(() => {
    getTwakeSpace()?.disconnect()
    connectTwakeSpace()
    Object.defineProperty(window, 'parent', {
      value: realParent,
      configurable: true
    })
  })

  it('stays off when the app is not framed', () => {
    Object.defineProperty(window, 'parent', {
      value: window,
      configurable: true
    })
    expect(connectTwakeSpace()).toBeNull()
  })

  it('reports the path, and shows the room Twake Space asks for with a replace', () => {
    const space = connectTwakeSpace()
    const navigate = jest.fn((to: string, _options: { replace: true }) => {
      window.history.replaceState(null, '', to)
    })
    const stop = syncEmbedHistory(connected(space), navigate)
    expectOnlyReady(post)
    greet(parent)
    expect(connected(space).hostOrigin()).toBe(SPACE)
    expect(post).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'twake-embed:path',
        resourceId: '!a:t',
        replace: true
      }),
      SPACE
    )

    window.dispatchEvent(
      new MessageEvent('message', {
        origin: SPACE,
        source: parent,
        data: {
          type: 'twake-embed:load',
          resourceId: '!b:t',
          path: '?thread=%24x'
        }
      })
    )
    expect(navigate).toHaveBeenCalledWith('/embed/rooms/!b%3At?thread=%24x', {
      replace: true
    })
    stop()
  })

  it('shows a path of the same room on navigate, with a replace', () => {
    const space = connectTwakeSpace()
    const navigate = jest.fn()
    const stop = syncEmbedHistory(connected(space), navigate)
    greet(parent)
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: SPACE,
        source: parent,
        data: {
          type: 'twake-embed:navigate',
          resourceId: '!a:t',
          path: '?user=%40bob%3At'
        }
      })
    )
    expect(navigate).toHaveBeenCalledWith(
      '/embed/rooms/!a%3At?user=%40bob%3At',
      { replace: true }
    )
    stop()
  })

  it('ignores a message that does not come from the parent', () => {
    const space = connectTwakeSpace()
    const navigate = jest.fn()
    const stop = syncEmbedHistory(connected(space), navigate)
    greet(parent)
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: 'https://evil.test',
        source: window,
        data: { type: 'twake-embed:load', resourceId: '!b:t', path: '' }
      })
    )
    expect(navigate).not.toHaveBeenCalled()
    stop()
  })

  it('turns pushState into replaceState', () => {
    const space = connectTwakeSpace()
    const stop = syncEmbedHistory(connected(space), jest.fn())
    const length = window.history.length
    window.history.pushState(null, '', '/embed/rooms/!a%3At?thread=1')
    expect(window.history.length).toBe(length)
    stop()
  })

  it('asks Twake Space to sign the user in again', () => {
    connectTwakeSpace()
    getTwakeSpace()?.notifyLoginRequired()
    expectOnlyReady(post)
    greet(parent)
    getTwakeSpace()?.notifyLoginRequired()
    expect(post).toHaveBeenCalledWith(
      { type: 'twake-embed:login-required' },
      SPACE
    )
  })

  it('has no overlay when the app is not framed', () => {
    Object.defineProperty(window, 'parent', {
      value: window,
      configurable: true
    })
    connectTwakeSpace()
    expect(connectChatOverlay()).toBeNull()
  })

  it('keeps the dialogs in the frame while a call takes the page', () => {
    connectTwakeSpace()
    greet(parent)
    const body = document.createElement('body')
    const overlay: SpaceOverlay = {
      getStatus: () => 'connected',
      getBody: () => body,
      subscribe: () => () => undefined
    }
    const dialogs = offTheCall(overlay)
    expect(dialogs.getBody()).toBe(body)
    const release = claimPage()
    expect(dialogs.getBody()).toBeNull()
    release()
    expect(dialogs.getBody()).toBe(body)
  })

  it('opens a room of Meet in the call window of Twake Space, nothing else', () => {
    connectTwakeSpace()
    greet(parent)
    const room = 'https://meet.test/abc-defg-hij'

    expect(openCallInTwakeSpace(room, 'https://meet.test/')).toBe(true)
    expect(post).toHaveBeenCalledWith(
      { type: 'twake-embed:pip', url: room },
      SPACE
    )
    expect(
      openCallInTwakeSpace('https://evil.test/x', 'https://meet.test')
    ).toBe(false)
    expect(openCallInTwakeSpace(room, null)).toBe(false)
    // Meet itself, without a room, is a link as any other
    expect(
      openCallInTwakeSpace('https://meet.test/', 'https://meet.test')
    ).toBe(false)
    expect(post).toHaveBeenCalledTimes(2)
  })

  it('leaves a room of Meet to the link off Twake Space', () => {
    expect(connectTwakeSpace(window)).toBeNull()
    expect(
      openCallInTwakeSpace(
        'https://meet.test/abc-defg-hij',
        'https://meet.test'
      )
    ).toBe(false)
  })

  it('keeps the whole page of Twake Space while a ring or a call asks for it', () => {
    connectTwakeSpace()
    greet(parent)
    const fills = (): boolean[] =>
      (post.mock.calls as [{ type: string; fill?: boolean }, string][])
        .filter(([message]) => message.type === 'twake-embed:fill-page')
        .map(([message]) => message.fill === true)

    const releaseRing = claimPage()
    const releaseCall = claimPage()
    releaseRing()
    releaseRing()

    expect(fills()).toEqual([true])

    releaseCall()

    expect(fills()).toEqual([true, false])
  })

  it('tells Twake Space whether the conversation left its top (D900)', () => {
    connectTwakeSpace()
    greet(parent)
    const timeline = document.createElement('div')
    const scrolls = (): boolean[] =>
      (post.mock.calls as [{ type: string; scrolled?: boolean }, string][])
        .filter(([message]) => message.type === 'twake-embed:scroll')
        .map(([message]) => message.scrolled === true)
    const scrollTo = (top: number): void => {
      Object.defineProperty(timeline, 'scrollTop', {
        value: top,
        configurable: true
      })
      timeline.dispatchEvent(new Event('scroll'))
    }
    // It opens at its bottom, older messages above
    scrollTo(480)
    const stop = watchConversationScroll(timeline)

    expect(scrolls()).toEqual([true])

    scrollTo(0)
    scrollTo(120)
    stop()

    expect(scrolls()).toEqual([true, false, true, false])
  })

  it('reports no scroll off Twake Space', () => {
    expect(connectTwakeSpace(window)).toBeNull()
    watchConversationScroll(document.createElement('div'))()

    expect(post).not.toHaveBeenCalled()
  })

  describe('the overlay a previous frame of Chat left behind', () => {
    afterEach(() => {
      mockOverlay = null
    })

    function open(fake: ReturnType<typeof staleOverlay>): SpaceOverlay {
      mockOverlay = fake.overlay
      connectTwakeSpace()
      greet(parent)
      const overlay = connectChatOverlay()
      if (!overlay) throw new Error('no overlay')
      return overlay
    }

    it('is empty by the time the dialogs of this frame may use it', () => {
      const fake = staleOverlay()
      const overlay = open(fake)
      const seen: number[] = []
      overlay.subscribe(() => {
        seen.push(overlay.getBody()?.childNodes.length ?? -1)
      })

      fake.connect()

      expect(seen).toEqual([0])
      expect(overlay.getBody()?.childNodes).toHaveLength(0)
    })

    it('is empty when the overlay was already connected', () => {
      const overlay = open(staleOverlay('connected'))

      expect(overlay.getBody()?.childNodes).toHaveLength(0)
    })

    it('keeps what this frame renders after the connection', () => {
      const fake = staleOverlay()
      const overlay = open(fake)
      fake.connect()
      const portal = document.createElement('div')
      overlay.getBody()?.append(portal)

      fake.notify()
      overlay.getBody()
      overlay.getStatus()

      expect(Array.from(fake.body.childNodes)).toEqual([portal])
    })

    // The raw body is read: nothing is called on the returned wrapper, as
    // Twake Space reads the region from the body by itself
    it('is emptied on return when already connected, whatever the app calls', () => {
      const fake = staleOverlay('connected')
      open(fake)

      expect(fake.body.childNodes).toHaveLength(0)
    })

    it('is emptied when it connects, whatever the app calls', () => {
      const fake = staleOverlay()
      open(fake)
      expect(fake.body.childNodes).toHaveLength(1)

      fake.connect()

      expect(fake.body.childNodes).toHaveLength(0)
    })

    it('keeps the nodes this frame adds after it was emptied', () => {
      const fake = staleOverlay('connected')
      open(fake)
      const portal = document.createElement('div')
      fake.body.append(portal)

      fake.notify()

      expect(Array.from(fake.body.childNodes)).toEqual([portal])
    })

    it('leaves the body of an overlay that is still connecting alone', () => {
      const fake = staleOverlay()
      const overlay = open(fake)

      expect(overlay.getBody()).toBeNull()
      expect(fake.body.childNodes).toHaveLength(1)
    })
  })
})
