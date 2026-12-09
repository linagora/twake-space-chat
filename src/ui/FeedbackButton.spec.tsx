/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react'

import { getFeedbackService } from '@/app/errorReporting'

import { FeedbackButton } from './FeedbackButton'

jest.mock('@/app/errorReporting', () => ({ getFeedbackService: jest.fn() }))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'fr' })
}))
jest.mock('@linagora/twake-mui', () => ({
  useColorScheme: () => ({ colorScheme: 'dark' })
}))
// The icon button of twake-feedback 2.0.0 for a slot of a top bar: named
// after the trigger label of the language
jest.mock('@linagora/twake-feedback', () => ({
  getFeedbackLabels: (lang: string) => ({
    formTitle: `title-${lang}`,
    triggerLabel: `trigger-${lang}`
  }),
  FeedbackBarButton: ({
    attach
  }: {
    attach: (el: HTMLElement) => () => void
  }) => (
    <button
      data-testid="twake-feedback-button"
      ref={el => {
        if (el) return attach(el)
        return undefined
      }}
    >
      trigger-fr
    </button>
  )
}))

describe('FeedbackButton', () => {
  it('shows nothing when the feedback is not enabled', () => {
    jest.mocked(getFeedbackService).mockReturnValue(null)

    render(<FeedbackButton />)
    expect(screen.queryByRole('button')).toBe(null)
  })

  it('is a button named after the language, which plugs the form with its labels and the theme of the app, and detaches it', () => {
    const detach = jest.fn()
    const feedback = {
      attach: jest.fn(() => detach),
      setColorScheme: jest.fn()
    }
    jest.mocked(getFeedbackService).mockReturnValue(feedback)

    const { unmount } = render(<FeedbackButton />)

    const button = screen.getByRole('button', { name: 'trigger-fr' })
    expect(feedback.attach).toHaveBeenCalledWith(button, {
      formTitle: 'title-fr',
      triggerLabel: 'trigger-fr'
    })
    expect(feedback.setColorScheme).toHaveBeenCalledWith('dark')
    unmount()
    expect(detach).toHaveBeenCalledTimes(1)
  })

  it('floats no more: it takes no position of its own', () => {
    jest.mocked(getFeedbackService).mockReturnValue({
      attach: jest.fn(() => jest.fn()),
      setColorScheme: jest.fn()
    })

    render(<FeedbackButton />)

    expect(screen.getByRole('button').style.position).toBe('')
  })
})
