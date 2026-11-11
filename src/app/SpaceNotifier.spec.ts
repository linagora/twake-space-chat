/** @jest-environment jsdom */
import { InMemoryNotifier } from '@/adapters/memory/InMemoryNotifier'

import { SpaceNotifier } from './SpaceNotifier'
import { connectTwakeSpace, getTwakeSpace } from './twakeSpace'

const SPACE = 'https://space.twake.test'
const NOTICE = {
  title: 'Bob',
  body: 'is calling you',
  tag: 'call:!a',
  roomId: '!a'
}

describe('SpaceNotifier', () => {
  const realParent = window.parent

  afterEach(() => {
    getTwakeSpace()?.disconnect()
    Object.defineProperty(window, 'parent', {
      value: realParent,
      configurable: true
    })
    connectTwakeSpace()
  })

  it('shows the notifications itself off Twake Space', () => {
    connectTwakeSpace([SPACE])
    const browser = new InMemoryNotifier()

    new SpaceNotifier(browser).show(NOTICE)

    expect(browser.shown).toEqual([
      { title: 'Bob', body: 'is calling you', tag: 'call:!a' }
    ])
  })

  it('asks Twake Space to show and close them inside its frame (D114)', () => {
    const frame = document.createElement('iframe')
    document.body.append(frame)
    const parent = frame.contentWindow
    if (!parent) throw new Error('no window')
    const post = jest
      .spyOn(parent, 'postMessage')
      .mockImplementation(() => undefined)
    Object.defineProperty(window, 'parent', {
      value: parent,
      configurable: true
    })
    window.history.replaceState(null, '', '/embed/rooms/!a')
    connectTwakeSpace([SPACE])
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: SPACE,
        source: parent,
        data: { type: 'twake-embed:hello' }
      })
    )
    const browser = new InMemoryNotifier()
    // Refused to Chat's origin: Space asks with its own permission
    browser.preferences = { ...browser.preferences, browser: false }
    const notifier = new SpaceNotifier(browser)

    expect(notifier.fetchPreferences().browser).toBe(true)
    notifier.show(NOTICE)
    notifier.show({ ...NOTICE, spaceId: '!space' })
    notifier.close('call:!a')

    expect(browser.shown).toEqual([])
    expect(post).toHaveBeenCalledWith(
      {
        type: 'twake-embed:notification',
        tag: 'call:!a',
        title: 'Bob',
        body: 'is calling you'
      },
      SPACE
    )
    // With the space it is about: one frame of Chat serves every space
    expect(post).toHaveBeenCalledWith(
      {
        type: 'twake-embed:notification',
        tag: 'call:!a',
        title: 'Bob',
        body: 'is calling you',
        resourceId: '!space'
      },
      SPACE
    )
    expect(post).toHaveBeenCalledWith(
      { type: 'twake-embed:notification-close', tag: 'call:!a' },
      SPACE
    )
  })
})
