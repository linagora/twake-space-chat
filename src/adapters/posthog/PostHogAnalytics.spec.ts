import { PostHogAnalytics, type PostHogClient } from './PostHogAnalytics'

interface Setup {
  analytics: PostHogAnalytics
  client: jest.Mocked<PostHogClient>
}

const setup = (): Setup => {
  const client: jest.Mocked<PostHogClient> = {
    capture: jest.fn(),
    identify: jest.fn(),
    reset: jest.fn(),
    opt_in_capturing: jest.fn(),
    opt_out_capturing: jest.fn()
  }
  const analytics = new PostHogAnalytics(
    { appName: 'twake-chat', appVersion: '0.1.0' },
    () => client
  )
  analytics.setConsent(true)
  return { analytics, client }
}

describe('PostHogAnalytics', () => {
  it('starts posthog-js only at the first yes, and drops what came before', () => {
    const load = jest.fn()
    const analytics = new PostHogAnalytics(
      { appName: 'twake-chat', appVersion: '0.1.0' },
      load
    )

    analytics.track({
      name: 'room_marked_read',
      roomId: '!a',
      input: 'pointer'
    })
    analytics.identify('x')
    analytics.setConsent(false)

    expect(load).not.toHaveBeenCalled()
  })

  it('reports an event with its properties, the app and its version', () => {
    const { analytics, client } = setup()

    analytics.track({
      name: 'room_marked_read',
      roomId: '!a:twake.app',
      input: 'keyboard'
    })

    expect(client.capture).toHaveBeenCalledWith('room_marked_read', {
      roomId: '!a:twake.app',
      input: 'keyboard',
      app: 'twake-chat',
      app_version: '0.1.0'
    })
  })

  it('reports a view as a page view', () => {
    const { analytics, client } = setup()

    analytics.page('/rooms/:roomId')

    expect(client.capture).toHaveBeenCalledWith('$pageview', {
      view: '/rooms/:roomId',
      app: 'twake-chat',
      app_version: '0.1.0'
    })
  })

  it('identifies the user, then forgets them', () => {
    const { analytics, client } = setup()

    analytics.identify('sub-1')
    analytics.reset()

    expect(client.identify).toHaveBeenCalledWith('sub-1')
    expect(client.reset).toHaveBeenCalledTimes(1)
  })

  it('opts in and out with the consent of the user', () => {
    const { analytics, client } = setup()

    // setup() already said yes once
    analytics.setConsent(false)
    analytics.track({
      name: 'room_marked_read',
      roomId: '!a',
      input: 'pointer'
    })

    expect(client.opt_in_capturing).toHaveBeenCalledTimes(1)
    expect(client.opt_out_capturing).toHaveBeenCalledTimes(1)
    expect(client.capture).not.toHaveBeenCalled()
  })

  it('swallows a failure of PostHog and logs it', () => {
    const { analytics, client } = setup()
    client.capture.mockImplementation(() => {
      throw new Error('network')
    })
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)

    expect(() => {
      analytics.track({
        name: 'room_marked_read',
        roomId: '!a:twake.app',
        input: 'pointer'
      })
    }).not.toThrow()
    expect(warn).toHaveBeenCalledTimes(1)
  })
})
