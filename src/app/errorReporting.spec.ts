import {
  resetErrorReporting,
  setErrorReportingConsent,
  showFeedbackButton,
  startErrorReporting
} from './errorReporting'

const config = {
  dsn: 'https://key@sentry.test/7',
  environment: 'production',
  isFeedbackEnabled: true
}

const fakeSentry = (): {
  startSentry: jest.Mock<unknown, [Record<string, unknown>]>
  mountFeedbackWidget: jest.Mock
} => ({
  startSentry: jest.fn((_options: Record<string, unknown>) => ({
    onUncaughtError: jest.fn()
  })),
  mountFeedbackWidget: jest.fn(() => jest.fn())
})

describe('error reporting', () => {
  afterEach(resetErrorReporting)

  it('loads nothing without a DSN', async () => {
    const load = jest.fn()

    expect(await startErrorReporting(null, load)).toBe(null)
    expect(load).not.toHaveBeenCalled()
  })

  it('starts Sentry with the version, and reads the consent when an error leaves', async () => {
    const sentry = fakeSentry()
    await startErrorReporting(config, () => Promise.resolve(sentry as never))

    const started = sentry.startSentry.mock.calls[0]?.[0] as {
      release: string
      isFeedbackEnabled: boolean
      isConsented: () => boolean
    }
    expect(started.release).toBe('dev')
    expect(started.isFeedbackEnabled).toBe(true)
    expect(started.isConsented()).toBe(false)
    setErrorReportingConsent(true)
    expect(started.isConsented()).toBe(true)
  })

  it('lets the app run when the SDK cannot load', async () => {
    expect(
      await startErrorReporting(config, () =>
        Promise.reject(new Error('chunk'))
      )
    ).toBe(null)
  })

  it('shows the feedback button only when the feedback is enabled', async () => {
    const sentry = fakeSentry()
    await startErrorReporting({ ...config, isFeedbackEnabled: false }, () =>
      Promise.resolve(sentry as never)
    )
    ;(await showFeedbackButton({} as never))()
    expect(sentry.mountFeedbackWidget).not.toHaveBeenCalled()

    await startErrorReporting(config, () => Promise.resolve(sentry as never))
    await showFeedbackButton({} as never)
    expect(sentry.mountFeedbackWidget).toHaveBeenCalledTimes(1)
  })
})
