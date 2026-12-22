/** @jest-environment jsdom */
import {
  addBreadcrumb,
  captureException,
  flush,
  init,
  reactErrorHandler
} from '@sentry/react'

import {
  attachFeedback,
  makeFeedbackIntegration
} from '@linagora/twake-feedback/sentry'

import { startSentry } from './SentryReporting'
import { makeShrinkingTransport } from './shrinkScreenshots'

jest.mock('@sentry/react', () => ({
  addBreadcrumb: jest.fn(),
  init: jest.fn(),
  captureException: jest.fn(),
  flush: jest.fn(),
  reactErrorHandler: jest.fn()
}))

jest.mock('./shrinkScreenshots', () => ({
  makeShrinkingTransport: jest.fn()
}))

const integration = { name: 'Feedback', setTheme: jest.fn() }
const detach = jest.fn()

jest.mock('@linagora/twake-feedback/sentry', () => ({
  makeFeedbackIntegration: jest.fn(),
  attachFeedback: jest.fn()
}))

beforeEach(() => {
  jest.mocked(makeFeedbackIntegration).mockReturnValue(integration as never)
  jest.mocked(attachFeedback).mockReturnValue(detach)
})

const options = {
  dsn: 'https://key@sentry.test/7',
  environment: 'staging',
  release: '1.2.3',
  isFeedbackEnabled: false,
  tunnel: null
}

describe('startSentry', () => {
  it('tags the app and the release, and sets no user', () => {
    startSentry(options)

    expect(init).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: options.dsn,
        environment: 'staging',
        release: '1.2.3',
        initialScope: { tags: { app: 'twake-chat' } }
      })
    )
    expect(jest.mocked(init).mock.calls[0]?.[0]).not.toHaveProperty('user')
    expect(reactErrorHandler).toHaveBeenCalled()
  })

  it('sends the envelopes through the tunnel of the own origin when there is one', () => {
    startSentry({ ...options, tunnel: '/errors' })

    expect(init).toHaveBeenCalledWith(
      expect.objectContaining({ tunnel: '/errors' })
    )
  })

  it('sets no tunnel without one: the envelopes go to the DSN host', () => {
    startSentry(options)

    expect(jest.mocked(init).mock.calls[0]?.[0]?.tunnel).toBeUndefined()
  })

  it('adds the shared feedback integration only when enabled', () => {
    startSentry(options)
    expect(makeFeedbackIntegration).not.toHaveBeenCalled()
    expect(jest.mocked(init).mock.calls[0]?.[0]?.integrations).toEqual([])

    startSentry({ ...options, isFeedbackEnabled: true })
    expect(makeFeedbackIntegration).toHaveBeenCalledTimes(1)
    expect(jest.mocked(init).mock.calls[1]?.[0]?.integrations).toEqual([
      integration
    ])
  })

  it('attaches the form to a button, and passes the theme to it', () => {
    const sentry = startSentry({ ...options, isFeedbackEnabled: true })
    const el = document.createElement('button')
    const labels = { formTitle: 'Avis' }

    expect(sentry.attach(el, labels)).toBe(detach)
    expect(attachFeedback).toHaveBeenCalledWith(integration, el, labels)
    sentry.setColorScheme('dark')
    expect(integration.setTheme).toHaveBeenCalledWith('dark')
  })

  it('does nothing for the form when the feedback is off', () => {
    const sentry = startSentry(options)

    sentry.attach(document.createElement('button'), {})()
    sentry.setColorScheme('dark')
    expect(attachFeedback).not.toHaveBeenCalled()
    expect(integration.setTheme).not.toHaveBeenCalled()
  })

  it('sends an error with no consent given, scrubbed of ids and tokens, with no user', () => {
    startSentry(options)
    const beforeSend = jest.mocked(init).mock.calls[0]?.[0]?.beforeSend as (
      event: object
    ) => { request?: { url?: string }; user?: unknown } | null

    const sent = beforeSend({
      request: {
        url: 'https://chat.test/rooms/!abc:hs.test?loginToken=tok'
      }
    })

    expect(sent).not.toBe(null)
    expect(sent?.request?.url).toBe(
      'https://chat.test/rooms/[id]?loginToken=[redacted]'
    )
    expect(sent).not.toHaveProperty('user')
  })

  describe('an unhandled rejection of an account the worker no longer runs', () => {
    const rejection = (message: string): object => ({
      exception: {
        values: [
          {
            type: 'Error',
            value: message,
            mechanism: { type: 'onunhandledrejection', handled: false }
          }
        ]
      }
    })
    const beforeSend = (): ((event: object) => object | null) => {
      startSentry(options)
      return jest.mocked(init).mock.calls[0]?.[0]?.beforeSend as (
        event: object
      ) => object | null
    }

    it('is not sent as an event: the page reloads', () => {
      expect(beforeSend()(rejection('account_not_running'))).toBeNull()
    })

    it('is sent when the message only starts with it', () => {
      expect(
        beforeSend()(rejection('account_not_running: more'))
      ).not.toBeNull()
    })

    it('is sent for any other error, an unknown rpc port included', () => {
      expect(beforeSend()(rejection('rpc: no rooms.list'))).not.toBeNull()
      expect(beforeSend()(rejection('something else'))).not.toBeNull()
    })
  })

  it('sends no Matrix id nor token from the messages, breadcrumbs and headers of an error', () => {
    startSentry(options)
    const beforeSend = jest.mocked(init).mock.calls[0]?.[0]?.beforeSend as (
      event: object
    ) => object | null

    const sent = beforeSend({
      message: 'sync of @alice:ex.org failed in !abc:ex.org',
      exception: {
        values: [
          {
            type: 'Error',
            value:
              'Cannot send $Ev3ntId_01234 as @alice:ex.org to !abc:ex.org?access_token=xyz&loginToken=xyz'
          }
        ]
      },
      breadcrumbs: [
        { category: 'fetch', message: 'GET !abc:ex.org with access_token=xyz' }
      ],
      request: {
        url: 'https://chat.test/',
        headers: {
          Referer: 'https://chat.test/rooms/!abc:ex.org?loginToken=xyz'
        }
      }
    })

    const text = JSON.stringify(sent)
    expect(text).not.toMatch(/alice|abc|Ev3ntId|xyz/)
    expect(text).toContain('access_token=[redacted]')
  })

  it('sends no contact nor room name from a click, nor the code of an OIDC callback', () => {
    startSentry(options)
    const opts = jest.mocked(init).mock.calls[0]?.[0]
    const crumb = opts?.beforeBreadcrumb?.({
      category: 'ui.click',
      message:
        'button.x[aria-label="Alice Martin"][title="Room Secret"][alt="Bob"][name="Carol"]'
    })
    const sent = (opts?.beforeSend as (e: object) => object | null)({
      message: 'at /oidc/callback?code=abc123&state=xyz789',
      breadcrumbs: [
        {
          category: 'ui.input',
          message: 'input[aria-label="Alice Martin"][name="Carol"]'
        }
      ]
    })

    expect(JSON.stringify([crumb, sent])).not.toMatch(
      /Alice|Martin|Room Secret|Bob|Carol|abc123|xyz789/
    )
  })

  it('sends through the transport that shrinks the screenshots of a feedback', () => {
    startSentry({ ...options, isFeedbackEnabled: true })

    expect(jest.mocked(init).mock.calls[0]?.[0]?.transport).toBe(
      makeShrinkingTransport
    )
  })
})

