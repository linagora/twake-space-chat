/** @jest-environment jsdom */
import {
  feedbackIntegration,
  getFeedback,
  init,
  reactErrorHandler
} from '@sentry/react'

import {
  type FeedbackLabels,
  mountFeedbackWidget,
  startSentry
} from './SentryReporting'

jest.mock('@sentry/react', () => ({
  init: jest.fn(),
  feedbackIntegration: jest.fn(),
  getFeedback: jest.fn(),
  reactErrorHandler: jest.fn()
}))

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

  it('adds the feedback integration, without its button, only when enabled', () => {
    jest
      .mocked(feedbackIntegration)
      .mockReturnValue({ name: 'Feedback' } as never)

    startSentry(options)
    expect(feedbackIntegration).not.toHaveBeenCalled()
    expect(jest.mocked(init).mock.calls[0]?.[0]?.integrations).toEqual([])

    startSentry({ ...options, isFeedbackEnabled: true })
    expect(feedbackIntegration).toHaveBeenCalledWith(
      expect.objectContaining({
        autoInject: false,
        enableScreenshot: true,
        showBranding: false,
        showName: false,
        showEmail: true,
        isEmailRequired: false
      })
    )
  })

  it('drops errors before the consent through beforeSend, never the feedback', () => {
    let isConsented = false
    startSentry({ ...options, isConsented: () => isConsented })
    const beforeSend = jest.mocked(init).mock.calls[0]?.[0]
      ?.beforeSend as (event: { type?: string }) => unknown

    expect(beforeSend({})).toBe(null)
    expect(beforeSend({ type: 'feedback' })).not.toBe(null)
    isConsented = true
    expect(beforeSend({})).not.toBe(null)
  })
})

describe('mountFeedbackWidget', () => {
  it('creates the widget with the labels, and removes it on cleanup', () => {
    const removeFromDom = jest.fn()
    const createWidget = jest.fn(() => ({ removeFromDom }))
    jest.mocked(getFeedback).mockReturnValue({ createWidget } as never)
    const labels = { triggerLabel: 'Avis' } as FeedbackLabels

    const host = document.createElement('div')
    host.id = 'sentry-feedback'
    document.body.appendChild(host)

    const remove = mountFeedbackWidget(labels)
    // Above the composer, whose send button sits at the bottom right
    expect(host.style.getPropertyValue('--inset')).toBe('auto 16px 96px auto')
    expect(createWidget).toHaveBeenCalledWith(labels)
    expect(removeFromDom).not.toHaveBeenCalled()
    remove?.()
    expect(removeFromDom).toHaveBeenCalledTimes(1)
    host.remove()
  })

  it('does nothing without the integration', () => {
    jest.mocked(getFeedback).mockReturnValue(undefined)

    expect(mountFeedbackWidget({} as FeedbackLabels)).toBe(null)
  })
})
