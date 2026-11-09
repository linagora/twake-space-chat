/** @jest-environment jsdom */
import { init, reactErrorHandler } from '@sentry/react'

import {
  attachFeedback,
  makeFeedbackIntegration
} from '@linagora/twake-feedback/sentry'

import { startSentry } from './SentryReporting'
import { makeShrinkingTransport } from './shrinkScreenshots'

jest.mock('@sentry/react', () => ({
  init: jest.fn(),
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
  isConsented: () => false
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

  it('drops errors before the consent through beforeSend', () => {
    let isConsented = false
    startSentry({ ...options, isConsented: () => isConsented })
    const beforeSend = jest.mocked(init).mock.calls[0]?.[0]
      ?.beforeSend as (event: { type?: string }) => unknown

    expect(beforeSend({})).toBe(null)
    isConsented = true
    expect(beforeSend({})).not.toBe(null)
  })

  it('sends through the transport that shrinks the screenshots of a feedback', () => {
    startSentry({ ...options, isFeedbackEnabled: true })

    expect(jest.mocked(init).mock.calls[0]?.[0]?.transport).toBe(
      makeShrinkingTransport
    )
  })
})
