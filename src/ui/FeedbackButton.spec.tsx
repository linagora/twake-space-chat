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
jest.mock('@linagora/twake-feedback', () => ({
  getFeedbackLabels: (lang: string) => ({ formTitle: `title-${lang}` }),
  FeedbackButton: ({
    attach,
    storageKey,
    bottomOffset
  }: {
    attach: (el: HTMLElement) => () => void
    storageKey: string
    bottomOffset: number
  }) => (
    <button
      data-testid="shared-button"
      data-key={storageKey}
      data-offset={bottomOffset}
      ref={el => {
        if (el) return attach(el)
        return undefined
      }}
    />
  )
}))

describe('FeedbackButton', () => {
  it('shows nothing when the feedback is not enabled', () => {
    jest.mocked(getFeedbackService).mockReturnValue(null)

    render(<FeedbackButton />)
    expect(screen.queryByTestId('shared-button')).toBe(null)
  })

  it('plugs the form with the labels of the language and the theme of the app, and detaches it', () => {
    const detach = jest.fn()
    const feedback = {
      attach: jest.fn(() => detach),
      setColorScheme: jest.fn()
    }
    jest.mocked(getFeedbackService).mockReturnValue(feedback)

    const { unmount } = render(<FeedbackButton />)

    const button = screen.getByTestId('shared-button')
    expect(button.dataset.key).toBe('twake-chat')
    expect(Number(button.dataset.offset)).toBeGreaterThan(0)
    expect(feedback.attach).toHaveBeenCalledWith(button, {
      formTitle: 'title-fr'
    })
    expect(feedback.setColorScheme).toHaveBeenCalledWith('dark')
    unmount()
    expect(detach).toHaveBeenCalledTimes(1)
  })
})
