/** @jest-environment jsdom */
import { render } from '@testing-library/react'

import { showFeedbackButton } from '@/app/errorReporting'

import { FeedbackButton } from './FeedbackButton'

jest.mock('@/app/errorReporting', () => ({ showFeedbackButton: jest.fn() }))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => `t:${key}`, lang: 'en' })
}))

describe('FeedbackButton', () => {
  it('shows the button with the translated labels, and removes it when unmounted', async () => {
    const remove = jest.fn()
    jest.mocked(showFeedbackButton).mockResolvedValue(remove)

    const { unmount } = render(<FeedbackButton />)
    expect(showFeedbackButton).toHaveBeenCalledWith(
      expect.objectContaining({
        triggerLabel: 't:feedback.trigger',
        formTitle: 't:feedback.formTitle',
        errorGenericText: 't:feedback.errorGeneric'
      })
    )
    await Promise.resolve()
    unmount()
    expect(remove).toHaveBeenCalledTimes(1)
  })

  it('removes a button that was shown after the unmount', async () => {
    const remove = jest.fn()
    jest.mocked(showFeedbackButton).mockResolvedValue(remove)

    render(<FeedbackButton />).unmount()
    await Promise.resolve()
    await Promise.resolve()
    expect(remove).toHaveBeenCalledTimes(1)
  })
})
