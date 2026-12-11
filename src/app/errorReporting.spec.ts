import * as errorReporting from './errorReporting'
import {
  resetErrorReporting,
  getFeedbackService,
  reportDiagnostic,
  startErrorReporting
} from './errorReporting'
import { APP_VERSION, BUILD_ID } from './config'

const config = {
  dsn: 'https://key@sentry.test/7',
  environment: 'production',
  isFeedbackEnabled: true,
  tunnel: null
}

// Not written yet: read by its name, so that the older cases still compile.
// Once it exists, a plain import replaces this.
const flushErrorReporting = (timeoutMs: number): Promise<void> => {
  const flush: unknown = Reflect.get(errorReporting, 'flushErrorReporting')
  return (flush as (timeoutMs: number) => Promise<void>)(timeoutMs)
}

const fakeSentry = (): {
  startSentry: jest.Mock<unknown, [Record<string, unknown>]>
} => ({
  startSentry: jest.fn((_options: Record<string, unknown>) => ({
    handlers: { onUncaughtError: jest.fn() },
    attach: jest.fn(() => jest.fn()),
    setColorScheme: jest.fn()
  }))
})

describe('error reporting', () => {
  afterEach(resetErrorReporting)

  it('loads nothing without a DSN', async () => {
    const load = jest.fn()

    expect(await startErrorReporting(null, load)).toBe(null)
    expect(load).not.toHaveBeenCalled()
  })

  it('starts Sentry with the version and the build, and no consent gate on the errors', async () => {
    const sentry = fakeSentry()
    await startErrorReporting(config, () => Promise.resolve(sentry as never))

    const started = sentry.startSentry.mock.calls[0]?.[0] as {
      release: string
      isFeedbackEnabled: boolean
    }
    expect(started.release).toBe(`${APP_VERSION}+${BUILD_ID}`)
    expect(started.isFeedbackEnabled).toBe(true)
    // Errors leave with no consent at all, before and after sign-in (D40)
    expect(started).not.toHaveProperty('isConsented')
  })

  it('sends the envelopes through the tunnel of the config', async () => {
    const sentry = fakeSentry()
    await startErrorReporting({ ...config, tunnel: '/errors' }, () =>
      Promise.resolve(sentry as never)
    )

    expect(sentry.startSentry.mock.calls[0]?.[0]).toMatchObject({
      tunnel: '/errors'
    })
  })

  it('lets the app run when the SDK cannot load', async () => {
    expect(
      await startErrorReporting(config, () =>
        Promise.reject(new Error('chunk'))
      )
    ).toBe(null)
  })

  it('gives the handlers of React', async () => {
    const sentry = fakeSentry()

    const handlers = await startErrorReporting(config, () =>
      Promise.resolve(sentry as never)
    )
    expect(handlers).toHaveProperty('onUncaughtError')
  })

  it('gives the feedback form only when the feedback is enabled', async () => {
    const sentry = fakeSentry()
    await startErrorReporting({ ...config, isFeedbackEnabled: false }, () =>
      Promise.resolve(sentry as never)
    )
    expect(getFeedbackService()).toBe(null)

    await startErrorReporting(config, () => Promise.resolve(sentry as never))
    expect(getFeedbackService()).toHaveProperty('attach')
    expect(getFeedbackService()).toHaveProperty('setColorScheme')
  })

  const sentryWithReport = (report: jest.Mock): { startSentry: jest.Mock } => ({
    startSentry: jest.fn(() => ({
      handlers: {},
      attach: jest.fn(),
      setColorScheme: jest.fn(),
      report
    }))
  })
  const diagnostic = { area: 'sdk', operation: 'error' } as const

  it('reports nothing, and does not throw, while Sentry is not started', async () => {
    const report = jest.fn()
    await startErrorReporting(config, () =>
      Promise.resolve(sentryWithReport(report) as never)
    )
    resetErrorReporting()

    expect(() => {
      reportDiagnostic(new Error('Error sending event'), diagnostic)
    }).not.toThrow()
    expect(report).not.toHaveBeenCalled()
  })

  it('reports nothing when what the worker met is not an error', async () => {
    const report = jest.fn()
    await startErrorReporting(config, () =>
      Promise.resolve(sentryWithReport(report) as never)
    )

    expect(() => {
      reportDiagnostic('Error sending event', diagnostic)
    }).not.toThrow()
    expect(report).not.toHaveBeenCalled()
  })

  it('reports what the worker met with no consent given, before any sign-in', async () => {
    const report = jest.fn()
    await startErrorReporting(config, () =>
      Promise.resolve(sentryWithReport(report) as never)
    )

    reportDiagnostic(new Error('Error sending event'), diagnostic)

    expect(report).toHaveBeenCalledTimes(1)
  })

  it('passes the cause of a worker report to Sentry, with the message scrubbed', async () => {
    const report = jest.fn()
    await startErrorReporting(config, () =>
      Promise.resolve(sentryWithReport(report) as never)
    )
    const cause = { errcode: 'M_FORBIDDEN', httpStatus: 403 }

    reportDiagnostic(new Error('Error sending event'), {
      area: 'sdk',
      operation: 'error',
      cause
    })

    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Error sending event' }),
      'sdk',
      'error',
      cause
    )
  })

  // chat-ng, 2026-11-21: the page reloads by itself when the browser closed
  // the keys store (D781), and the report of that closure is the only thing
  // that will say what closes it. Sentry sends on its own time: the page
  // asks it to send what it holds, and waits, before it reloads.
  describe('asked to send what it holds before the page goes', () => {
    const sentryWithFlush = (flush: jest.Mock): { startSentry: jest.Mock } => ({
      startSentry: jest.fn(() => ({
        handlers: {},
        attach: jest.fn(),
        setColorScheme: jest.fn(),
        report: jest.fn(),
        flush
      }))
    })
    /** Whether the promise settled, once what was ready has run. */
    const isSettled = (promise: Promise<void>): Promise<boolean> =>
      Promise.race([
        promise.then(() => true),
        new Promise<boolean>(resolve =>
          setTimeout(() => {
            resolve(false)
          }, 0)
        )
      ])

    it('asks the started Sentry, for the time given, and waits for its answer', async () => {
      let answer = (_sent: boolean): void => undefined
      const flush = jest.fn(
        () =>
          new Promise<boolean>(resolve => {
            answer = resolve
          })
      )
      await startErrorReporting(config, () =>
        Promise.resolve(sentryWithFlush(flush) as never)
      )

      const flushed = flushErrorReporting(2000)

      expect(flush).toHaveBeenCalledTimes(1)
      expect(flush).toHaveBeenCalledWith(2000)
      expect(await isSettled(flushed)).toBe(false)
      answer(true)
      await expect(flushed).resolves.toBeUndefined()
    })

    it('is done as well when Sentry could not send everything in time', async () => {
      const flush = jest.fn().mockResolvedValue(false)
      await startErrorReporting(config, () =>
        Promise.resolve(sentryWithFlush(flush) as never)
      )

      await expect(flushErrorReporting(2000)).resolves.toBeUndefined()
    })

    it('never rejects: a Sentry that fails to send does not stop the page', async () => {
      const flush = jest.fn().mockRejectedValue(new Error('network'))
      await startErrorReporting(config, () =>
        Promise.resolve(sentryWithFlush(flush) as never)
      )

      await expect(flushErrorReporting(2000)).resolves.toBeUndefined()
    })

    it('never throws either, when Sentry throws instead of answering', async () => {
      const flush = jest.fn(() => {
        throw new Error('closed')
      })
      await startErrorReporting(config, () =>
        Promise.resolve(sentryWithFlush(flush) as never)
      )

      await expect(flushErrorReporting(2000)).resolves.toBeUndefined()
    })

    it('is done at once without a DSN: there is nothing to send', async () => {
      await startErrorReporting(null, jest.fn())

      await expect(flushErrorReporting(2000)).resolves.toBeUndefined()
    })

    it('is done at once when the SDK could not load', async () => {
      await startErrorReporting(config, () =>
        Promise.reject(new Error('chunk'))
      )

      await expect(flushErrorReporting(2000)).resolves.toBeUndefined()
    })
  })
})