describe('report of an error met out of the page', () => {
  const sent = (cause?: {
    errcode?: string
    httpStatus?: number
    errorClass?: string
    storageLeft?: string
    eventType?: string
  }): { tags: Record<string, string>; fingerprint: string[] } => {
    jest.mocked(captureException).mockClear()
    startSentry(options).report(
      new Error('Error sending event'),
      'sdk',
      'error',
      cause
    )
    return jest.mocked(captureException).mock.calls[0]?.[1] as never
  }

  it('groups by where, as before, without a cause', () => {
    const { tags, fingerprint } = sent()

    expect(tags).toEqual({ area: 'sdk', operation: 'error' })
    expect(fingerprint).toEqual(['sdk', 'error', 'Error'])
  })

  it('tags the errcode, the HTTP status and the class of the cause', () => {
    const { tags } = sent({
      errcode: 'M_FORBIDDEN',
      httpStatus: 403,
      errorClass: 'MatrixError'
    })

    expect(tags).toEqual({
      area: 'sdk',
      operation: 'error',
      errcode: 'M_FORBIDDEN',
      http_status: '403',
      error_class: 'MatrixError'
    })
  })

  it('tags the class alone of a cause without errcode nor status', () => {
    const { tags, fingerprint } = sent({ errorClass: 'ConnectionError' })

    expect(tags).toEqual({
      area: 'sdk',
      operation: 'error',
      error_class: 'ConnectionError'
    })
    expect(tags).not.toHaveProperty('errcode')
    expect(tags).not.toHaveProperty('http_status')
    expect(fingerprint).toEqual([
      'sdk',
      'error',
      'Error',
      '',
      '',
      'ConnectionError'
    ])
  })

  it('makes two causes two issues, and one cause one issue', () => {
    const forbidden = { errcode: 'M_FORBIDDEN', httpStatus: 403 }
    const limited = { errcode: 'M_LIMIT_EXCEEDED', httpStatus: 429 }

    expect(sent(forbidden).fingerprint).toEqual(
      sent({ ...forbidden }).fingerprint
    )
    expect(sent(forbidden).fingerprint).not.toEqual(sent(limited).fingerprint)
    expect(sent(forbidden).fingerprint).not.toEqual(sent().fingerprint)
    expect(sent({ httpStatus: 502 }).fingerprint).not.toEqual(
      sent({ httpStatus: 504 }).fingerprint
    )
    expect(sent({ errorClass: 'ConnectionError' }).fingerprint).not.toEqual(
      sent({ errorClass: 'HTTPError' }).fingerprint
    )
  })

  const refusedSend = {
    errcode: 'M_FORBIDDEN',
    httpStatus: 403,
    errorClass: 'MatrixError'
  }

  it('tags the kind of event of a refused send', () => {
    const { tags } = sent({ ...refusedSend, eventType: 'm.reaction' })

    expect(tags).toEqual({
      area: 'sdk',
      operation: 'error',
      errcode: 'M_FORBIDDEN',
      http_status: '403',
      error_class: 'MatrixError',
      event_type: 'm.reaction'
    })
  })

  it('makes two event types two issues, and one event type one issue', () => {
    const reaction = { ...refusedSend, eventType: 'm.reaction' }
    const redaction = { ...refusedSend, eventType: 'redact' }

    expect(sent(reaction).fingerprint).toContain('m.reaction')
    expect(sent(reaction).fingerprint).toEqual(
      sent({ ...reaction }).fingerprint
    )
    expect(sent(reaction).fingerprint).not.toEqual(sent(redaction).fingerprint)
    expect(sent(reaction).fingerprint).not.toEqual(
      sent(refusedSend).fingerprint
    )
  })

  it('groups a cause without event type as before', () => {
    const { tags, fingerprint } = sent(refusedSend)

    expect(tags).not.toHaveProperty('event_type')
    expect(fingerprint).toEqual([
      'sdk',
      'error',
      'Error',
      'M_FORBIDDEN',
      '403',
      'MatrixError'
    ])
  })

  it('tags how much storage was left when the keys store closed', () => {
    const { tags } = sent({ storageLeft: 'under_1g' })

    expect(tags).toEqual({
      area: 'sdk',
      operation: 'error',
      storage_left: 'under_1g'
    })
  })

  it('keeps the closures in one issue, whatever storage was left', () => {
    expect(sent({ storageLeft: 'under_1g' }).fingerprint).toEqual(
      sent({ storageLeft: 'more' }).fingerprint
    )
    expect(sent({ storageLeft: 'unknown' }).fingerprint).toEqual([
      'sdk',
      'error',
      'Error',
      '',
      '',
      ''
    ])
  })

  it('tags no storage for a cause that has none', () => {
    expect(sent({ errorClass: 'ConnectionError' }).tags).not.toHaveProperty(
      'storage_left'
    )
  })
})

