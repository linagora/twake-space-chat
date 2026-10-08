/** @jest-environment jsdom */
import {
  connectTwakeSpace,
  getSpaceTheme,
  getTwakeSpace,
  subscribeSpaceTheme,
  syncEmbedHistory
} from './twakeSpace'

const SPACE = 'https://space.twake.test'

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

  it('keeps the theme of Twake Space, from the parent only', () => {
    connectTwakeSpace()
    const listener = jest.fn()
    const stop = subscribeSpaceTheme(listener)
    const theme = (value: string, source: Window = parent): void => {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: SPACE,
          source,
          data: { type: 'twake-space:theme', theme: value }
        })
      )
    }
    greet(parent)
    theme('dark')
    expect(getSpaceTheme()).toBe('dark')
    theme('dark')
    theme('light', window)
    theme('blue')
    expect(getSpaceTheme()).toBe('dark')
    expect(listener).toHaveBeenCalledTimes(1)

    theme('light')
    expect(getSpaceTheme()).toBe('light')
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
})
