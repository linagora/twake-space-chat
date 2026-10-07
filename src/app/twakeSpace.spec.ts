/** @jest-environment jsdom */
import {
  connectTwakeSpace,
  getTwakeSpace,
  syncEmbedHistory
} from './twakeSpace'

const SPACE = 'https://space.twake.test'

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
    connectTwakeSpace(null)
    Object.defineProperty(window, 'parent', {
      value: realParent,
      configurable: true
    })
  })

  it('connects only when TWAKE_SPACE_URL is set', () => {
    expect(connectTwakeSpace(null)).toBeNull()
    expect(getTwakeSpace()).toBeNull()
    expect(connectTwakeSpace(`${SPACE}/chat`)).not.toBeNull()
    expect(getTwakeSpace()).not.toBeNull()
  })

  it('stays off when the app is not framed', () => {
    Object.defineProperty(window, 'parent', {
      value: window,
      configurable: true
    })
    expect(connectTwakeSpace(SPACE)).toBeNull()
  })

  it('reports the path, and shows the room Twake Space asks for with a replace', () => {
    const space = connectTwakeSpace(SPACE)
    const navigate = jest.fn((to: string, _options: { replace: true }) => {
      window.history.replaceState(null, '', to)
    })
    const stop = syncEmbedHistory(connected(space), navigate)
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
    const space = connectTwakeSpace(SPACE)
    const navigate = jest.fn()
    const stop = syncEmbedHistory(connected(space), navigate)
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

  it('ignores a message from another origin', () => {
    const space = connectTwakeSpace(SPACE)
    const navigate = jest.fn()
    const stop = syncEmbedHistory(connected(space), navigate)
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: 'https://evil.test',
        source: parent,
        data: { type: 'twake-embed:load', resourceId: '!b:t', path: '' }
      })
    )
    expect(navigate).not.toHaveBeenCalled()
    stop()
  })

  it('turns pushState into replaceState', () => {
    const space = connectTwakeSpace(SPACE)
    const stop = syncEmbedHistory(connected(space), jest.fn())
    const length = window.history.length
    window.history.pushState(null, '', '/embed/rooms/!a%3At?thread=1')
    expect(window.history.length).toBe(length)
    stop()
  })

  it('asks Twake Space to sign the user in again', () => {
    connectTwakeSpace(SPACE)
    getTwakeSpace()?.notifyLoginRequired()
    expect(post).toHaveBeenCalledWith(
      { type: 'twake-embed:login-required' },
      SPACE
    )
  })
})