describe('a warning of the SDK', () => {
  beforeEach(() => {
    jest.mocked(addBreadcrumb).mockClear()
    jest.mocked(captureException).mockClear()
  })

  it('is kept as a breadcrumb, the trail of a later error', () => {
    startSentry(options).report(new Error('Sync is slow'), 'sdk', 'warn')

    expect(addBreadcrumb).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'sdk',
        level: 'warning',
        message: 'Sync is slow'
      })
    )
  })

  it('is never an issue of its own', () => {
    startSentry(options).report(new Error('Sync is slow'), 'sdk', 'warn')

    expect(captureException).not.toHaveBeenCalled()
  })

  it('leaves an error of the SDK an issue, not a breadcrumb', () => {
    startSentry(options).report(
      new Error('Error sending event'),
      'sdk',
      'error'
    )

    expect(captureException).toHaveBeenCalledTimes(1)
    expect(addBreadcrumb).not.toHaveBeenCalled()
  })
})

describe('asked to send what it holds', () => {
  const flushOf = (
    started: ReturnType<typeof startSentry>
  ): ((timeoutMs: number) => Promise<boolean>) => {
    const found: unknown = Reflect.get(started, 'flush')
    return found as (timeoutMs: number) => Promise<boolean>
  }

  beforeEach(() => {
    jest.mocked(flush).mockReset()
  })

  it('asks the SDK to flush, for the time given, and answers what it answered', async () => {
    jest.mocked(flush).mockResolvedValue(true)

    const sent = await flushOf(startSentry(options))(2000)

    expect(flush).toHaveBeenCalledTimes(1)
    expect(flush).toHaveBeenCalledWith(2000)
    expect(sent).toBe(true)
  })

  it('says so when the SDK did not send everything in time', async () => {
    jest.mocked(flush).mockResolvedValue(false)

    expect(await flushOf(startSentry(options))(2000)).toBe(false)
  })
})
